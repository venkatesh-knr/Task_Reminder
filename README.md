# Task Reminder

A simple, local-first task manager with **daily / weekly recurring tasks**, **Today / Week / Calendar views**, and **browser notifications**.

All data is stored in the browser (`localStorage`) — no server, no database, no accounts.

## Features

### Task types & categories
- 🌅 Morning Task · 🌙 Night Task · 📋 To Do · 🛒 To Buy · ✨ Good to Have · ⏰ Reminder
- Priority: High / Medium / Low
- Optional due date & time
- Notes

### Recurring tasks
- **One-time** – normal task
- **Daily** – appears every day after you add it. Mark done for *today*; it comes back tomorrow.
- **Weekly** – appears on the same weekday every week

### Views
- **Today** – shows only today’s tasks (daily tasks + tasks due today). Grouped by Morning / Tasks / Night.
- **All Tasks** – full list with category & status filters
- **This Week** – day-by-day breakdown of the current week
- **Calendar** – month grid with dots for tasks; click a day to see its tasks

### Notifications
- Click **🔔 Enable Alerts** and allow notifications
- When a task with “Notify me” reaches its due time (or is overdue), you get a browser notification
- Works while the tab is open (checks every 30 seconds and when you return to the tab)

### Other
- Export / Import as JSON (backup or move between devices)
- Fully responsive dark UI
- Works offline once loaded

## Quick Start

Open `index.html` in any modern browser, or serve the folder:

```bash
npx serve .
# or
python -m http.server 5500
```

## Deploy to GitHub Pages

1. Push this folder to the `main` branch of your GitHub repo.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) deploys automatically.

Live URL will be:
```
https://<your-username>.github.io/Task_Reminder/
```

## Tech

- Vanilla HTML / CSS / JavaScript
- `localStorage` for persistence
- Browser Notification API
- No build step, no frameworks

---

Data never leaves your device unless you export it.
