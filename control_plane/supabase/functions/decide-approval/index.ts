import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  AuthError,
  requireHumanApprover,
  serviceClient,
  writeAudit,
  T,
} from "../_shared/supabase.ts";
import {
  BmadRole,
  NEXT_ROLE,
  publishAssignmentToCrew,
  publicClient,
} from "../_shared/publish.ts";

const DECISIONS = new Set(["approved", "rejected", "held"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    // Manual admin gate only — agents / service role cannot decide.
    const approver = await requireHumanApprover(req);

    // Block curl/tool-call scripts used by developer agents that log in as PO.
    // Admin SPA always sends X-BMAD-Dashboard: 1 (see admin_dashboard/src/lib/supabase.js).
    if (req.headers.get("X-BMAD-Dashboard") !== "1") {
      return errorResponse(
        "Approvals can only be decided from the Admin Dashboard UI (developer tool calls are blocked)",
        403,
      );
    }

    const body = await req.json();
    const approval_id = body.approval_id as string | undefined;
    const status = body.status as string | undefined;
    const reason = (body.reason as string | undefined) ?? "";
    const actor_handle =
      (body.actor_handle as string | undefined) ?? approver.primary_role;
    const next_role_override = body.next_role
      ? String(body.next_role).trim().toLowerCase()
      : null;
    // Next stage only when admin explicitly asks from the dashboard.
    const advance_next_stage = Boolean(body.advance_next_stage);

    // Developer agents often POST reason "Approved: … completed on developer side".
    if (/^approved\s*:/i.test(reason.trim())) {
      return errorResponse(
        "Rejected agent-style approval reason. Use the Admin Dashboard Approve button instead.",
        403,
      );
    }

    if (!approval_id) return errorResponse("approval_id is required");
    if (!status || !DECISIONS.has(status)) {
      return errorResponse("status must be approved, rejected, or held");
    }

    const client = serviceClient();
    const { data: existing, error: getErr } = await client
      .from(T.approvals)
      .select("*")
      .eq("id", approval_id)
      .maybeSingle();
    if (getErr) return errorResponse(getErr.message, 500);
    if (!existing) return errorResponse("approval not found", 404);

    if (existing.status === "pending") {
      // ok
    } else if (existing.status === "held" && (status === "approved" || status === "rejected")) {
      // ok resume
    } else {
      return errorResponse(`approval already ${existing.status}`, 409);
    }

    const decided_at = new Date().toISOString();
    const { data, error } = await client
      .from(T.approvals)
      .update({
        status,
        approver_user_id: approver.control_user_id,
        reason: reason || existing.reason,
        decided_at: status === "held" ? null : decided_at,
      })
      .eq("id", approval_id)
      .select("*")
      .single();
    if (error) return errorResponse(error.message, 500);

    let next_stage = null as Awaited<ReturnType<typeof publishAssignmentToCrew>> | null;
    let pipeline_note = "";

    if (existing.task_id && status === "rejected") {
      await client
        .from(T.tasks)
        .update({ status: "blocked" })
        .eq("id", existing.task_id)
        .in("status", ["open", "claimed", "blocked", "done"]);

      const { data: link } = await client
        .from(T.crew_task_links)
        .select("crew_task_id")
        .eq("control_task_id", existing.task_id)
        .maybeSingle();
      if (link?.crew_task_id) {
        const crew = publicClient();
        await crew
          .from("tasks")
          .update({ status: "cancelled", result: reason || "rejected by admin" })
          .eq("id", link.crew_task_id)
          .in("status", ["open", "claimed"]);
      }
      pipeline_note = "rejected by admin — task blocked; no next stage";
    }

    if (status === "held") {
      pipeline_note = "held by admin — waiting; no next stage until approved";
    }

    if (status === "approved") {
      let assignment = null as Record<string, unknown> | null;
      if (existing.assignment_id) {
        const { data: asg } = await client
          .from(T.assignments)
          .select("*")
          .eq("id", existing.assignment_id)
          .maybeSingle();
        assignment = asg;
        if (asg) {
          await client
            .from(T.assignments)
            .update({ status: "completed" })
            .eq("id", asg.id);
        }
      }

      let priorKey: string | null = null;
      if (existing.task_id) {
        const { data: ctlTask } = await client
          .from(T.tasks)
          .select("key, title, description")
          .eq("id", existing.task_id)
          .maybeSingle();
        priorKey = (ctlTask?.key as string | undefined) ?? null;
      }

      const currentRole = (assignment?.role as string | undefined) as BmadRole | undefined;
      const nextRole = (
        next_role_override ||
        (currentRole ? NEXT_ROLE[currentRole] : null)
      ) as BmadRole | null;

      if (advance_next_stage && nextRole) {
        const baseTitle = String(assignment?.title ?? "Follow-on work").trim();
        next_stage = await publishAssignmentToCrew(client, {
          title: baseTitle,
          description: String(assignment?.description ?? ""),
          role: nextRole,
          created_by: approver.control_user_id,
          actor_handle,
          prior_crew_key: priorKey,
          extraDescription:
            `Advanced after manual admin approval ${approval_id.slice(0, 8)}. ` +
            `Previous role: ${currentRole ?? "unknown"}.`,
          metadata: {
            pipeline: true,
            from_approval_id: approval_id,
            from_role: currentRole ?? null,
          },
        });
        pipeline_note =
          `approved by admin — next stage published for ${nextRole} (${next_stage.crew_task.key})`;
      } else if (advance_next_stage && !nextRole) {
        pipeline_note = "approved by admin — end of BMAD chain; no further stage";
      } else {
        pipeline_note =
          "approved by admin — next stage NOT sent (use Approve & next stage to advance)";
      }
    }

    await writeAudit(client, {
      actor_user_id: approver.control_user_id,
      actor_handle,
      action: `approval.${status}`,
      resource_type: "approval",
      resource_id: approval_id,
      payload: {
        task_id: existing.task_id,
        assignment_id: existing.assignment_id,
        next_crew_key: next_stage?.crew_task.key ?? null,
        advance_next_stage,
        pipeline_note,
        manual_admin: true,
      },
    });

    return jsonResponse({
      item: data,
      next_stage: next_stage
        ? {
            assignment_id: next_stage.assignment.id,
            crew_task: next_stage.crew_task,
            role: next_stage.assignment.role,
          }
        : null,
      pipeline_note,
    });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
