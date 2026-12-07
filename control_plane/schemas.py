from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class LivenessResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ok"] = "ok"


class AssignmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    description: str = ""
    assignee_user_id: UUID | None = None
    role: Literal["po", "ba", "developer", "tester", "admin"] | None = None
    status: Literal["draft", "active", "completed", "cancelled"] | None = None


class AssignmentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1)
    description: str | None = None
    assignee_user_id: UUID | None = None
    role: Literal["po", "ba", "developer", "tester", "admin"] | None = None
    status: Literal["draft", "active", "completed", "cancelled"] | None = None


class Assignment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    title: str
    description: str
    assignee_user_id: UUID | None
    role: Literal["po", "ba", "developer", "tester", "admin"] | None
    status: Literal["draft", "active", "completed", "cancelled"]
    created_by: UUID | None
    created_at: datetime
    updated_at: datetime


class ControlTaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1)
    title: str = Field(min_length=1)
    description: str = ""
    assignment_id: UUID | None = None


class ControlTaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1)
    description: str | None = None
    status: Literal["open", "claimed", "blocked", "done", "cancelled"] | None = None
    claimed_by: UUID | None = None


class ControlTask(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    assignment_id: UUID | None
    key: str
    title: str
    description: str
    status: Literal["open", "claimed", "blocked", "done", "cancelled"]
    claimed_by: UUID | None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None


class ApprovalCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: UUID | None = None
    assignment_id: UUID | None = None
    reason: str = ""


class ApprovalDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["approved", "rejected"]
    reason: str = ""
    approver_user_id: UUID | None = None


class Approval(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    task_id: UUID | None
    assignment_id: UUID | None
    requested_by: UUID | None
    approver_user_id: UUID | None
    status: Literal["pending", "approved", "rejected"]
    reason: str
    decided_at: datetime | None
    created_at: datetime


class AuditEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: int
    actor_user_id: UUID | None
    actor_handle: str | None
    action: str
    resource_type: str
    resource_id: str | None
    payload: dict[str, Any]
    created_at: datetime


class HealthRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    subject_type: Literal["agent", "service", "laptop"]
    subject_id: str
    status: Literal["ok", "degraded", "down"]
    detail: dict[str, Any]
    reported_at: datetime


class Laptop(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    user_id: UUID
    hostname: str
    label: str | None
    last_seen_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ItemList(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[Any]
