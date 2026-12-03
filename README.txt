ASSETDESK v2.5 — Python backend + React app (Vite)

RUN (no Node.js needed: the React app is already built into static/)
1. Install Python 3.8 or newer (see requirements.txt).
2. Open a terminal in this folder and run:   python server.py
3. Your browser opens http://localhost:8000  (keep the terminal open; Ctrl+C stops it).
   Another port:  python server.py 9000

WORK ON THE REACT APP (needs Node.js 18 or newer)
   cd frontend
   npm install            (once)
   npm run dev            -> http://localhost:5173 with live reload; keep `python server.py` running for the API
   npm run build          -> rebuilds static/ so `python server.py` serves your changes on :8000
   npm run lint           -> checks the code

LOGIN (created on first run; change them in Settings > Users & logins)
   admin / admin123   full access
   staff / adv123     no "Manage" section (Employees, Locations, Reports, Settings), cannot delete products.
                      When staff add a product it is sent to the admin as a request (Product Requests page);
                      the product is created only when an admin approves it. Admins add products directly.

TRASH (Assignments & Shifts > Trash tab)
   Drag products or the basket onto Trash to mark them dead (with a reason and date). The list shows how long
   each product lived, its purchase and repair cost and how much of its life it was in use. "Life report" prints
   one product's full lifetime report; "Report" prints all dead stock; "CSV" downloads it. Admins can restore.

Every assignment, shift, stock transaction, maintenance record and product added stores the name of
the user who made it, shown as "by ..." in the logs and in the CSV reports.

MONGODB ATLAS (optional: keep all data and invoice files in the cloud)
1. pip install -r requirements.txt          (installs pymongo)
2. Copy mongodb_uri.example.txt to mongodb_uri.txt and paste your Atlas connection string in it.
3. python server.py   ->  it prints "Data is stored in: MongoDB Atlas (database 'assetdesk')".
On the first start the server copies your current data/data.json, logins and data/uploads files into Atlas.
Atlas collections: assets, people, systems, movements, transactions, maintenance, requests, users, settings,
and invoice files in GridFS (invoices.files + invoices.chunks). Delete mongodb_uri.txt to go back to local files.
Never share or upload mongodb_uri.txt: it contains your database password.

FILES
server.py                Backend: login, roles, all rules, IDs, statuses, assignments, repairs, validation, reports, CSV, uploads.
requirements.txt         Python dependencies (pymongo, only needed for MongoDB Atlas).
mongodb_uri.example.txt  Template for your Atlas connection string (save as mongodb_uri.txt).
data/data.json           Your live inventory data when not using Atlas.
data/demo_data.json      Demo data used by Settings > Reset demo data.
data/secret.key          Key that signs login cookies (created on first run).
data/users.json          Logins (created on first run; passwords stored as salted hashes).
data/uploads/            Uploaded invoice files when not using Atlas.
static/                  The built React app (made by `npm run build`; do not edit by hand).
frontend/                React source code (Vite project):
  package.json, vite.config.js, index.html
  src/main.jsx           Starts React.
  src/App.jsx            App shell: login check, sidebar menu, pages, basket, modals.
  src/api.js             Calls to the Python backend (/api/...).
  src/utils.js           Shared helpers (money, dates, icons, drag & drop, dead-stock maths, CSV).
  src/style.css          Styling.
  src/components/        ui.jsx (buttons, tags, modal, form fields), modals.jsx (all forms),
                         devices.jsx, dragdrop.jsx (basket, drop zones, lab systems), trash.jsx (Trash + reports)
  src/pages/             One file per screen: Dashboard, Inventory, Maintenance, Transactions, Assignments,
                         Requests, Employees, EmployeeDetail, Locations, LocationDetail, Reports, Settings, Login
