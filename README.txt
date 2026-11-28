ASSETDESK v2.1 — Python backend + React frontend

RUN
1. Install Python 3.8 or newer (see requirements.txt — nothing else to install).
2. Open a terminal in this folder and run:   python server.py
3. Your browser opens http://localhost:8000  (keep the terminal open; Ctrl+C stops it).
   Another port:  python server.py 9000

LOGIN (created on first run; change them in Settings > Users & logins)
   admin / admin123   full access
   staff / adv123     no "Manage" section (Employees, Locations, Reports, Settings), cannot delete products

Every assignment, shift, stock transaction, maintenance record and product added stores the name of
the user who made it, shown as "by ..." in the logs and in the CSV reports.

FILES
server.py            Backend: login, roles, all rules, IDs, statuses, assignments, repairs, validation, reports, CSV, uploads.
requirements.txt     Python version / dependencies (standard library only).
data/data.json       Your live inventory data (the server reads and writes this file).
data/demo_data.json  Demo data used by Settings > Reset demo data.
data/users.json      Logins (created on first run; passwords stored as salted hashes).
data/uploads/        Uploaded invoice files.
static/index.html    Page shell; loads React from the internet (cdnjs).
static/app.js        React frontend (all screens and forms).
static/style.css     Styling.
