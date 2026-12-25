
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel

from database import (
    create_table,
    get_all_tasks,
    get_task,
    add_task,
    update_task,
    update_task_status,
    delete_task,
    get_stats,
)

BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(title="TaskFlow")

app.mount(
    "/static",
    StaticFiles(directory=str(BASE_DIR / "static")),
    name="static",
)

templates = Jinja2Templates(
    directory=str(BASE_DIR / "templates")
)

create_table()


class TaskData(BaseModel):
    title: str
    category: str = "Personal"
    priority: str = "Medium"
    deadline: str | None = None
    reminder_at: str | None = None


class StatusData(BaseModel):
    status: str


@app.get("/")
def home(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="index.html",
    )


@app.get("/health")
def health():
    return {"status": "ok", "app": "TaskFlow"}


@app.get("/api/tasks")
def read_tasks():
    return get_all_tasks()


@app.get("/api/tasks/{task_id}")
def read_task(task_id: int):
    task = get_task(task_id)

    if not task:
        raise HTTPException(
            status_code=404,
            detail="Task not found",
        )

    return task


@app.get("/api/stats")
def read_stats():
    return get_stats()


@app.post("/api/tasks")
def create_task(task: TaskData):
    if not task.title.strip():
        raise HTTPException(
            status_code=400,
            detail="Task title cannot be empty",
        )

    allowed_categories = [
        "Personal",
        "Study",
        "Work",
        "Health",
        "Other",
    ]

    allowed_priorities = [
        "Low",
        "Medium",
        "High",
    ]

    if task.category not in allowed_categories:
        raise HTTPException(
            status_code=400,
            detail="Invalid category",
        )

    if task.priority not in allowed_priorities:
        raise HTTPException(
            status_code=400,
            detail="Invalid priority",
        )

    return add_task(
        title=task.title.strip(),
        category=task.category,
        priority=task.priority,
        deadline=task.deadline,
        reminder_at=task.reminder_at,
    )


@app.put("/api/tasks/{task_id}")
def edit_task(task_id: int, task: TaskData):
    existing_task = get_task(task_id)

    if not existing_task:
        raise HTTPException(
            status_code=404,
            detail="Task not found",
        )

    if not task.title.strip():
        raise HTTPException(
            status_code=400,
            detail="Task title cannot be empty",
        )

    return update_task(
        task_id=task_id,
        title=task.title.strip(),
        category=task.category,
        priority=task.priority,
        deadline=task.deadline,
        reminder_at=task.reminder_at,
    )


@app.patch("/api/tasks/{task_id}")
def change_task_status(task_id: int, data: StatusData):
    existing_task = get_task(task_id)

    if not existing_task:
        raise HTTPException(
            status_code=404,
            detail="Task not found",
        )

    if data.status not in ["Pending", "Completed"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid status",
        )

    return update_task_status(
        task_id=task_id,
        status=data.status,
    )


@app.delete("/api/tasks/{task_id}")
def remove_task(task_id: int):
    existing_task = get_task(task_id)

    if not existing_task:
        raise HTTPException(
            status_code=404,
            detail="Task not found",
        )

    delete_task(task_id)

    return {
        "success": True,
        "message": "Task deleted successfully",
        "task_id": task_id,
    }
