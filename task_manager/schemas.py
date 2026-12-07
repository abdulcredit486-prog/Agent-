from __future__ import annotations

from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StringConstraints,
    model_validator,
)


def _reject_unstorable_text(value: str) -> str:
    if "\x00" in value:
        raise ValueError("NUL characters are not allowed")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise ValueError("Text must be valid Unicode") from exc
    return value


TrimmedTitle = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
    AfterValidator(_reject_unstorable_text),
]

TaskDescription = Annotated[
    str,
    StringConstraints(max_length=1000),
    AfterValidator(_reject_unstorable_text),
]


class TaskCreate(BaseModel):
    title: TrimmedTitle = Field(..., description="Trimmed non-empty task title")
    description: TaskDescription = Field(default="")


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Defaults are not validated, so an omitted field is allowed while an
    # explicit null fails the field validators.
    title: TrimmedTitle = Field(default=None, description="Trimmed non-empty task title")
    description: TaskDescription = Field(default=None)
    completed: StrictBool = Field(default=None)

    @model_validator(mode="after")
    def _require_at_least_one_field(self) -> "TaskUpdate":
        if not ({"title", "description", "completed"} & self.model_fields_set):
            raise ValueError("Provide at least one of title, description, or completed")
        return self


class TaskCompleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    completed: StrictBool = Field(default=True)


class ErrorResponse(BaseModel):
    detail: str


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str
    completed: bool
    created_at: str = Field(..., json_schema_extra={"format": "date-time"})
    updated_at: str = Field(..., json_schema_extra={"format": "date-time"})
    completed_at: str | None = Field(
        default=None,
        json_schema_extra={"format": "date-time"},
    )


class TaskCounts(BaseModel):
    pending: int = Field(ge=0)
    completed: int = Field(ge=0)
    total: int = Field(ge=0)


class TaskListResponse(BaseModel):
    tasks: list[TaskResponse]
    counts: TaskCounts
