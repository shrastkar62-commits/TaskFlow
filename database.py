import sqlite3
from pathlib import Path
from datetime import datetime

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "taskflow.db"


def connect_db():
    connection = sqlite3.connect(DB_PATH, timeout=15)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def create_table():
    with connect_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS web_tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Personal',
                priority TEXT NOT NULL DEFAULT 'Medium',
                deadline TEXT NOT NULL DEFAULT '',
                reminder_at TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'Pending',
                created_at TEXT NOT NULL DEFAULT ''
            )
        """)

        existing_columns = {
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(web_tasks)"
            ).fetchall()
        }

        migrations = {
            "category": "TEXT NOT NULL DEFAULT 'Personal'",
            "priority": "TEXT NOT NULL DEFAULT 'Medium'",
            "deadline": "TEXT NOT NULL DEFAULT ''",
            "reminder_at": "TEXT NOT NULL DEFAULT ''",
            "status": "TEXT NOT NULL DEFAULT 'Pending'",
            "created_at": "TEXT NOT NULL DEFAULT ''"
        }

        for column, definition in migrations.items():
            if column not in existing_columns:
                conn.execute(
                    f"ALTER TABLE web_tasks ADD COLUMN {column} {definition}"
                )

        conn.commit()


def get_all_tasks():
    with connect_db() as conn:
        rows = conn.execute("""
            SELECT *
            FROM web_tasks
            ORDER BY
                CASE WHEN status = 'Pending' THEN 0 ELSE 1 END,
                CASE WHEN deadline = '' THEN 1 ELSE 0 END,
                deadline ASC,
                id DESC
        """).fetchall()

        return [dict(row) for row in rows]


def get_task(task_id):
    with connect_db() as conn:
        row = conn.execute(
            "SELECT * FROM web_tasks WHERE id = ?",
            (task_id,)
        ).fetchone()

        return dict(row) if row else None


def add_task(title, category, priority, deadline, reminder_at):
    created_at = datetime.now().isoformat(timespec="seconds")

    with connect_db() as conn:
        cursor = conn.execute("""
            INSERT INTO web_tasks
            (title, category, priority, deadline, reminder_at, status, created_at)
            VALUES (?, ?, ?, ?, ?, 'Pending', ?)
        """, (
            title,
            category,
            priority,
            deadline,
            reminder_at,
            created_at
        ))

        conn.commit()
        return cursor.lastrowid


def update_task(
    task_id,
    title,
    category,
    priority,
    deadline,
    reminder_at
):
    with connect_db() as conn:
        cursor = conn.execute("""
            UPDATE web_tasks
            SET title = ?,
                category = ?,
                priority = ?,
                deadline = ?,
                reminder_at = ?
            WHERE id = ?
        """, (
            title,
            category,
            priority,
            deadline,
            reminder_at,
            task_id
        ))

        conn.commit()
        return cursor.rowcount > 0


def update_task_status(task_id, status):
    with connect_db() as conn:
        cursor = conn.execute("""
            UPDATE web_tasks
            SET status = ?
            WHERE id = ?
        """, (status, task_id))

        conn.commit()
        return cursor.rowcount > 0


def delete_task(task_id):
    with connect_db() as conn:
        cursor = conn.execute(
            "DELETE FROM web_tasks WHERE id = ?",
            (task_id,)
        )

        conn.commit()
        return cursor.rowcount > 0


def get_stats():
    with connect_db() as conn:
        total = conn.execute(
            "SELECT COUNT(*) FROM web_tasks"
        ).fetchone()[0]

        completed = conn.execute(
            "SELECT COUNT(*) FROM web_tasks WHERE status = 'Completed'"
        ).fetchone()[0]

        pending = total - completed
        progress = round(completed * 100 / total) if total else 0

        return {
            "total": total,
            "completed": completed,
            "pending": pending,
            "progress": progress
        }