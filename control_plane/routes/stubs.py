from __future__ import annotations

from fastapi import APIRouter, HTTPException

from control_plane.schemas import (
    Approval,
    ApprovalCreate,
    ApprovalDecision,
    Assignment,
    AssignmentCreate,
    AssignmentUpdate,
    ControlTask,
    ControlTaskCreate,
    ControlTaskUpdate,
    ItemList,
)

router = APIRouter(prefix="/api")

_NOT_WIRED = (
    "Control API persistence is not wired yet. "
    "Apply Supabase migrations, set DATABASE_URL, then continue Phase 2."
)


def _not_implemented() -> None:
    raise HTTPException(status_code=501, detail=_NOT_WIRED)


@router.get("/assignments", response_model=ItemList)
def list_assignments(status: str | None = None) -> ItemList:
    _not_implemented()


@router.post("/assignments", response_model=Assignment, status_code=201)
def create_assignment(body: AssignmentCreate) -> Assignment:
    _not_implemented()


@router.get("/assignments/{assignment_id}", response_model=Assignment)
def get_assignment(assignment_id: str) -> Assignment:
    _not_implemented()


@router.patch("/assignments/{assignment_id}", response_model=Assignment)
def update_assignment(assignment_id: str, body: AssignmentUpdate) -> Assignment:
    _not_implemented()


@router.get("/tasks", response_model=ItemList)
def list_tasks(
    status: str | None = None,
    assignment_id: str | None = None,
) -> ItemList:
    _not_implemented()


@router.post("/tasks", response_model=ControlTask, status_code=201)
def create_task(body: ControlTaskCreate) -> ControlTask:
    _not_implemented()


@router.get("/tasks/{task_id}", response_model=ControlTask)
def get_task(task_id: str) -> ControlTask:
    _not_implemented()


@router.patch("/tasks/{task_id}", response_model=ControlTask)
def update_task(task_id: str, body: ControlTaskUpdate) -> ControlTask:
    _not_implemented()


@router.get("/approvals", response_model=ItemList)
def list_approvals(status: str | None = None) -> ItemList:
    _not_implemented()


@router.post("/approvals", response_model=Approval, status_code=201)
def create_approval(body: ApprovalCreate) -> Approval:
    _not_implemented()


@router.patch("/approvals/{approval_id}", response_model=Approval)
def decide_approval(approval_id: str, body: ApprovalDecision) -> Approval:
    _not_implemented()


@router.get("/audit", response_model=ItemList)
def list_audit(limit: int = 50) -> ItemList:
    _not_implemented()


@router.get("/health", response_model=ItemList)
def list_health() -> ItemList:
    _not_implemented()


@router.get("/laptops", response_model=ItemList)
def list_laptops() -> ItemList:
    _not_implemented()
