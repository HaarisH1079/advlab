ASSETDESK v2.2 — Python backend + React frontend

RUN
1. Install Python 3.8 or newer (see requirements.txt — nothing else to install).
2. Open a terminal in this folder and run:   python server.py
3. Your browser opens http://localhost:8000  (keep the terminal open; Ctrl+C stops it).
   Another port:  python server.py 9000

LOGIN (created on first run; change them in Settings > Users & logins)
   admin / admin123   full access
   staff / adv123     no "Manage" section (Employees, Locations, Reports, Settings), cannot delete products.
                      When staff add a product it is sent to the admin as a request (Product Requests page);
                      the product is created only when an admin approves it. Admins add products directly.

Every assignment, shift, stock transaction, maintenance record and product added stores the name of
the user who made it, shown as "by ..." in the logs and in the CSV reports.

FILES
server.py            Backend: login, roles, all rules, IDs, statuses, assignments, repairs, validation, reports, CSV, uploads.
requirements.txt     Python version / dependencies (standard library only).
data/data.json       Your live inventory data (the server reads and writes this file).
data/demo_data.json  Demo data used by Settings > Reset demo data.
data/users.json      Logins (created on first run; passwords stored as salted hashes).
data/uploads/        Uploaded invoice files.
api/index.py         Vercel entry point (runs server.py).
vercel.json          Vercel settings: sends every URL to api/index.py.
static/index.html    Page shell; loads React from the internet (cdnjs).
static/app.js        React frontend (all screens and forms).
static/style.css     Styling.

VERCEL (from GitHub)
Vercel cannot keep files, so AssetDesk stores its data in an Upstash Redis database there.
1. Push this folder to GitHub (server.py, api/, vercel.json and static/ at the top of the repo).
2. Vercel > Add New > Project > import the repo. Framework preset: Other. Deploy.
3. In the Vercel project open Storage > Create / Connect Database > Upstash (Redis), free plan,
   and connect it to this project. It adds KV_REST_API_URL and KV_REST_API_TOKEN automatically.
4. Settings > Environment Variables: add SECRET_KEY = any long random text.
5. Deployments > Redeploy. Open the site, log in as admin / admin123 and change the passwords.
On Vercel an invoice file can be at most 3 MB (Vercel's upload limit).

PUT IT ON THE INTERNET (website)
The app needs a host that runs Python and keeps files on a disk that survives restarts
(your data lives in data.json, users.json and uploads/).
- Railway / Render: upload this folder to a GitHub repo, create a new web service from it
  (it uses the Dockerfile), and attach a persistent volume / disk mounted at /data.
  The host sets PORT and gives you an https:// address; the login cookie is then marked Secure.
- Your own VPS (DigitalOcean, Hostinger, AWS Lightsail...):  docker build -t assetdesk .
  docker run -d -p 8000:8000 -v assetdesk-data:/data --restart unless-stopped assetdesk
  then put Caddy or nginx in front for https and your domain.
Settings:  PORT (port to listen on; also makes it listen on all addresses), HOST, DATA_DIR.
BEFORE GOING LIVE: log in as admin and change the admin and staff passwords in
Settings > Users & logins, and clear the demo data in Settings.
