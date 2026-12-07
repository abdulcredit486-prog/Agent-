from __future__ import annotations

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Request, Response, status

from task_manager.repository import TaskRepository
from task_manager.schemas import (
    ErrorResponse,
    TaskCompleteRequest,
    TaskCreate,
    TaskListResponse,
    TaskResponse,
    TaskUpdate,
)

MAX_TASK_ID = 9223372036854775807  # SQLite INTEGER upper bound
NOT_FOUND_RESPONSE = {
    status.HTTP_404_NOT_FOUND: {"model": ErrorResponse, "description": "Task not found"},
}

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


def get_repository(request: Request) -> TaskRepository:
    return request.app.state.repository


@router.get("", response_model=TaskListResponse, status_code=status.HTTP_200_OK)
def list_tasks(repo: TaskRepository = Depends(get_repository)) -> TaskListResponse:
    return repo.list_with_counts()


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreate,
    repo: TaskRepository = Depends(get_repository),
) -> TaskResponse:
    return repo.create(title=payload.title, description=payload.description)


@router.get(
    "/{task_id}",
    response_model=TaskResponse,
    status_code=status.HTTP_200_OK,
    responses=NOT_FOUND_RESPONSE,
)
def get_task(
    task_id: int = Path(ge=1, le=MAX_TASK_ID),
    repo: TaskRepository = Depends(get_repository),
) -> TaskResponse:
    task = repo.get(task_id)
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task


@router.patch(
    "/{task_id}",
    response_model=TaskResponse,
    status_code=status.HTTP_200_OK,
    responses=NOT_FOUND_RESPONSE,
)
def update_task(
    payload: TaskUpdate,
    task_id: int = Path(ge=1, le=MAX_TASK_ID),
    repo: TaskRepository = Depends(get_repository),
) -> TaskResponse:
    task = repo.update(
        task_id,
        title=payload.title,
        description=payload.description,
        completed=payload.completed,
    )
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task


@router.patch(
    "/{task_id}/complete",
    response_model=TaskResponse,
    status_code=status.HTTP_200_OK,
    responses=NOT_FOUND_RESPONSE,
)
def complete_task(
    task_id: int = Path(ge=1, le=MAX_TASK_ID),
    payload: TaskCompleteRequest = Body(default_factory=TaskCompleteRequest),
    repo: TaskRepository = Depends(get_repository),
) -> TaskResponse:
    task = repo.update(task_id, completed=payload.completed)
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task


@router.delete(
    "/{task_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND_RESPONSE,
)
def delete_task(
    task_id: int = Path(ge=1, le=MAX_TASK_ID),
    repo: TaskRepository = Depends(get_repository),
) -> Response:
    if not repo.delete(task_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
