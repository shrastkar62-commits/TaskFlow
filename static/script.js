
document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    const taskList = $("taskList");
    const taskModal = $("taskModal");
    const taskForm = $("taskForm");
    const toast = $("toast");

    let tasks = [];
    let activeFilter = "All";
    let editingTaskId = null;
    const notifiedReminders = new Set();
    let toastTimer;

    // API REQUEST

    async function api(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            }
        });

        const text = await response.text();
        let data = {};

        try {
            data = text ? JSON.parse(text) : {};
        } catch {
            throw new Error("Invalid server response.");
        }

        if (!response.ok) {
            throw new Error(
                data.detail || data.message ||
                `Server error: ${response.status}`
            );
        }

        return data;
    }

    // TOAST

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, 3200);
    }

    // HTML SAFETY

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    // DATE FORMATTING

    function formatDate(value) {
        if (!value) return "";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return value;

        return date.toLocaleString([], {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    // PRIORITY ORDER

    function getPriorityRank(priority) {
        const ranks = {
            High: 1,
            Medium: 2,
            Low: 3
        };

        return ranks[priority] ?? 4;
    }

    // DATE SORTING

    function getDeadlineTime(task) {
        if (!task.deadline) return Infinity;

        const time = new Date(task.deadline).getTime();

        return Number.isNaN(time) ? Infinity : time;
    }

    function sortTasks(taskArray) {
        return [...taskArray].sort((a, b) => {

            const aCompleted = a.status === "Completed";
            const bCompleted = b.status === "Completed";

            // Pending tasks first
            if (aCompleted !== bCompleted) {
                return aCompleted ? 1 : -1;
            }

            // Deadline: earliest first
            const aDeadline = getDeadlineTime(a);
            const bDeadline = getDeadlineTime(b);

            if (aDeadline !== bDeadline) {
                return aDeadline - bDeadline;
            }

            // Same deadline: highest priority first
            const priorityDifference =
                getPriorityRank(a.priority) -
                getPriorityRank(b.priority);

            if (priorityDifference !== 0) {
                return priorityDifference;
            }

            // Same conditions: newest task first
            return Number(b.id) - Number(a.id);
        });
    }

    // MODAL

    function openModal(task = null) {
        taskForm.reset();

        editingTaskId = task ? Number(task.id) : null;

        $("modalTitle").textContent =
            task ? "Edit Task" : "Create New Task";

        $("saveTaskBtn").textContent =
            task ? "Update Task" : "Save Task";

        if (task) {
            $("taskTitle").value = task.title || "";
            $("taskCategory").value = task.category || "Personal";
            $("taskPriority").value = task.priority || "Medium";
            $("taskDeadline").value = task.deadline || "";
            $("taskReminder").value = task.reminder_at || "";
        }

        taskModal.classList.add("show");
        $("taskTitle").focus();
    }

    function closeModal() {
        taskModal.classList.remove("show");
        editingTaskId = null;
        taskForm.reset();
    }

    $("addTaskBtn").addEventListener("click", () => openModal());
    $("closeModal").addEventListener("click", closeModal);
    $("cancelModal").addEventListener("click", closeModal);

    taskModal.addEventListener("click", event => {
        if (event.target === taskModal) closeModal();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeModal();
    });

    // LOAD TASKS

    async function loadTasks() {
        try {
            tasks = await api("/api/tasks");

            renderTasks();
            await loadStats();
            checkReminders();

        } catch (error) {
            console.error("Load error:", error);

            taskList.innerHTML = `
                <div class="empty-message">
                    Could not load tasks:
                    ${escapeHTML(error.message)}
                </div>
            `;

            showToast(error.message);
        }
    }

    // RENDER TASKS

    function renderTasks() {
        let visibleTasks = tasks;

        if (activeFilter === "Pending") {
            visibleTasks = tasks.filter(
                task => task.status === "Pending"
            );
        }

        if (activeFilter === "Completed") {
            visibleTasks = tasks.filter(
                task => task.status === "Completed"
            );
        }

        // Automatic sorting
        visibleTasks = sortTasks(visibleTasks);

        $("taskCount").textContent =
            `${visibleTasks.length} tasks`;

        if (!visibleTasks.length) {
            taskList.innerHTML = `
                <div class="empty-message">
                    No tasks here yet. Add a task to get started.
                </div>
            `;
            return;
        }

        const now = new Date();

        taskList.innerHTML = visibleTasks.map(task => {
            const completed = task.status === "Completed";

            const deadlineDate = task.deadline
                ? new Date(task.deadline)
                : null;

            const overdue =
                !completed &&
                deadlineDate &&
                !Number.isNaN(deadlineDate.getTime()) &&
                deadlineDate < now;

            const deadline = task.deadline
                ? `Deadline: ${formatDate(task.deadline)}`
                : "No deadline";

            const reminder = task.reminder_at
                ? `Reminder: ${formatDate(task.reminder_at)}`
                : "";

            return `
                <article
                    class="task-item
                    ${completed ? "is-completed" : ""}
                    ${overdue ? "is-overdue" : ""}"
                    data-task-id="${Number(task.id)}"
                >

                    <input
                        class="task-check"
                        type="checkbox"
                        data-action="toggle"
                        ${completed ? "checked" : ""}
                        aria-label="Complete task"
                    >

                    <div class="task-info">

                        <div class="task-title">
                            ${escapeHTML(task.title)}
                        </div>

                        <div class="task-meta">

                            <span>
                                ${escapeHTML(task.category)}
                            </span>

                            <span class="priority ${escapeHTML(task.priority)}">
                                ${escapeHTML(task.priority)}
                            </span>

                            <span>
                                ${escapeHTML(deadline)}
                            </span>

                            ${overdue
                                ? `<span class="overdue-label">Overdue</span>`
                                : ""}

                            ${reminder
                                ? `<span>${escapeHTML(reminder)}</span>`
                                : ""}

                        </div>
                    </div>

                    <div class="task-actions">

                        <button
                            type="button"
                            class="task-action"
                            data-action="edit"
                            title="Edit"
                        >✎</button>

                        <button
                            type="button"
                            class="task-action delete"
                            data-action="delete"
                            title="Delete"
                        >×</button>

                    </div>

                </article>
            `;
        }).join("");
    }

    // DELETE AND EDIT

    taskList.addEventListener("click", async event => {
        const button = event.target.closest("[data-action]");

        if (!button) return;

        const item = button.closest("[data-task-id]");

        if (!item) return;

        const id = Number(item.dataset.taskId);

        const task = tasks.find(
            t => Number(t.id) === id
        );

        if (!task) {
            showToast("Task not found.");
            return;
        }

        const action = button.dataset.action;

        if (action === "edit") {
            openModal(task);
            return;
        }

        if (action === "delete") {
            const confirmed = confirm(
                `Delete "${task.title}" permanently?`
            );

            if (!confirmed) return;

            button.disabled = true;

            try {
                await api(`/api/tasks/${id}`, {
                    method: "DELETE"
                });

                tasks = tasks.filter(
                    t => Number(t.id) !== id
                );

                renderTasks();
                await loadStats();

                showToast("Task deleted successfully.");

            } catch (error) {
                console.error("Delete error:", error);
                showToast(error.message);
                button.disabled = false;
            }
        }
    });

    // COMPLETE / REOPEN

    taskList.addEventListener("change", async event => {
        if (!event.target.matches('[data-action="toggle"]')) {
            return;
        }

        const item = event.target.closest("[data-task-id]");

        if (!item) return;

        const id = Number(item.dataset.taskId);

        const task = tasks.find(
            t => Number(t.id) === id
        );

        if (!task) return;

        const oldStatus = task.status;

        const newStatus = event.target.checked
            ? "Completed"
            : "Pending";

        event.target.disabled = true;

        try {
            await api(`/api/tasks/${id}`, {
                method: "PATCH",
                body: JSON.stringify({
                    status: newStatus
                })
            });

            task.status = newStatus;

            renderTasks();
            await loadStats();

            showToast(
                newStatus === "Completed"
                    ? "Task completed."
                    : "Task reopened."
            );

        } catch (error) {
            console.error("Status error:", error);
            showToast(error.message);

            task.status = oldStatus;
            renderTasks();
        }
    });

    // CREATE / UPDATE

    taskForm.addEventListener("submit", async event => {
        event.preventDefault();

        const title = $("taskTitle").value.trim();

        if (!title) {
            showToast("Please enter a task title.");
            return;
        }

        const data = {
            title,
            category: $("taskCategory").value,
            priority: $("taskPriority").value,
            deadline: $("taskDeadline").value,
            reminder_at: $("taskReminder").value
        };

        const isEditing = editingTaskId !== null;
        const currentId = editingTaskId;

        $("saveTaskBtn").disabled = true;
        $("saveTaskBtn").textContent = "Saving...";

        try {
            if (isEditing) {
                await api(`/api/tasks/${currentId}`, {
                    method: "PUT",
                    body: JSON.stringify(data)
                });

                showToast("Task updated successfully.");

            } else {
                await api("/api/tasks", {
                    method: "POST",
                    body: JSON.stringify(data)
                });

                showToast("Task created successfully.");
            }

            closeModal();
            await loadTasks();

        } catch (error) {
            console.error("Save error:", error);
            showToast(error.message);

        } finally {
            $("saveTaskBtn").disabled = false;
            $("saveTaskBtn").textContent = "Save Task";
        }
    });

    // STATISTICS

    async function loadStats() {
        try {
            const stats = await api("/api/stats");

            $("totalTasks").textContent = stats.total;
            $("completedTasks").textContent = stats.completed;
            $("pendingTasks").textContent = stats.pending;

            $("progressPercent").textContent =
                `${stats.progress}%`;

            $("circleProgress").textContent =
                `${stats.progress}%`;

            $("progressCircle").style.background =
                `conic-gradient(
                    #168C87 ${stats.progress}%,
                    #35434D ${stats.progress}%
                )`;

            let message = "Start with one small task.";

            if (stats.total > 0 && stats.progress === 100) {
                message = "Everything is completed. Excellent work!";
            } else if (stats.progress >= 70) {
                message = "You are making strong progress.";
            } else if (stats.progress >= 30) {
                message = "Keep going. You are moving forward.";
            } else if (stats.total > 0) {
                message = "Every completed task is a step forward.";
            }

            $("progressMessage").textContent = message;
            $("assistantMessage").textContent = message;

        } catch (error) {
            console.error("Statistics error:", error);
        }
    }

    // FILTERS

    function setFilter(filter) {
        activeFilter = filter;

        document.querySelectorAll("[data-filter]").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.filter === filter
            );
        });

        renderTasks();
    }

    document.querySelectorAll("[data-filter]").forEach(button => {
        button.addEventListener("click", () => {
            setFilter(button.dataset.filter);
        });
    });

    // NOTIFICATIONS

    function updateNotificationButton() {
        if (!("Notification" in window)) {
            $("notificationBtn").textContent =
                "Notifications unavailable";
            return;
        }

        if (Notification.permission === "granted") {
            $("notificationBtn").textContent =
                "✓ Notifications Enabled";

        } else if (Notification.permission === "denied") {
            $("notificationBtn").textContent =
                "Notifications Blocked";

        } else {
            $("notificationBtn").textContent =
                "♧ Enable Notifications";
        }
    }

    $("notificationBtn").addEventListener("click", async () => {
        if (!("Notification" in window)) {
            showToast(
                "Your browser does not support notifications."
            );
            return;
        }

        if (Notification.permission === "denied") {
            showToast(
                "Allow notifications in your browser settings."
            );
            return;
        }

        try {
            const permission =
                await Notification.requestPermission();

            updateNotificationButton();

            if (permission === "granted") {
                showToast("Notifications enabled.");
            } else {
                showToast(
                    "Notification permission was not granted."
                );
            }

        } catch (error) {
            showToast("Could not enable notifications.");
        }
    });

    // REMINDERS

    function checkReminders() {
        const now = new Date();

        tasks.forEach(task => {
            if (!task.reminder_at) return;
            if (task.status === "Completed") return;

            const date = new Date(task.reminder_at);

            if (Number.isNaN(date.getTime())) return;

            const key = String(task.id);

            if (
                date <= now &&
                !notifiedReminders.has(key)
            ) {
                notifiedReminders.add(key);

                showToast(`Reminder: ${task.title}`);

                if (
                    "Notification" in window &&
                    Notification.permission === "granted"
                ) {
                    new Notification("TaskFlow Reminder", {
                        body: task.title,
                        tag: `taskflow-${task.id}`
                    });
                }
            }
        });
    }

    // DATE

    $("todayDate").textContent =
        new Date().toLocaleDateString(undefined, {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric"
        });

    // START APP

    updateNotificationButton();
    loadTasks();

    // Check reminders every 15 seconds
    setInterval(checkReminders, 15000);

});
