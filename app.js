const STORAGE_KEY = "task_reminder_v2";
const NOTIFIED_KEY = "task_reminder_notified";

const CATEGORY_LABELS = {
  morning: "🌅 Morning",
  night: "🌙 Night",
  todo: "📋 To Do",
  buy: "🛒 To Buy",
  good: "✨ Good to Have",
  reminder: "⏰ Reminder",
};

const PRIORITY_LABELS = { high: "High", medium: "Medium", low: "Low" };
const REPEAT_LABELS = { none: "", daily: "🔁 Daily", weekly: "📅 Weekly" };

let tasks = [];
let currentFilter = "all";
let currentStatus = "all";
let currentView = "today";
let calendarMonth = new Date(); // first of current month
let selectedCalDate = null;
let notifiedIds = new Set();

// DOM
const form = document.getElementById("task-form");
const titleInput = document.getElementById("task-title");
const categorySelect = document.getElementById("task-category");
const prioritySelect = document.getElementById("task-priority");
const repeatSelect = document.getElementById("task-repeat");
const dueInput = document.getElementById("task-due");
const notifyCheck = document.getElementById("task-notify");
const notesInput = document.getElementById("task-notes");
const taskList = document.getElementById("task-list");
const calendarView = document.getElementById("calendar-view");
const filtersSection = document.getElementById("filters-section");
const clearCompletedBtn = document.getElementById("clear-completed");
const exportBtn = document.getElementById("export-btn");
const importInput = document.getElementById("import-input");
const clearAllBtn = document.getElementById("clear-all-btn");
const notifBtn = document.getElementById("notif-btn");

// ---------- Date helpers ----------
function todayStr() {
  return toDateStr(new Date());
}
function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function isSameDay(a, b) {
  return toDateStr(a) === toDateStr(b);
}
function getWeekRange(ref = new Date()) {
  const d = startOfDay(ref);
  const day = d.getDay(); // 0 Sun
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + mondayOffset);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: monday, end: sunday };
}

// ---------- Persistence ----------
function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    tasks = raw ? JSON.parse(raw) : [];
    // migrate old tasks if needed
    tasks = tasks.map((t) => ({
      repeat: "none",
      notify: true,
      completedDates: [],
      lastCompletedDate: null,
      ...t,
    }));
  } catch {
    tasks = [];
  }
  try {
    const n = localStorage.getItem(NOTIFIED_KEY);
    notifiedIds = new Set(n ? JSON.parse(n) : []);
  } catch {
    notifiedIds = new Set();
  }
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}
function saveNotified() {
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...notifiedIds]));
}

// ---------- Helpers ----------
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function formatDue(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function isOverdue(task) {
  if (!task.due || isTaskDoneForToday(task)) return false;
  return new Date(task.due) < new Date();
}

function isTaskDoneForToday(task) {
  if (task.repeat === "none") return !!task.completed;
  const today = todayStr();
  if (task.repeat === "daily") {
    return task.lastCompletedDate === today || (task.completedDates || []).includes(today);
  }
  if (task.repeat === "weekly") {
    // done if completed any day this week
    const { start, end } = getWeekRange();
    const completed = task.lastCompletedDate || (task.completedDates || [])[0];
    if (!completed) return false;
    const c = new Date(completed + "T00:00:00");
    return c >= start && c <= end;
  }
  return !!task.completed;
}

function shouldShowOnDate(task, dateStr) {
  // One-time: show if due on that day or created on that day (no due)
  if (task.repeat === "none") {
    if (task.due) return toDateStr(new Date(task.due)) === dateStr;
    return toDateStr(new Date(task.createdAt)) === dateStr;
  }
  // Daily: always show (from creation date onward)
  if (task.repeat === "daily") {
    const created = toDateStr(new Date(task.createdAt));
    return dateStr >= created;
  }
  // Weekly: show on same weekday as due date (or created if no due)
  if (task.repeat === "weekly") {
    const ref = task.due ? new Date(task.due) : new Date(task.createdAt);
    const targetDow = ref.getDay();
    const d = new Date(dateStr + "T00:00:00");
    return d.getDay() === targetDow && dateStr >= toDateStr(new Date(task.createdAt));
  }
  return false;
}

// ---------- CRUD ----------
function addTask(data) {
  const task = {
    id: uid(),
    title: data.title.trim(),
    category: data.category,
    priority: data.priority || "medium",
    notes: (data.notes || "").trim(),
    due: data.due || null,
    repeat: data.repeat || "none",
    notify: !!data.notify,
    completed: false,
    completedDates: [],
    lastCompletedDate: null,
    createdAt: new Date().toISOString(),
  };
  tasks.unshift(task);
  saveTasks();
  render();
  scheduleNotificationCheck();
}

function toggleComplete(id) {
  const t = tasks.find((x) => x.id === id);
  if (!t) return;

  const today = todayStr();

  if (t.repeat === "none") {
    t.completed = !t.completed;
    if (t.completed) t.lastCompletedDate = today;
    else t.lastCompletedDate = null;
  } else {
    // recurring
    const alreadyDone = isTaskDoneForToday(t);
    if (alreadyDone) {
      // un-complete for today
      t.completedDates = (t.completedDates || []).filter((d) => d !== today);
      if (t.lastCompletedDate === today) t.lastCompletedDate = null;
      t.completed = false;
    } else {
      t.completedDates = t.completedDates || [];
      if (!t.completedDates.includes(today)) t.completedDates.push(today);
      t.lastCompletedDate = today;
      // keep completed flag false for recurring so they reappear next period
      t.completed = false;
    }
  }
  saveTasks();
  render();
}

function deleteTask(id) {
  tasks = tasks.filter((x) => x.id !== id);
  saveTasks();
  render();
}

function clearCompleted() {
  // Only remove one-time completed tasks. Keep recurring.
  tasks = tasks.filter((t) => {
    if (t.repeat !== "none") return true;
    return !t.completed;
  });
  saveTasks();
  render();
}

function clearAll() {
  if (confirm("Delete ALL tasks? This cannot be undone.")) {
    tasks = [];
    saveTasks();
    render();
  }
}

// ---------- Filtering for views ----------
function getTasksForToday() {
  const today = todayStr();
  return tasks.filter((t) => shouldShowOnDate(t, today));
}

function getTasksForWeek() {
  const { start, end } = getWeekRange();
  const result = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const ds = toDateStr(d);
    tasks.forEach((t) => {
      if (shouldShowOnDate(t, ds) && !result.find((x) => x.id === t.id && x._date === ds)) {
        result.push({ ...t, _date: ds });
      }
    });
  }
  return result;
}

function getFilteredListTasks() {
  return tasks.filter((t) => {
    const catOk = currentFilter === "all" || t.category === currentFilter;
    const done = isTaskDoneForToday(t);
    const statusOk =
      currentStatus === "all" ||
      (currentStatus === "active" && !done) ||
      (currentStatus === "completed" && done);
    return catOk && statusOk;
  });
}

// ---------- Notifications ----------
function updateNotifButton() {
  if (!("Notification" in window)) {
    notifBtn.textContent = "🔔 Not supported";
    notifBtn.disabled = true;
    return;
  }
  if (Notification.permission === "granted") {
    notifBtn.textContent = "🔔 Alerts On";
    notifBtn.classList.add("active");
  } else if (Notification.permission === "denied") {
    notifBtn.textContent = "🔔 Blocked";
  } else {
    notifBtn.textContent = "🔔 Enable Alerts";
  }
}

async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    alert("This browser does not support notifications.");
    return;
  }
  if (Notification.permission === "granted") {
    alert("Notifications are already enabled.");
    return;
  }
  const perm = await Notification.requestPermission();
  updateNotifButton();
  if (perm === "granted") {
    new Notification("Task Reminder", {
      body: "Notifications enabled! You will get alerts for due reminders.",
      icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>✅</text></svg>",
    });
  }
}

function checkDueNotifications() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const now = new Date();
  tasks.forEach((t) => {
    if (!t.notify || !t.due || isTaskDoneForToday(t)) return;
    // Key includes date so daily tasks can notify again next day
    const key = `${t.id}_${toDateStr(new Date(t.due))}`;
    if (notifiedIds.has(key)) return;

    const due = new Date(t.due);
    // Notify if due time has passed or is within next 5 minutes
    const diff = due - now;
    if (diff <= 5 * 60 * 1000) {
      try {
        new Notification(t.title, {
          body: t.notes || `Due: ${formatDue(t.due)} · ${CATEGORY_LABELS[t.category] || ""}`,
          icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>⏰</text></svg>",
          tag: key,
        });
        notifiedIds.add(key);
        saveNotified();
      } catch (e) {
        console.warn("Notification failed", e);
      }
    }
  });
}

function scheduleNotificationCheck() {
  checkDueNotifications();
}

// ---------- Render ----------
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function renderStats() {
  const todayTasks = getTasksForToday();
  const activeToday = todayTasks.filter((t) => !isTaskDoneForToday(t)).length;
  const doneToday = todayTasks.length - activeToday;

  document.getElementById("stat-total").textContent = `${tasks.length} total`;
  document.getElementById("stat-active").textContent = `${activeToday} active today`;
  document.getElementById("stat-completed").textContent = `${doneToday} done today`;
  document.getElementById("stat-today").textContent = `${todayTasks.length} today`;
}

function renderTaskCard(task, extraDate) {
  const done = isTaskDoneForToday(task);
  const overdue = isOverdue(task);
  const dueText = formatDue(task.due);
  const dateLabel = extraDate
    ? `<span class="badge">${new Date(extraDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>`
    : "";

  return `
    <article class="task-card ${done ? "completed" : ""}" data-id="${task.id}">
      <input type="checkbox" class="task-check" ${done ? "checked" : ""} aria-label="Mark complete" />
      <div class="task-body">
        <div class="task-title">${escapeHtml(task.title)}</div>
        <div class="task-meta">
          <span class="badge category">${CATEGORY_LABELS[task.category] || task.category}</span>
          <span class="badge priority-${task.priority}">${PRIORITY_LABELS[task.priority]}</span>
          ${task.repeat !== "none" ? `<span class="badge repeat">${REPEAT_LABELS[task.repeat]}</span>` : ""}
          ${dateLabel}
        </div>
        ${task.notes ? `<div class="task-notes">${escapeHtml(task.notes)}</div>` : ""}
        ${dueText ? `<div class="task-due ${overdue ? "overdue" : ""}">${overdue ? "⚠ Overdue: " : "Due: "}${dueText}</div>` : ""}
      </div>
      <div class="task-actions">
        <button class="icon-btn delete" title="Delete" aria-label="Delete">🗑️</button>
      </div>
    </article>
  `;
}

function sortTasks(list) {
  const priorityOrder = { high: 0, medium: 1, low: 2 };
  return list.slice().sort((a, b) => {
    const aDone = isTaskDoneForToday(a);
    const bDone = isTaskDoneForToday(b);
    if (aDone !== bDone) return aDone ? 1 : -1;
    if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    }
    if (a.due && b.due) return new Date(a.due) - new Date(b.due);
    if (a.due) return -1;
    if (b.due) return 1;
    return 0;
  });
}

function renderTodayView() {
  filtersSection.style.display = "none";
  const list = sortTasks(getTasksForToday());
  if (list.length === 0) {
    taskList.innerHTML = `
      <div class="empty-state">
        <div style="font-size:2.5rem">☀️</div>
        <p>No tasks for today.<br>Add a task or a daily task above!</p>
      </div>`;
    return;
  }
  const morning = list.filter((t) => t.category === "morning");
  const night = list.filter((t) => t.category === "night");
  const rest = list.filter((t) => t.category !== "morning" && t.category !== "night");

  let html = "";
  if (morning.length) {
    html += `<div class="section-header">🌅 Morning</div>`;
    html += morning.map((t) => renderTaskCard(t)).join("");
  }
  if (rest.length) {
    html += `<div class="section-header">📋 Tasks</div>`;
    html += rest.map((t) => renderTaskCard(t)).join("");
  }
  if (night.length) {
    html += `<div class="section-header">🌙 Night</div>`;
    html += night.map((t) => renderTaskCard(t)).join("");
  }
  taskList.innerHTML = html;
}

function renderListView() {
  filtersSection.style.display = "";
  const list = sortTasks(getFilteredListTasks());
  if (list.length === 0) {
    taskList.innerHTML = `
      <div class="empty-state">
        <div style="font-size:2.5rem">📭</div>
        <p>No tasks match the filters.</p>
      </div>`;
    return;
  }
  taskList.innerHTML = list.map((t) => renderTaskCard(t)).join("");
}

function renderWeekView() {
  filtersSection.style.display = "none";
  const { start, end } = getWeekRange();
  let html = "";
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const ds = toDateStr(d);
    const dayTasks = tasks.filter((t) => shouldShowOnDate(t, ds));
    const label = d.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
    const isToday = ds === todayStr();
    html += `<div class="section-header">${isToday ? "📍 " : ""}${label}</div>`;
    if (dayTasks.length === 0) {
      html += `<p style="color:var(--text-muted);font-size:0.85rem;padding:0.25rem 0 0.5rem">No tasks</p>`;
    } else {
      html += sortTasks(dayTasks).map((t) => renderTaskCard(t, ds)).join("");
    }
  }
  taskList.innerHTML = html;
}

function renderCalendar() {
  filtersSection.style.display = "none";
  taskList.classList.add("hidden");
  calendarView.classList.add("visible");

  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const startDow = first.getDay(); // 0 Sun
  const daysInMonth = last.getDate();

  const monthLabel = calendarMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  let html = `
    <div class="cal-header">
      <button class="cal-nav" id="cal-prev">‹</button>
      <h2>${monthLabel}</h2>
      <button class="cal-nav" id="cal-next">›</button>
    </div>
    <div class="cal-grid">
  `;

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  dayNames.forEach((n) => {
    html += `<div class="cal-day-name">${n}</div>`;
  });

  // previous month fillers
  const prevMonthLast = new Date(year, month, 0).getDate();
  for (let i = startDow - 1; i >= 0; i--) {
    const day = prevMonthLast - i;
    html += `<div class="cal-day other-month"><div class="cal-day-num">${day}</div></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const ds = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayTasks = tasks.filter((t) => shouldShowOnDate(t, ds));
    const isToday = ds === todayStr();
    const isSelected = selectedCalDate === ds;

    let dots = "";
    dayTasks.slice(0, 4).forEach((t) => {
      const done = isTaskDoneForToday(t) && isToday;
      const cls = done ? "done" : t.priority === "high" ? "high" : "";
      dots += `<span class="cal-dot ${cls}"></span>`;
    });

    html += `
      <div class="cal-day ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}" data-date="${ds}">
        <div class="cal-day-num">${day}</div>
        <div class="cal-dots">${dots}</div>
      </div>`;
  }

  // next month fillers
  const totalCells = startDow + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for (let i = 1; i <= remaining; i++) {
    html += `<div class="cal-day other-month"><div class="cal-day-num">${i}</div></div>`;
  }

  html += `</div>`;

  // Selected day tasks
  if (selectedCalDate) {
    const dayTasks = sortTasks(tasks.filter((t) => shouldShowOnDate(t, selectedCalDate)));
    const label = new Date(selectedCalDate + "T00:00:00").toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
    html += `<div class="cal-day-tasks"><div class="section-header">${label}</div>`;
    if (dayTasks.length === 0) {
      html += `<p style="color:var(--text-muted);font-size:0.9rem">No tasks on this day.</p>`;
    } else {
      html += dayTasks.map((t) => renderTaskCard(t, selectedCalDate)).join("");
    }
    html += `</div>`;
  }

  calendarView.innerHTML = html;

  document.getElementById("cal-prev").onclick = () => {
    calendarMonth.setMonth(calendarMonth.getMonth() - 1);
    renderCalendar();
  };
  document.getElementById("cal-next").onclick = () => {
    calendarMonth.setMonth(calendarMonth.getMonth() + 1);
    renderCalendar();
  };

  calendarView.querySelectorAll(".cal-day[data-date]").forEach((el) => {
    el.addEventListener("click", () => {
      selectedCalDate = el.dataset.date;
      renderCalendar();
    });
  });
}

function render() {
  renderStats();
  taskList.classList.remove("hidden");
  calendarView.classList.remove("visible");
  calendarView.innerHTML = "";

  if (currentView === "today") renderTodayView();
  else if (currentView === "list") renderListView();
  else if (currentView === "week") renderWeekView();
  else if (currentView === "calendar") renderCalendar();
}

// ---------- Events ----------
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;

  addTask({
    title,
    category: categorySelect.value,
    priority: prioritySelect.value,
    repeat: repeatSelect.value,
    notes: notesInput.value,
    due: dueInput.value || null,
    notify: notifyCheck.checked,
  });

  form.reset();
  prioritySelect.value = "medium";
  repeatSelect.value = "none";
  notifyCheck.checked = true;
  titleInput.focus();
});

taskList.addEventListener("click", (e) => {
  const card = e.target.closest(".task-card");
  if (!card) return;
  const id = card.dataset.id;
  if (e.target.classList.contains("task-check")) {
    toggleComplete(id);
  } else if (e.target.classList.contains("delete") || e.target.closest(".delete")) {
    if (confirm("Delete this task?")) deleteTask(id);
  }
});

// Also handle clicks inside calendar day tasks
calendarView.addEventListener("click", (e) => {
  const card = e.target.closest(".task-card");
  if (!card) return;
  const id = card.dataset.id;
  if (e.target.classList.contains("task-check")) {
    toggleComplete(id);
  } else if (e.target.classList.contains("delete") || e.target.closest(".delete")) {
    if (confirm("Delete this task?")) deleteTask(id);
  }
});

clearCompletedBtn.addEventListener("click", () => {
  if (tasks.some((t) => t.repeat === "none" && t.completed)) {
    if (confirm("Remove all completed one-time tasks?")) clearCompleted();
  }
});

// View tabs
document.querySelectorAll(".view-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".view-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentView = btn.dataset.view;
    if (currentView === "calendar" && !selectedCalDate) {
      selectedCalDate = todayStr();
    }
    render();
  });
});

// Filters
document.querySelectorAll(".filter-btn[data-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn[data-filter]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    render();
  });
});

document.querySelectorAll(".filter-btn[data-status]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn[data-status]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentStatus = btn.dataset.status;
    render();
  });
});

// Export / Import
exportBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `task-reminder-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

importInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (!Array.isArray(imported)) throw new Error("Invalid");
      if (confirm(`Import ${imported.length} tasks? This replaces the current list.`)) {
        tasks = imported;
        saveTasks();
        render();
      }
    } catch {
      alert("Could not import: invalid JSON.");
    }
    importInput.value = "";
  };
  reader.readAsText(file);
});

clearAllBtn.addEventListener("click", clearAll);
notifBtn.addEventListener("click", requestNotificationPermission);

// Init
loadTasks();
updateNotifButton();
render();
titleInput.focus();

// Check notifications every 30 seconds while tab is open
setInterval(checkDueNotifications, 30 * 1000);
// Also when tab becomes visible
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkDueNotifications();
});
