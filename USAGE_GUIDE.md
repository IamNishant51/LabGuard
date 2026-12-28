# LabGuard Staff & Demo Guide

This guide explains how to start, use, and demonstrate LabGuard in plain English — no technical background needed.

---

## 1. Starting LabGuard

### On Windows
1. Open the `LabGuard-OpenCode-Starter` folder.
2. Double-click **`start.bat`** (or run `.\start.ps1` in PowerShell).
3. Your browser will open **`http://localhost:3000`**.

### On Ubuntu / Linux
```bash
chmod +x start.sh
./start.sh
```
Then open **`http://localhost:3000`** in your browser.

> **Demo Logins** (pre-loaded automatically):
> - **Admin:** `admin@college.example` / `Password123!456`
> - **Lab Staff:** `instructor@college.example` / `Password123!456`
> - On the Sign-In page, just click **Fill form** and then **Sign In to Console**.

---

## 2. Understanding Every Screen

### Overview (`/dashboard`)
Shows the big picture across all labs (or one lab selected from the dropdown):
- **Online:** Checked in within the last 2 minutes.
- **Delayed:** No check-in for 2–10 minutes (PC may be restarting or unplugged).
- **Offline:** No check-in for over 10 minutes.
- **Not connected:** Added to LabGuard, waiting for you to run its setup command.
- **Recent Alerts & Recent Incidents:** Shows the exact computer name, rule name, reading, and time.

### Computers (`/devices`)
- View all lab computers, search by name, or filter by lab/status.
- **Add a new computer:** Click **+ Add a Lab Computer**, pick a lab, type the PC's name (run `hostname` in Command Prompt / Terminal to see it), and click **Add Computer**.
- **Connect a real PC:** Click any computer in the list → click **Generate setup key** → run `connect.bat` (Windows) or `connect.sh` (Ubuntu) on that PC and enter the address and key shown. Start the server with `start-lan.bat` first; see [COLLEGE_TEST_GUIDE.md](COLLEGE_TEST_GUIDE.md). Live CPU, RAM, disk readings, and graphs appear within 30 seconds.

### Alert Rules (`/alert-rules`)
- Click **New rule**, then pick a **1-click quick template** (*High CPU > 85%*, *High RAM > 90%*, *Disk Full > 90%*, *PC Offline > 2 min*) or type your own limit.
- **Checks in a row (1–10):** How many 30-second checks must cross the limit before raising an alert (use 2 or 3 to avoid false alarms).

### Alerts (`/alerts`)
- Shows automatic warnings triggered by rules.
- Click **Check for Offline PCs Now** to immediately check if any computer has stopped reporting.
- Click any alert to **Acknowledge** it or **Mark as fixed**.

### Incidents (`/incidents`)
- Problem tickets that group one or more alerts together.
- Click **+ Create New Ticket**, select a lab and the alerts to group, give it a clear title, and later click **Close & Resolve Ticket** with notes explaining what fixed the problem.

### Reports (`/reports`)
- Filter incidents by lab, computer, status, or severity and click **Download Excel / CSV Report**. Opens cleanly in Microsoft Excel or Google Sheets.

### Admin & Lab Setup (`/admin`, Admin login only)
- **Staff Accounts:** Add new staff logins, change roles (`Admin`, `Staff`, `Viewer`), reset passwords, or disable accounts.
- **Computer Labs:** Create new labs and assign which staff members can access each lab.
- **Activity History:** Filterable log of every change made by staff.

### Help Guide (`/guide`) & System Check (`/health`)
- **Help Guide:** Built-in cheat sheet inside the app for quick reference during labs.
- **System Check:** Confirms the backend server is running and reachable.

---

## 3. Privacy Promise (Safe for College Labs)
LabGuard monitors **hardware health only** (computer name, OS, CPU %, RAM %, disk space, and check-in time).
It **never** records keystrokes, screenshots, personal files, browser history, webcams, microphones, or student logins, and has **no remote control / shutdown** features.
