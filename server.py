"""
AssetDesk - Office Hardware Inventory
Python backend (standard library only, no pip install needed).

Run:   python server.py            (then open http://localhost:8000)
       python server.py 9000       (use another port)

Hosting on Vercel: the same file exposes a WSGI "app" (see api/index.py and vercel.json).
       Vercel cannot keep files, so connect an Upstash Redis database (Vercel > Storage); when
       KV_REST_API_URL / KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL / _TOKEN) are set, data, logins
       and invoice files are stored there instead of ./data. Set SECRET_KEY to any long random text.

Hosting as a website (Render, Railway, a VPS, Docker...):
       PORT=8000 HOST=0.0.0.0 python server.py --no-browser
       DATA_DIR=/var/data          keep data.json, users.json and uploads on a persistent disk
       If PORT is set by the host, the server listens on 0.0.0.0 automatically.

- Serves the React frontend from ./static
- Stores all inventory data in ./data/data.json (created from ./data/demo_data.json on first run)
- Every rule (IDs, statuses, assignments, repairs, validation, reports, CSV export) lives here.
- Login: users are kept in ./data/users.json (passwords stored as salted PBKDF2 hashes).
  Default accounts on first run: admin / admin123 (full access) and staff / adv123 (no "Manage" section).
- Every assignment, shift, stock transaction and maintenance record stores who made it ("by").
- Staff cannot add products directly: their Add Product becomes a request that an admin approves or rejects.
- Invoice files are stored in ./data/uploads.
"""
import base64
import copy
import csv
import hashlib
import hmac
import io
import json
import secrets
import os
import re
import shutil
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
from email.message import Message
from http import HTTPStatus
import webbrowser
from datetime import date
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

BASE = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE, "static")
DATA_DIR = os.environ.get("DATA_DIR") or os.path.join(BASE, "data")
DATA_FILE = os.path.join(DATA_DIR, "data.json")
DEMO_FILE = os.path.join(BASE, "data", "demo_data.json")  # shipped with the code, read-only
USERS_FILE = os.path.join(DATA_DIR, "users.json")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
UPLOAD_TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                ".webp": "image/webp", ".gif": "image/gif"}
MAX_UPLOAD = 10 * 1024 * 1024  # 10 MB per invoice file (3 MB on Vercel, see below)
MAX_BULK = 500
DEFAULT_USERS = [("admin", "Administrator", "admin", "admin123"), ("staff", "Staff", "staff", "adv123")]

STORE = "Inventory"  # where every new / returned product waits until it is assigned
STATUSES = ["Available", "Live", "Assigned", "Repair", "Dead"]
ASSIGN_ACTIONS = ["Assign to employee", "Transfer location", "Return to store"]
TX_TYPES = ["Purchase / Stock In", "Return to Store", "Stock Adjustment", "Stock Out"]
MAINT_STATUSES = ["Open", "In Progress", "Resolved"]
ASSET_CATS = ["Laptop", "Desktop Computer", "Server", "Monitor", "Printer", "Scanner", "Projector",
              "Network Switch", "Router", "UPS (Power Backup)", "Smart TV", "Biometric Device"]
COMPONENT_CATS = ["Mouse", "Keyboard", "RAM", "SSD", "HDD", "CPU", "Motherboard", "Graphics Card (GPU)",
                  "Power Supply (PSU)", "Cooling Fan", "Heat Sink", "Network Card", "Wi-Fi Adapter", "Webcam",
                  "Microphone", "Headset", "Speakers", "Display Cable (HDMI, DP, VGA)", "USB Hub",
                  "Docking Station", "Laptop Battery", "Adapter / Charger", "CMOS Battery", "Processor Cooler",
                  "Memory Card"]
CAT_RENAMES = {"Desktop / CPU": "Desktop Computer", "UPS": "UPS (Power Backup)", "Networking": "Network Switch"}

LOCK = threading.Lock()
SESSION_DAYS = 7

# ----------------------------------------------------------------- storage backend
# Files in DATA_DIR by default. With an Upstash Redis (REST) database configured, everything goes there,
# which is what Vercel needs (its functions cannot keep files).
KV_URL = (os.environ.get("KV_REST_API_URL") or os.environ.get("UPSTASH_REDIS_REST_URL") or "").rstrip("/")
KV_TOKEN = os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN") or ""
USE_KV = bool(KV_URL and KV_TOKEN)
KV_PREFIX = os.environ.get("KV_PREFIX") or "assetdesk:"
ON_VERCEL = bool(os.environ.get("VERCEL"))
if USE_KV or ON_VERCEL:
    MAX_UPLOAD = 3 * 1024 * 1024  # Vercel accepts request bodies up to 4.5 MB (the file is sent base64-encoded)
STORE_FILES = {"data": "data.json", "users": "users.json", "secret": "secret.key"}


def kv(*cmd):
    req = urllib.request.Request(KV_URL, data=json.dumps([str(c) for c in cmd]).encode("utf-8"), method="POST",
                                 headers={"Authorization": "Bearer " + KV_TOKEN, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=25) as res:
            out = json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise OSError("database error %s: %s" % (e.code, e.read()[:200].decode("utf-8", "replace")))
    except urllib.error.URLError as e:
        raise OSError("cannot reach the database: %s" % e.reason)
    if isinstance(out, dict) and out.get("error"):
        raise OSError("database error: %s" % out["error"])
    return out.get("result") if isinstance(out, dict) else None


def store_get(name):
    """Read a stored text document ("data", "users", "secret"); None if it does not exist yet."""
    if USE_KV:
        return kv("GET", KV_PREFIX + name)
    path = os.path.join(DATA_DIR, STORE_FILES[name])
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return f.read()


def store_put(name, text):
    if USE_KV:
        kv("SET", KV_PREFIX + name, text)
        return
    os.makedirs(DATA_DIR, exist_ok=True)
    path = os.path.join(DATA_DIR, STORE_FILES[name])
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


def upload_put(fid, raw):
    if USE_KV:
        kv("SET", KV_PREFIX + "upload:" + fid, base64.b64encode(raw).decode("ascii"))
        return
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    with open(os.path.join(UPLOAD_DIR, fid), "wb") as f:
        f.write(raw)


def upload_get(fid):
    if USE_KV:
        v = kv("GET", KV_PREFIX + "upload:" + fid)
        return base64.b64decode(v) if v else None
    path = os.path.join(UPLOAD_DIR, fid)
    if not os.path.isfile(path):
        return None
    with open(path, "rb") as f:
        return f.read()


def upload_exists(fid):
    if USE_KV:
        return bool(kv("EXISTS", KV_PREFIX + "upload:" + fid))
    return os.path.isfile(os.path.join(UPLOAD_DIR, fid))


class write_lock:
    """One change at a time. Threads share LOCK; separate Vercel instances share a short lock in the database."""
    def __init__(self, shared):
        self.shared = shared and USE_KV
        self.token = secrets.token_hex(8)

    def __enter__(self):
        LOCK.acquire()
        if self.shared:
            for _ in range(100):
                if kv("SET", KV_PREFIX + "lock", self.token, "NX", "PX", "15000"):
                    return self
                time.sleep(0.1)
            LOCK.release()
            raise ApiError("The server is busy, please try again", 503)
        return self

    def __exit__(self, *exc):
        try:
            if self.shared and kv("GET", KV_PREFIX + "lock") == self.token:
                kv("DEL", KV_PREFIX + "lock")
        finally:
            LOCK.release()
        return False
ACTOR = {"name": "", "role": ""}   # who is making the current change (set per request while LOCK is held)


def actor():
    return ACTOR["name"] or "—"


class ApiError(Exception):
    def __init__(self, message, code=400):
        super().__init__(message)
        self.message = message
        self.code = code


# ----------------------------------------------------------------- users & login

def hash_pw(password, salt=None):
    salt = salt or secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 200_000).hex()
    return salt, h


def load_users():
    text = store_get("users")
    if text is None:
        users = []
        for u, name, role, pw in DEFAULT_USERS:
            salt, h = hash_pw(pw)
            users.append({"username": u, "name": name, "role": role, "salt": salt, "hash": h})
        save_users(users)
        return users
    return json.loads(text)


def save_users(users):
    store_put("users", json.dumps(users, indent=2))


_SECRET = {}


def secret_key():
    """Signs login cookies. SECRET_KEY from the environment, else generated once and stored."""
    if "k" not in _SECRET:
        k = os.environ.get("SECRET_KEY") or store_get("secret")
        if not k:
            k = secrets.token_hex(32)
            store_put("secret", k)
        _SECRET["k"] = k
    return _SECRET["k"].encode("utf-8")


def token_sig(u, exp):
    msg = "%s|%s|%s" % (u["username"], exp, u["hash"][:16])  # a password change ends old sessions
    return hmac.new(secret_key(), msg.encode("utf-8"), hashlib.sha256).hexdigest()[:40]


def make_token(u):
    exp = str(int(time.time()) + SESSION_DAYS * 86400)
    name = base64.urlsafe_b64encode(u["username"].encode("utf-8")).decode("ascii").rstrip("=")
    return "%s.%s.%s" % (name, exp, token_sig(u, exp))


def public_user(u):
    return {"username": u["username"], "name": u["name"], "role": u["role"]}


def check_login(username, password):
    for u in load_users():
        if u["username"].lower() == (username or "").strip().lower():
            if hmac.compare_digest(hash_pw(password or "", u["salt"])[1], u["hash"]):
                return u
    return None


def user_for_token(token):
    """Login cookies are signed, so they work across restarts and across Vercel instances."""
    try:
        name, exp, sig = (token or "").split(".")
        name = base64.urlsafe_b64decode(name + "=" * (-len(name) % 4)).decode("utf-8")
        if int(exp) < time.time():
            return None
    except (ValueError, TypeError):
        return None
    u = next((x for x in load_users() if x["username"] == name), None)
    return u if u and hmac.compare_digest(token_sig(u, exp), sig) else None


def users_api(method, p, body, me):
    users = load_users()
    find = lambda name: next((u for u in users if u["username"] == name), None)
    if method == "GET" and len(p) == 1:
        return {"ok": True, "users": [public_user(u) for u in users]}
    if method == "POST" and len(p) == 1:
        username = s(body.get("username")).lower()
        if not re.match(r"^[a-z0-9._-]{3,30}$", username):
            raise ApiError("Username: 3-30 letters, numbers, dot, dash or underscore")
        if find(username):
            raise ApiError("That username already exists")
        if len(s(body.get("password"))) < 6:
            raise ApiError("Password must be at least 6 characters")
        salt, h = hash_pw(s(body.get("password")))
        users.append({"username": username, "name": s(body.get("name")) or username,
                      "role": "admin" if body.get("role") == "admin" else "staff", "salt": salt, "hash": h})
        save_users(users)
        return {"ok": True, "message": "User added", "users": [public_user(u) for u in users]}
    u = find(p[1]) if len(p) == 2 else None
    if not u:
        raise ApiError("User not found", 404)
    admins = [x for x in users if x["role"] == "admin"]
    if method == "PUT":
        if s(body.get("name")):
            u["name"] = s(body.get("name"))
        role = "admin" if body.get("role") == "admin" else "staff" if body.get("role") == "staff" else u["role"]
        if u["role"] == "admin" and role != "admin" and len(admins) == 1:
            raise ApiError("Keep at least one admin")
        u["role"] = role
        if s(body.get("password")):
            if len(s(body.get("password"))) < 6:
                raise ApiError("Password must be at least 6 characters")
            u["salt"], u["hash"] = hash_pw(s(body.get("password")))
        save_users(users)
        return {"ok": True, "message": "User updated", "users": [public_user(x) for x in users]}
    if method == "DELETE":
        if u["username"] == me["username"]:
            raise ApiError("You cannot delete your own account")
        if u["role"] == "admin" and len(admins) == 1:
            raise ApiError("Keep at least one admin")
        users = [x for x in users if x is not u]
        save_users(users)  # their login cookie stops working: the user no longer exists
        return {"ok": True, "message": "User deleted", "users": [public_user(x) for x in users]}
    raise ApiError("Not found", 404)


# Parts of the API only an admin may use (the "Manage" section: employees, locations, reports, settings).
ADMIN_ONLY = {"employees", "locations", "categories", "systems", "restore", "wipe", "reset", "users", "export", "backup"}


# ----------------------------------------------------------------- invoice uploads

def save_upload(body):
    name = os.path.basename(s(body.get("name"))) or "invoice"
    ext = os.path.splitext(name)[1].lower()
    if ext not in UPLOAD_TYPES:
        raise ApiError("Invoice must be a PDF or an image (PNG, JPG, WEBP, GIF)")
    try:
        raw = base64.b64decode(s(body.get("data")).split(",")[-1], validate=True)
    except (ValueError, TypeError):
        raise ApiError("Could not read the file")
    if not raw:
        raise ApiError("The file is empty")
    if len(raw) > MAX_UPLOAD:
        raise ApiError("File is larger than %d MB" % (MAX_UPLOAD // (1024 * 1024)))
    fid = secrets.token_hex(12) + ext
    upload_put(fid, raw)
    return {"ok": True, "file": {"id": fid, "name": name}}


def upload_file(fid):
    if not re.match(r"^[0-9a-f]{24}\.[a-z]+$", fid or ""):
        raise ApiError("File not found", 404)
    raw = upload_get(fid)
    if raw is None:
        raise ApiError("File not found", 404)
    return raw


def clean_file(v):
    """Keep only a valid {id, name} reference to an uploaded invoice file."""
    if isinstance(v, dict) and re.match(r"^[0-9a-f]{24}\.[a-z]+$", s(v.get("id"))) and upload_exists(s(v.get("id"))):
        return {"id": s(v.get("id")), "name": s(v.get("name")) or "invoice"}
    return None


# ----------------------------------------------------------------- storage

def today():
    return date.today().isoformat()


def load_db():
    text = store_get("data")
    if text is None:  # first run: start from the demo data
        with open(DEMO_FILE, encoding="utf-8") as f:
            text = f.read()
        store_put("data", text)
    db = json.loads(text)
    migrate(db)
    return db


def save_db(db):
    migrate(db)
    store_put("data", json.dumps(db, indent=2 if not USE_KV else None, ensure_ascii=False))


# ----------------------------------------------------------------- data rules

def cat_type(db, c):
    return db.get("catTypes", {}).get(c, "Asset")


def is_location(db, loc):
    return loc in db["labs"]


def derive_status(db, a):
    """Available = in Inventory, Live = at a location, Assigned = with an employee.
    Repair and Dead are set manually / by maintenance and are kept."""
    if a.get("status") not in ("Repair", "Dead"):
        a["status"] = "Assigned" if a.get("employee") else ("Live" if is_location(db, a.get("location")) else "Available")


def migrate(d):
    """Bring any older data file up to the current shape. Safe to run many times."""
    for k in ["categories", "people", "assets", "systems", "transactions", "maintenance", "movements", "labs", "requests"]:
        d.setdefault(k, [])
    d.setdefault("catTypes", {})
    # Labs and office locations are one thing now: every place lives in d["labs"]; d["locations"] is only the store.
    for loc in d.get("locations", []):
        if loc != STORE and loc not in d["labs"]:
            d["labs"].append(loc)
    d["locations"] = [STORE]
    if not d["catTypes"]:
        d["categories"] = [CAT_RENAMES.get(c, c) for c in d["categories"]]
        for a in d["assets"]:
            a["category"] = CAT_RENAMES.get(a.get("category"), a.get("category"))
        for c in ASSET_CATS + COMPONENT_CATS:
            if c not in d["categories"]:
                d["categories"].append(c)
        d["categories"] = list(dict.fromkeys(d["categories"]))
        for c in d["categories"]:
            d["catTypes"][c] = "Component" if (c in COMPONENT_CATS or c == "Accessories") else "Asset"
    for c in d["categories"]:
        d["catTypes"].setdefault(c, "Asset")
    # records made before logins existed have no "by"; anything new without it is stamped in handle_api
    for k in ["movements", "transactions", "maintenance"]:
        for rec in d[k]:
            rec.setdefault("by", "")
    for a in d["assets"]:
        if a.get("status") == "Under Repair":
            a["status"] = "Repair"
        if a.get("status") == "Retired":
            a["status"] = "Dead"
        if not a.get("condition"):
            a["condition"] = "Not Working" if a.get("status") in ("Repair", "Dead") else "Working"
        derive_status(d, a)
        prune_systems(d, a)  # drop stale system parts left behind by older versions


def next_product_id(db, pcat):
    prefix = "CMP-" if pcat == "COMPONENT" else "AST-"
    rx = re.compile("^" + prefix + r"(\d+)$")
    nums = [int(m.group(1)) for a in db["assets"] for m in [rx.match(a.get("id", ""))] if m]
    return prefix + str(max([1000] + nums) + 1)


def find_asset(db, asset_id):
    for a in db["assets"]:
        if a["id"] == asset_id:
            return a
    raise ApiError("Product not found", 404)


def find_person(db, name=None, pid=None):
    for p in db["people"]:
        if (name is not None and p["name"] == name) or (pid is not None and p["id"] == pid):
            return p
    return None


def place_of(a):
    return a["employee"] + " · " + a["location"] if a.get("employee") else a.get("location", "")


def sync_repair(db, asset_id):
    """An open / in-progress case puts the product in Repair (Not Working); closing the last one restores it."""
    a = next((x for x in db["assets"] if x["id"] == asset_id), None)
    if not a or a.get("status") == "Dead":
        return
    open_case = any(m["assetId"] == asset_id and m["status"] != "Resolved" for m in db["maintenance"])
    if open_case:
        a["status"] = "Repair"
        a["condition"] = "Not Working"
    elif a.get("status") == "Repair":
        a["condition"] = "Working"
        a["status"] = ""
        derive_status(db, a)


def s(v):
    return str(v if v is not None else "").strip()


def num(v):
    try:
        return float(v) if "." in str(v) else int(v or 0)
    except (TypeError, ValueError):
        return 0


# ----------------------------------------------------------------- products

PRODUCT_FIELDS = ["name", "category", "brand", "model", "serial", "purchaseDate", "vendor", "invoice", "warranty", "notes"]


def add_product(db, body):
    pcat = "COMPONENT" if body.get("pcat") == "COMPONENT" else "ASSET"
    a = {k: s(body.get(k)) for k in PRODUCT_FIELDS}
    a["id"] = s(body.get("id")) or next_product_id(db, pcat)
    a["purchaseCost"] = num(body.get("purchaseCost"))
    a["invoiceFile"] = clean_file(body.get("invoiceFile"))
    if not a["name"]:
        raise ApiError("Product name is required")
    if not a["category"]:
        raise ApiError("Select a product type")
    want = "Component" if pcat == "COMPONENT" else "Asset"
    if a["category"] not in db["categories"]:
        db["categories"].append(a["category"])
        db["catTypes"][a["category"]] = want
    elif cat_type(db, a["category"]) != want:
        raise ApiError(a["category"] + " is not a " + want.lower() + " type")
    if any(x["id"] == a["id"] for x in db["assets"]):
        raise ApiError("That ID already exists")
    # A new product is never assigned: it waits in Inventory, Available (Working unless switched off).
    cond = "Not Working" if body.get("condition") == "Not Working" else "Working"
    a.update(location=STORE, status="Available", condition=cond, employee="", dept="", assignedDate="",
             addedBy=actor(), addedOn=today())
    db["assets"].append(a)
    db["movements"].append({"date": today(), "assetId": a["id"], "action": "Added to register",
                            "from": "—", "to": STORE, "notes": s(body.get("bulkNote"))})
    return "Product added successfully"


def add_products_bulk(db, body):
    """Add many identical products at once (e.g. 10 × RAM). Each gets its own ID; serials are optional, one per line."""
    try:
        qty = int(body.get("quantity") or 0)
    except (TypeError, ValueError):
        qty = 0
    if qty < 2 or qty > MAX_BULK:
        raise ApiError("Quantity must be between 2 and %d" % MAX_BULK)
    serials = [s(x) for x in (body.get("serials") or []) if s(x)]
    if len(serials) > qty:
        raise ApiError("More serial numbers (%d) than the quantity (%d)" % (len(serials), qty))
    if len(set(serials)) != len(serials):
        raise ApiError("Serial numbers must be different")
    pcat = "COMPONENT" if body.get("pcat") == "COMPONENT" else "ASSET"
    ids = []
    for i in range(qty):
        one = dict(body, id=next_product_id(db, pcat), serial=serials[i] if i < len(serials) else "",
                   bulkNote="Bulk add of %d" % qty)
        add_product(db, one)
        ids.append(one["id"])
    return "Added %d products (%s to %s)" % (qty, ids[0], ids[-1])


def set_condition(db, asset_id, body):
    a = find_asset(db, asset_id)
    cond = "Not Working" if body.get("condition") == "Not Working" else "Working"
    if a.get("status") == "Dead" and cond == "Working":
        raise ApiError("A dead product cannot be marked working")
    if a.get("status") == "Repair" and cond == "Working":
        raise ApiError("Resolve the open maintenance case to mark it working")
    a["condition"] = cond
    a["conditionBy"] = actor()
    return a["name"] + " marked " + cond.lower()


def update_product(db, asset_id, body):
    o = find_asset(db, asset_id)
    a = dict(o)
    for k in PRODUCT_FIELDS:
        if k in body:
            a[k] = s(body.get(k))
    a["purchaseCost"] = num(body.get("purchaseCost", o.get("purchaseCost")))
    a["location"] = s(body.get("location", o.get("location"))) or STORE
    a["status"] = s(body.get("status", o.get("status"))) or "Available"
    a["condition"] = s(body.get("condition", o.get("condition"))) or "Working"
    a["employee"] = s(body.get("employee", o.get("employee")))
    if "invoiceFile" in body:
        a["invoiceFile"] = clean_file(body.get("invoiceFile"))
    a["updatedBy"] = actor()
    if not a["name"]:
        raise ApiError("Product name is required")
    if not a["category"]:
        raise ApiError("Select a product type")
    if a["category"] not in db["categories"]:
        db["categories"].append(a["category"])
        db["catTypes"][a["category"]] = "Component" if body.get("pcat") == "COMPONENT" else "Asset"
    if a["location"] != STORE and a["location"] not in db["labs"]:
        raise ApiError("Unknown location")
    if a["status"] not in STATUSES:
        raise ApiError("Unknown status")
    if a["status"] == "Dead":
        a["condition"] = "Not Working"
    if a["employee"]:
        p = find_person(db, name=a["employee"])
        if not p:
            raise ApiError("Unknown employee")
        a["dept"] = p.get("dept", "")
    else:
        a["dept"] = ""
    derive_status(db, a)
    if o.get("location") != a["location"] or (o.get("employee") or "") != a["employee"]:
        if a["employee"] and o.get("employee") != a["employee"]:
            a["assignedDate"] = today()
            action = "Assigned"
        elif not a["employee"] and o.get("employee"):
            action = "Returned to store"
        else:
            action = "Transferred"
        if not a["employee"]:
            a["assignedDate"] = ""
        to = a["employee"] + " · " + a["dept"] + " · " + a["location"] if a["employee"] else a["location"]
        db["movements"].append({"date": today(), "assetId": asset_id, "action": action, "from": place_of(o),
                                "to": to, "notes": "Changed from product edit form"})
    o.update(a)
    return "Product updated"


def delete_product(db, asset_id):
    find_asset(db, asset_id)
    db["assets"] = [x for x in db["assets"] if x["id"] != asset_id]
    for sy in db["systems"]:
        sy["assetIds"] = [i for i in sy["assetIds"] if i != asset_id]
    return "Product deleted"


def assign(db, body):
    a = find_asset(db, s(body.get("assetId")))
    if a.get("status") == "Dead":
        raise ApiError("A dead product cannot be moved")
    act = s(body.get("action"))
    if act not in ASSIGN_ACTIONS:
        raise ApiError("Unknown action")
    dt = s(body.get("date")) or today()
    notes = s(body.get("notes"))
    frm = place_of(a)
    if act == "Assign to employee":
        p = find_person(db, name=s(body.get("person")))
        if not p:
            raise ApiError("Choose an employee")
        if a.get("status") == "Repair":
            raise ApiError("Device is under repair — resolve the maintenance case first")
        # an employee without a location keeps the device where it is
        a.update(employee=p["name"], dept=p.get("dept", ""), location=p.get("location") or a.get("location") or STORE,
                 status="Assigned", assignedDate=dt)
        to = p["name"] + " · " + p.get("dept", "") + " · " + a["location"]
    else:
        loc = STORE if act == "Return to store" else s(body.get("location"))
        if not loc:
            raise ApiError("Choose the new location")
        if loc != STORE and loc not in db["labs"]:
            raise ApiError("Unknown location")
        if act == "Transfer location" and loc == a.get("location"):
            raise ApiError("New location is the same as the current location")
        a["location"] = loc
        if act == "Return to store":
            a.update(employee="", dept="", assignedDate="")
            to = "Store · " + loc
        else:
            to = loc
        derive_status(db, a)
    db["movements"].append({"date": dt, "assetId": a["id"], "action": act, "from": frm, "to": to, "notes": notes})
    prune_systems(db, a)
    return "Asset movement recorded"


def system_of(db, asset_id):
    return next((x for x in db["systems"] if asset_id in x["assetIds"]), None)


def prune_systems(db, a):
    """Keep systems honest: a part must sit, unassigned, in the system's own lab."""
    for sy in db["systems"]:
        if a["id"] in sy["assetIds"] and (a.get("employee") or a.get("location") != sy["lab"]):
            sy["assetIds"] = [i for i in sy["assetIds"] if i != a["id"]]


def place_in_lab(db, a):
    sy = system_of(db, a["id"])
    return a["location"] + (" · " + sy["name"] if sy else "")


def shift_in_lab(db, a, sy, dt, notes):
    """Move a product between systems of the same lab (sy = None means 'Not in a system')."""
    frm = place_in_lab(db, a)
    for x in db["systems"]:
        x["assetIds"] = [i for i in x["assetIds"] if i != a["id"]]
    if sy:
        sy["assetIds"].append(a["id"])
    to = place_in_lab(db, a)
    if frm != to:
        db["movements"].append({"date": dt, "assetId": a["id"], "action": "Shift system", "from": frm, "to": to, "notes": notes})
    return frm != to


def move_many(db, body):
    """Basket drop on the Assignments page: move several products at once.
    target = {"type": "employee", "id": EMP} | {"type": "location", "name": LOC} | {"type": "inventory"}
             | {"type": "system", "id": SYS}  (put the products into that system, moving them to its lab first).
    Dropping on a location the product is already in takes it out of its system ("Not in a system").
    All or nothing: if any product cannot move, nothing is saved."""
    ids = [s(i) for i in body.get("assetIds") or []]
    if not ids:
        raise ApiError("The basket is empty")
    t = body.get("target") or {}
    kind = s(t.get("type"))
    dt = s(body.get("date")) or today()
    notes = s(body.get("notes")) or "Moved with the basket"
    if kind == "employee":
        p = find_person(db, pid=s(t.get("id")))
        if not p:
            raise ApiError("Unknown employee")
        req = {"action": "Assign to employee", "person": p["name"]}
        dest = p["name"]
    elif kind == "location":
        loc = s(t.get("name"))
        if loc not in db["labs"]:
            raise ApiError("Unknown location")
        req = {"action": "Transfer location", "location": loc}
        dest = loc
    elif kind == "inventory":
        req = {"action": "Return to store"}
        dest = STORE
    elif kind == "system":
        target_sys = next((x for x in db["systems"] if x["id"] == s(t.get("id"))), None)
        if not target_sys:
            raise ApiError("Unknown system")
        req = {"action": "Transfer location", "location": target_sys["lab"]}
        dest = target_sys["lab"] + " · " + target_sys["name"]
    else:
        raise ApiError("Unknown drop target")
    moved = 0
    target_sys = target_sys if kind == "system" else None
    for i in ids:
        a = find_asset(db, i)
        if kind == "employee" and a.get("employee") == req["person"]:
            continue
        if kind == "location" and a.get("location") == dest and not a.get("employee"):
            if system_of(db, i):  # same lab: take it out of its system
                if a.get("status") == "Dead":
                    raise ApiError(a["name"] + ": A dead product cannot be moved")
                shift_in_lab(db, a, None, dt, notes)
                moved += 1
            continue
        if kind == "system":
            if i in target_sys["assetIds"]:
                continue
            if a.get("status") == "Dead":
                raise ApiError(a["name"] + ": A dead product cannot be moved")
            if a.get("location") != target_sys["lab"] or a.get("employee"):
                had = a.get("employee")
                orig_from = place_of(a)
                if had and a.get("location") == target_sys["lab"]:
                    a["location"] = STORE
                try:
                    assign(db, dict(req, assetId=i, date=dt, notes=notes))
                except ApiError as e:
                    raise ApiError(a["name"] + ": " + e.message)
                if had:
                    db["movements"][-1]["from"] = orig_from
                    a.update(employee="", dept="", assignedDate="")
                    derive_status(db, a)
                db["movements"][-1]["to"] = dest
                for x in db["systems"]:
                    x["assetIds"] = [k for k in x["assetIds"] if k != i]
                target_sys["assetIds"].append(i)
            else:
                shift_in_lab(db, a, target_sys, dt, notes)
            moved += 1
            continue
        if kind == "inventory" and a.get("location") == STORE and not a.get("employee"):
            continue
        had_employee = kind == "location" and a.get("employee")
        orig_from = place_of(a)
        if had_employee and a.get("location") == dest:
            a["location"] = STORE  # same room: only taking it off the employee
        try:
            assign(db, dict(req, assetId=i, date=dt, notes=notes))
        except ApiError as e:
            raise ApiError(a["name"] + ": " + e.message)
        if had_employee:
            # moving a device into a location takes it off the employee
            db["movements"][-1]["from"] = orig_from
            a.update(employee="", dept="", assignedDate="")
            derive_status(db, a)
            prune_systems(db, a)
        moved += 1
    if not moved:
        raise ApiError("Those products are already at " + dest)
    return "%d product%s moved to %s" % (moved, "" if moved == 1 else "s", dest)


# ----------------------------------------------------------------- staff product requests

def next_request_id(db):
    nums = [int(x["id"][4:]) for x in db["requests"] if re.match(r"^REQ-\d+$", x.get("id", ""))]
    return "REQ-" + str(max([0] + nums) + 1).zfill(3)


def request_product(db, body, kind):
    """Staff cannot add products directly: the form is checked, then saved as a request for an admin."""
    payload = {k: v for k, v in body.items() if k not in ("bulkNote",)}
    if kind == "single":
        payload.pop("id", None)  # the ID is given when the admin approves
    trial = copy.deepcopy(db)
    (add_products_bulk if kind == "bulk" else add_product)(trial, dict(payload))  # raises ApiError if invalid
    req = {"id": next_request_id(db), "kind": kind, "payload": payload, "status": "Pending",
           "requestedBy": actor(), "requestedOn": today(), "decidedBy": "", "decidedOn": "", "note": "", "result": ""}
    db["requests"].append(req)
    qty = int(body.get("quantity") or 0) if kind == "bulk" else 1
    return "Request %s sent to admin for approval (%s%s)" % (req["id"], ("%d × " % qty) if qty > 1 else "", s(body.get("name")))


def decide_request(db, rid, approve, body):
    req = next((x for x in db["requests"] if x["id"] == rid), None)
    if not req:
        raise ApiError("Request not found", 404)
    if req["status"] != "Pending":
        raise ApiError("This request was already " + req["status"].lower())
    req.update(decidedBy=actor(), decidedOn=today(), note=s(body.get("note")))
    if not approve:
        req["status"] = "Rejected"
        return "Request %s rejected" % rid
    before = {a["id"] for a in db["assets"]}
    payload = dict(req["payload"])
    try:
        if req["kind"] == "bulk":
            add_products_bulk(db, payload)
        else:
            add_product(db, payload)
    except ApiError as e:
        raise ApiError("Cannot approve: " + e.message)
    new_ids = [a["id"] for a in db["assets"] if a["id"] not in before]
    for a in db["assets"]:
        if a["id"] in new_ids:
            a["addedBy"], a["approvedBy"] = req["requestedBy"], actor()
    for m in db["movements"]:
        if m.get("assetId") in new_ids and m.get("action") == "Added to register" and "by" not in m:
            m["notes"] = ((m.get("notes") or "") + " · " if m.get("notes") else "") + \
                "Requested by %s (%s), approved by %s" % (req["requestedBy"], rid, actor())
    req["status"] = "Approved"
    req["result"] = new_ids[0] if len(new_ids) == 1 else "%s to %s" % (new_ids[0], new_ids[-1])
    return "Request %s approved: %s added" % (rid, req["result"])


# ----------------------------------------------------------------- stock transactions

def tx_from_body(body):
    t = {"type": s(body.get("type")) or TX_TYPES[0], "date": s(body.get("date")) or today(),
         "item": s(body.get("item")), "quantity": num(body.get("quantity")),
         "reference": s(body.get("reference")), "vendor": s(body.get("vendor")), "notes": s(body.get("notes"))}
    if not t["item"] or not t["quantity"] or t["quantity"] < 1:
        raise ApiError("Enter item and valid quantity")
    return t


def tx_index(db, i):
    i = int(i)
    if i < 0 or i >= len(db["transactions"]):
        raise ApiError("Transaction not found", 404)
    return i


# ----------------------------------------------------------------- maintenance

def maint_from_body(db, body):
    m = {"assetId": s(body.get("assetId")), "issue": s(body.get("issue")), "date": s(body.get("date")) or today(),
         "vendor": s(body.get("vendor")), "cost": num(body.get("cost")),
         "status": s(body.get("status")) or "Open", "resolution": s(body.get("resolution"))}
    find_asset(db, m["assetId"])
    if not m["issue"]:
        raise ApiError("Enter the issue description")
    if m["status"] not in MAINT_STATUSES:
        raise ApiError("Unknown status")
    return m


def find_maint(db, mid):
    m = next((x for x in db["maintenance"] if x["id"] == mid), None)
    if not m:
        raise ApiError("Maintenance case not found", 404)
    return m


def next_maint_id(db):
    nums = [int(x["id"][4:]) for x in db["maintenance"] if re.match(r"^MNT-\d+$", x.get("id", ""))]
    return "MNT-" + str(max([0] + nums) + 1).zfill(3)


# ----------------------------------------------------------------- employees, locations, categories, systems

def person_from_body(db, body):
    p = {"id": s(body.get("id")), "name": s(body.get("name")), "dept": s(body.get("dept")),
         "location": s(body.get("location"))}
    if not p["name"]:
        raise ApiError("Name is required")
    if p["location"] and p["location"] not in db["labs"]:
        raise ApiError("Unknown location")
    return p


def rename_location(db, old, new):
    for a in db["assets"]:
        if a.get("location") == old:
            a["location"] = new
    for p in db["people"]:
        if p.get("location") == old:
            p["location"] = new
    for sy in db["systems"]:
        if sy.get("lab") == old:
            sy["lab"] = new


def system_from_body(db, body, current=None):
    loc = current["lab"] if current else s(body.get("location"))
    if loc not in db["labs"]:
        raise ApiError("Unknown location")
    name = s(body.get("name"))
    if not name:
        raise ApiError("System name required")
    if any(x["lab"] == loc and x is not current and x["name"].lower() == name.lower() for x in db["systems"]):
        raise ApiError("A system with this name already exists at this location")
    taken = {i for x in db["systems"] if x is not current for i in x["assetIds"]}
    ids = [s(i) for i in body.get("assetIds") or []]
    for i in ids:
        a = find_asset(db, i)
        if a.get("location") != loc:
            raise ApiError(a["name"] + " is not at " + loc)
        if i in taken:
            raise ApiError(a["name"] + " is already in another system")
    return loc, name, ids


# ----------------------------------------------------------------- reports

def days_to(d):
    try:
        return (date.fromisoformat(d) - date.today()).days
    except (TypeError, ValueError):
        return None


def log_entries(db):
    o = []
    for m in db["movements"]:
        o.append({"k": "Movement", "date": m.get("date", ""), "event": m.get("action", ""), "id": m.get("assetId", ""),
                  "move": (m.get("from") or "—") + " → " + (m.get("to") or "—"), "info": m.get("notes", ""),
                  "by": m.get("by", "")})
    for i, t in enumerate(db["transactions"]):
        o.append({"k": "Stock", "date": t.get("date", ""), "event": t.get("type", ""),
                  "item": t.get("item", "") + (" × " + str(t["quantity"]) if t.get("quantity") else ""),
                  "move": "—", "info": " · ".join(x for x in [t.get("reference"), t.get("vendor"), t.get("notes")] if x),
                  "tx": i, "by": t.get("by", "")})
    for m in db["maintenance"]:
        o.append({"k": "Maintenance", "date": m.get("date", ""), "event": "Maintenance · " + m.get("status", ""),
                  "id": m.get("assetId", ""), "move": "—",
                  "info": " · ".join(x for x in [m.get("issue"), m.get("vendor"), ("₹" + str(m["cost"])) if m.get("cost") else ""] if x),
                  "by": m.get("updatedBy") or m.get("by", "")})
    o.reverse()
    o.sort(key=lambda e: e["date"] or "", reverse=True)
    return o


def filter_logs(db, logs, q="", kind="", frm="", to="", status=""):
    q = (q or "").lower()
    assets = {a["id"]: a for a in db["assets"]}
    out = []
    for e in logs:
        a = assets.get(e.get("id"))
        if status and not (a and a["status"] == status):
            continue
        if kind and e["k"] != kind:
            continue
        if frm and e["date"] < frm:
            continue
        if to and e["date"] > to:
            continue
        hay = " ".join(str(x or "") for x in [e["event"], a and a["name"], a and a.get("serial"), a and a.get("employee"),
                                               e.get("id"), e.get("item"), e["move"], e["info"]]).lower()
        if q and q not in hay:
            continue
        out.append(e)
    return out


def stats(db):
    a = db["assets"]
    cnt = lambda f: sum(1 for x in a if f(x))
    t = date.today()
    months = []
    for i in range(6, -1, -1):
        y, m = t.year, t.month - i
        while m <= 0:
            m += 12
            y -= 1
        months.append((f"{y}-{m:02d}", date(y, m, 1).strftime("%b")))
    chart = []
    for key, label in months:
        received = sum(num(x.get("quantity")) for x in db["transactions"]
                       if (x.get("date") or "").startswith(key) and re.search("Purchase|Stock In", x.get("type", ""), re.I))
        received += sum(1 for x in db["movements"] if (x.get("date") or "").startswith(key) and x.get("action") == "Added to register")
        assigned = sum(1 for x in db["movements"] if (x.get("date") or "").startswith(key) and re.match("assign", x.get("action", ""), re.I))
        chart.append({"label": label, "received": received, "assigned": assigned})
    summary = []
    for typ in ["Asset", "Component"]:
        for c in db["categories"]:
            if cat_type(db, c) != typ:
                continue
            items = [x for x in a if x.get("category") == c]
            row = {"category": c, "type": typ, "total": len(items),
                   "working": sum(1 for x in items if x.get("condition") != "Not Working"),
                   "notWorking": sum(1 for x in items if x.get("condition") == "Not Working")}
            for st in STATUSES:
                row[st] = sum(1 for x in items if x.get("status") == st)
            summary.append(row)
    return {
        "total": len(a),
        "assets": cnt(lambda x: cat_type(db, x.get("category")) == "Asset"),
        "components": cnt(lambda x: cat_type(db, x.get("category")) == "Component"),
        "working": cnt(lambda x: x.get("condition") != "Not Working"),
        "notWorking": cnt(lambda x: x.get("condition") == "Not Working"),
        "byStatus": {st: cnt(lambda x, st=st: x.get("status") == st) for st in STATUSES},
        "maintOpen": sum(1 for m in db["maintenance"] if m.get("status") != "Resolved"),
        "maintDone": sum(1 for m in db["maintenance"] if m.get("status") == "Resolved"),
        "warrantySoon": cnt(lambda x: x.get("warranty") and days_to(x["warranty"]) is not None and 0 <= days_to(x["warranty"]) <= 60),
        "chart": chart,
        "categorySummary": summary,
    }


def state(db):
    return {"db": db, "stats": stats(db), "logs": log_entries(db), "store": STORE, "today": today(), "maxUpload": MAX_UPLOAD,
            "nextIds": {"ASSET": next_product_id(db, "ASSET"), "COMPONENT": next_product_id(db, "COMPONENT")}}


def csv_text(rows):
    buf = io.StringIO()
    w = csv.writer(buf, quoting=csv.QUOTE_ALL, lineterminator="\n")
    for r in rows:
        w.writerow(["" if v is None else v for v in r])
    return "﻿" + buf.getvalue()


def export_csv(db, kind, qs):
    if kind == "assets":
        keys = ["id", "name", "type", "category", "condition", "brand", "model", "serial", "location", "status", "employee",
                "dept", "purchaseDate", "purchaseCost", "vendor", "invoice", "invoiceFile", "warranty", "notes", "addedBy"]
        val = lambda a, k: cat_type(db, a.get("category")) if k == "type" else (a.get(k) or {}).get("name", "") if k == "invoiceFile" else a.get(k, "")
        rows = [keys] + [[val(a, k) for k in keys] for a in db["assets"]]
        return "asset-register.csv", csv_text(rows)
    if kind == "assignments":
        rows = [["Asset ID", "Asset", "Employee", "Department", "Location", "Assigned Date"]] + [
            [a["id"], a["name"], a.get("employee"), a.get("dept"), a.get("location"), a.get("assignedDate")]
            for a in db["assets"] if a.get("status") == "Assigned"]
        return "employee-asset-allocation.csv", csv_text(rows)
    if kind == "maintenance":
        rows = [["Case ID", "Asset ID", "Issue", "Date", "Vendor", "Cost", "Status", "Logged by", "Last updated by", "Resolved by"]] + [
            [m["id"], m["assetId"], m.get("issue"), m.get("date"), m.get("vendor"), m.get("cost"), m.get("status"),
             m.get("by"), m.get("updatedBy"), m.get("resolvedBy")]
            for m in db["maintenance"]]
        return "maintenance-report.csv", csv_text(rows)
    if kind == "transactions":
        rows = [["Date", "Type", "Item", "Quantity", "Reference", "Vendor", "Notes", "By"]] + [
            [t.get("date"), t.get("type"), t.get("item"), t.get("quantity"), t.get("reference"), t.get("vendor"), t.get("notes"), t.get("by")]
            for t in db["transactions"]]
        return "stock-transactions.csv", csv_text(rows)
    if kind == "stock":
        g = lambda k: (qs.get(k) or [""])[0]
        assets = {a["id"]: a for a in db["assets"]}
        logs = filter_logs(db, log_entries(db), g("q"), g("kind"), g("from"), g("to"), g("status"))
        rows = [["Date", "Event", "Device / Item", "Asset ID", "From → To", "Details", "Current status", "By"]]
        for e in logs:
            a = assets.get(e.get("id"))
            rows.append([e["date"], e["event"], a["name"] if a else e.get("item"), e.get("id", ""), e["move"], e["info"],
                         a["status"] if a else "", e.get("by", "")])
        return "stock-report.csv", csv_text(rows)
    raise ApiError("Unknown report", 404)


# ----------------------------------------------------------------- bulk delete (Settings > Delete data)

WIPE_SCOPES = {
    "employees": "All employees",
    "locations": "All locations",
    "products": "All products (assets and components)",
    "assets": "All assets",
    "components": "All components",
    "shiftlogs": "All shift logs",
    "all": "All data",
}


def remove_assets(db, keep):
    """Delete every product for which keep(a) is False, plus its systems links, repairs and shift logs."""
    gone = {a["id"] for a in db["assets"] if not keep(a)}
    db["assets"] = [a for a in db["assets"] if a["id"] not in gone]
    for sy in db["systems"]:
        sy["assetIds"] = [i for i in sy["assetIds"] if i not in gone]
    db["maintenance"] = [m for m in db["maintenance"] if m.get("assetId") not in gone]
    db["movements"] = [m for m in db["movements"] if m.get("assetId") not in gone]
    return len(gone)


def wipe(db, body):
    """Delete one or more kinds of data (multi-select). Requires the word "delete" as confirmation."""
    scopes = body.get("scopes") or ([body["scope"]] if body.get("scope") else [])
    scopes = [s(x) for x in scopes]
    if not scopes or any(x not in WIPE_SCOPES for x in scopes):
        raise ApiError("Choose what to delete")
    if s(body.get("confirm")).lower() != "delete":
        raise ApiError('Type "delete" to confirm')
    if "all" in scopes:
        return wipe_one(db, "all")
    # products first, so "locations"/"employees" messages count what is left
    order = ["products", "assets", "components", "shiftlogs", "employees", "locations"]
    return " · ".join(wipe_one(db, x) for x in order if x in scopes)


def wipe_one(db, scope):
    if scope == "employees":
        n = len(db["people"])
        for a in db["assets"]:
            if a.get("employee"):
                a.update(employee="", dept="", assignedDate="")
                derive_status(db, a)
        db["people"] = []
        return "Deleted %d employees; their products stay where they are, unassigned" % n
    if scope == "locations":
        n = len(db["labs"])
        for a in db["assets"]:
            if a.get("location") in db["labs"]:
                a["location"] = STORE
                derive_status(db, a)
        for p in db["people"]:
            p["location"] = ""
        db["labs"], db["systems"] = [], []
        return "Deleted %d locations; their products moved to Inventory" % n
    if scope == "products":
        n = remove_assets(db, lambda a: False)
        db["systems"] = []
        return "Deleted %d products" % n
    if scope == "assets":
        return "Deleted %d assets" % remove_assets(db, lambda a: cat_type(db, a.get("category")) != "Asset")
    if scope == "components":
        return "Deleted %d components" % remove_assets(db, lambda a: cat_type(db, a.get("category")) != "Component")
    if scope == "shiftlogs":
        n = len(db["movements"])
        db["movements"] = []
        return "Deleted %d shift logs" % n
    # all data: keep only the category list (it feeds the Product type dropdown)
    for k in ["people", "labs", "assets", "systems", "transactions", "maintenance", "movements", "requests"]:
        db[k] = []
    return "All data deleted (categories kept)"


# ----------------------------------------------------------------- API routing

def handle_api(method, parts, body, qs):
    """parts = path segments after /api. Returns (message, db_changed)."""
    db = load_db()
    res, p = None, parts
    if method == "GET" and p == ["state"]:
        return state(db)

    if p[0] == "products":
        if method == "POST" and len(p) == 1:
            res = add_product(db, body) if ACTOR["role"] == "admin" else request_product(db, body, "single")
        elif method == "POST" and p == ["products", "bulk"]:
            res = add_products_bulk(db, body) if ACTOR["role"] == "admin" else request_product(db, body, "bulk")
        elif method == "POST" and len(p) == 3 and p[2] == "condition":
            res = set_condition(db, p[1], body)
        elif method == "PUT" and len(p) == 2:
            res = update_product(db, p[1], body)
        elif method == "DELETE" and len(p) == 2:
            res = delete_product(db, p[1])
    elif p[0] == "requests" and len(p) == 3 and method == "POST":
        if p[2] in ("approve", "reject"):
            if ACTOR["role"] != "admin":
                raise ApiError("Only an admin can approve or reject requests", 403)
            res = decide_request(db, p[1], p[2] == "approve", body)
        elif p[2] == "cancel":
            req = next((x for x in db["requests"] if x["id"] == p[1]), None)
            if not req or req["status"] != "Pending":
                raise ApiError("Only a pending request can be cancelled")
            if req["requestedBy"] != actor() and ACTOR["role"] != "admin":
                raise ApiError("You can only cancel your own requests", 403)
            req.update(status="Cancelled", decidedBy=actor(), decidedOn=today())
            res = "Request %s cancelled" % p[1]
    elif p == ["assign"] and method == "POST":
        res = assign(db, body)
    elif p == ["move"] and method == "POST":
        res = move_many(db, body)
    elif p[0] == "transactions":
        if method == "POST" and len(p) == 1:
            db["transactions"].append(tx_from_body(body))
            res = "Transaction saved"
        elif method == "PUT" and len(p) == 2:
            i = tx_index(db, p[1])
            db["transactions"][i] = dict(tx_from_body(body), by=db["transactions"][i].get("by", ""), updatedBy=actor())
            res = "Transaction updated"
        elif method == "DELETE" and len(p) == 2:
            db["transactions"].pop(tx_index(db, p[1]))
            res = "Transaction deleted"
    elif p[0] == "maintenance":
        if method == "POST" and len(p) == 1:
            m = maint_from_body(db, body)
            m["id"] = next_maint_id(db)
            db["maintenance"].append(m)
            sync_repair(db, m["assetId"])
            res = "Maintenance case logged"
        elif method == "POST" and len(p) == 3 and p[2] == "resolve":
            m = find_maint(db, p[1])
            m["status"] = "Resolved"
            m["resolvedBy"] = actor()
            sync_repair(db, m["assetId"])
            res = "Maintenance marked resolved"
        elif method == "PUT" and len(p) == 2:
            m = find_maint(db, p[1])
            old = m["assetId"]
            m.update(maint_from_body(db, body))
            m["updatedBy"] = actor()
            if m["status"] == "Resolved" and not m.get("resolvedBy"):
                m["resolvedBy"] = actor()
            sync_repair(db, old)
            sync_repair(db, m["assetId"])
            res = "Maintenance updated"
        elif method == "DELETE" and len(p) == 2:
            m = find_maint(db, p[1])
            db["maintenance"] = [x for x in db["maintenance"] if x is not m]
            sync_repair(db, m["assetId"])
            res = "Maintenance record deleted"
    elif p[0] == "employees":
        if method == "POST" and len(p) == 1:
            np = person_from_body(db, dict(body, location=""))  # a new employee starts with no location
            if not np["id"]:
                raise ApiError("Employee ID is required")
            if find_person(db, pid=np["id"]):
                raise ApiError("Employee ID already exists")
            db["people"].append(np)
            res = "Employee added"
        elif method == "PUT" and len(p) == 2:
            cur = find_person(db, pid=p[1])
            if not cur:
                raise ApiError("Employee not found", 404)
            np = person_from_body(db, dict(body, id=cur["id"]))
            for a in db["assets"]:
                if a.get("employee") == cur["name"]:
                    a["employee"], a["dept"] = np["name"], np["dept"]
            cur.update(np)
            res = "Employee updated"
        elif method == "DELETE" and len(p) == 2:
            cur = find_person(db, pid=p[1])
            if not cur:
                raise ApiError("Employee not found", 404)
            if any(a.get("employee") == cur["name"] for a in db["assets"]):
                raise ApiError("Reassign or return this employee’s assets first")
            db["people"] = [x for x in db["people"] if x is not cur]
            res = "Employee removed"
    elif p[0] == "locations":
        if method == "POST" and len(p) == 1:
            name = s(body.get("name"))
            if not name:
                raise ApiError("Location name required")
            if name.lower() == STORE.lower() or any(x.lower() == name.lower() for x in db["labs"]):
                raise ApiError("Location exists")
            db["labs"].append(name)
            res = "Location added"
        elif method == "PUT" and len(p) == 2:
            old, name = p[1], s(body.get("name"))
            if old not in db["labs"]:
                raise ApiError("Location not found", 404)
            if not name:
                raise ApiError("Location name required")
            if name.lower() == STORE.lower() or any(x.lower() == name.lower() and x != old for x in db["labs"]):
                raise ApiError("Location exists")
            db["labs"][db["labs"].index(old)] = name
            rename_location(db, old, name)
            res = "Location updated"
        elif method == "DELETE" and len(p) == 2:
            old = p[1]
            if old not in db["labs"]:
                raise ApiError("Location not found", 404)
            if any(x.get("location") == old for x in db["people"]):
                raise ApiError("Move employees out of this location first")
            if any(a.get("location") == old for a in db["assets"]):
                raise ApiError("Move the hardware out of this location before removing it")
            db["labs"].remove(old)
            db["systems"] = [x for x in db["systems"] if x.get("lab") != old]
            res = "Location removed"
    elif p[0] == "categories":
        if method == "POST" and len(p) == 1:
            name, typ = s(body.get("name")), ("Component" if body.get("type") == "Component" else "Asset")
            if not name:
                raise ApiError("Category name required")
            if any(c.lower() == name.lower() for c in db["categories"]):
                raise ApiError("Category already exists")
            db["categories"].append(name)
            db["catTypes"][name] = typ
            res = "Category added"
        elif method == "POST" and len(p) == 3 and p[2] == "toggle":
            c = p[1]
            if c not in db["categories"]:
                raise ApiError("Category not found", 404)
            db["catTypes"][c] = "Component" if cat_type(db, c) == "Asset" else "Asset"
            res = c + " is now a " + db["catTypes"][c].lower()
        elif method == "PUT" and len(p) == 2:
            old, name = p[1], s(body.get("name"))
            if old not in db["categories"]:
                raise ApiError("Category not found", 404)
            if not name:
                raise ApiError("Name required")
            if any(c.lower() == name.lower() and c != old for c in db["categories"]):
                raise ApiError("Already exists")
            typ = cat_type(db, old)
            db["categories"][db["categories"].index(old)] = name
            db["catTypes"].pop(old, None)
            db["catTypes"][name] = typ
            for a in db["assets"]:
                if a.get("category") == old:
                    a["category"] = name
            res = "Category updated"
        elif method == "DELETE" and len(p) == 2:
            c = p[1]
            if any(a.get("category") == c for a in db["assets"]):
                raise ApiError("Cannot remove a category currently used by products")
            db["categories"] = [x for x in db["categories"] if x != c]
            db["catTypes"].pop(c, None)
            res = "Category removed"
    elif p[0] == "systems":
        if method == "POST" and len(p) == 1:
            loc, name, ids = system_from_body(db, body)
            nums = [int(x["id"][4:]) for x in db["systems"] if re.match(r"^SYS-\d+$", x.get("id", ""))]
            db["systems"].append({"id": "SYS-" + str(max([0] + nums) + 1).zfill(3), "lab": loc, "name": name, "assetIds": ids})
            res = "System added"
        elif method in ("PUT", "DELETE") and len(p) == 2:
            cur = next((x for x in db["systems"] if x["id"] == p[1]), None)
            if not cur:
                raise ApiError("System not found", 404)
            if method == "PUT":
                _, cur["name"], cur["assetIds"] = system_from_body(db, body, cur)
                res = "System updated"
            else:
                db["systems"] = [x for x in db["systems"] if x is not cur]
                res = "System deleted"
    elif p == ["restore"] and method == "POST":
        if not isinstance(body.get("assets"), list) or not isinstance(body.get("categories"), list):
            raise ApiError("Invalid backup file")
        db = body
        res = "Backup restored"
    elif p == ["wipe"] and method == "POST":
        res = wipe(db, body)
    elif p == ["reset"] and method == "POST":
        with open(DEMO_FILE, encoding="utf-8") as f:
            db = json.load(f)
        res = "Demo data restored"

    if res is None:
        raise ApiError("Not found", 404)
    if p[0] not in ("restore", "reset"):
        for k in ["movements", "transactions", "maintenance"]:
            for rec in db.get(k, []):
                if "by" not in rec:
                    rec["by"] = actor()
    save_db(db)
    return {"ok": True, "message": res, "state": state(db)}


MIME = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon"}


class Handler(BaseHTTPRequestHandler):
    def secure_flag(self):
        # behind an HTTPS host (Render, Railway, nginx...) mark the login cookie Secure
        return "; Secure" if self.headers.get("X-Forwarded-Proto", "").lower() == "https" else ""

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.command, self.path))

    def send(self, code, data, ctype="application/json; charset=utf-8", extra=None):
        raw = data if isinstance(data, bytes) else (json.dumps(data, ensure_ascii=False) if not isinstance(data, str) else data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def cookie(self, name):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == name:
                return v
        return ""

    def route(self, method):
        url = urlparse(self.path)
        path = url.path
        qs = parse_qs(url.query)
        if path.startswith("/api/"):
            parts = [unquote(x) for x in path[5:].strip("/").split("/") if x]
            try:
                if not parts:
                    raise ApiError("Not found", 404)
                body = {}
                length = int(self.headers.get("Content-Length") or 0)
                if length > MAX_UPLOAD * 2:
                    raise ApiError("Request too large", 413)
                if length:
                    body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                with write_lock(method != "GET"):
                    # ---- login / logout (no session needed)
                    if parts == ["login"] and method == "POST":
                        u = check_login(body.get("username"), body.get("password"))
                        if not u:
                            raise ApiError("Wrong username or password", 401)
                        token = make_token(u)
                        return self.send(200, {"ok": True, "user": public_user(u)}, extra={
                            "Set-Cookie": "ad_session=%s; Path=/; HttpOnly; SameSite=Strict%s" % (token, self.secure_flag())})
                    token = self.cookie("ad_session")
                    if parts == ["logout"] and method == "POST":
                        return self.send(200, {"ok": True}, extra={"Set-Cookie": "ad_session=; Path=/; Max-Age=0; SameSite=Strict"})
                    me = user_for_token(token)
                    if not me:
                        raise ApiError("Please log in", 401)
                    if parts[0] in ADMIN_ONLY and me["role"] != "admin":
                        raise ApiError("Only an admin can do that", 403)
                    if method == "DELETE" and parts[0] == "products" and me["role"] != "admin":
                        raise ApiError("Only an admin can delete products", 403)
                    ACTOR["name"], ACTOR["role"] = me["name"], me["role"]
                    if parts == ["me"]:
                        return self.send(200, {"ok": True, "user": public_user(me)})
                    if parts[0] == "users":
                        return self.send(200, users_api(method, parts, body, me))
                    if parts == ["uploads"] and method == "POST":
                        return self.send(200, save_upload(body))
                    if method == "GET" and parts[0] == "uploads" and len(parts) == 2:
                        raw = upload_file(parts[1])
                        return self.send(200, raw, UPLOAD_TYPES.get(os.path.splitext(parts[1])[1], "application/octet-stream"),
                                         {"Content-Disposition": "inline"})
                    if method == "GET" and parts[0] == "export" and len(parts) == 2:
                        name, text = export_csv(load_db(), parts[1].replace(".csv", ""), qs)
                        return self.send(200, text, "text/csv; charset=utf-8",
                                         {"Content-Disposition": 'attachment; filename="%s"' % name})
                    if method == "GET" and parts == ["backup"]:
                        return self.send(200, json.dumps(load_db(), indent=2, ensure_ascii=False), "application/json; charset=utf-8",
                                         {"Content-Disposition": 'attachment; filename="assetdesk-backup.json"'})
                    out = handle_api(method, parts, body, qs)
                    st = out.get("state") if "state" in out else out
                    st["me"] = public_user(me)
                    return self.send(200, out)
            except ApiError as e:
                return self.send(e.code, {"ok": False, "error": e.message})
            except (ValueError, KeyError, TypeError) as e:
                return self.send(400, {"ok": False, "error": "Bad request: %s" % e})
            except OSError as e:
                traceback.print_exc()
                if USE_KV:
                    msg = "Database problem: %s" % e
                elif ON_VERCEL:
                    msg = ("Vercel cannot save files. In your Vercel project open Storage, connect an Upstash Redis "
                           "database to this project, then redeploy (%s)." % (e.strerror or e))
                else:
                    msg = ("The server could not save to its data folder (%s). The host must allow writing to "
                           "DATA_DIR (%s) on a persistent disk." % (e.strerror or e, DATA_DIR))
                return self.send(500, {"ok": False, "error": msg})
            except Exception as e:  # never drop the connection without telling the user why
                traceback.print_exc()
                return self.send(500, {"ok": False, "error": "Server error: %s: %s" % (type(e).__name__, e)})
        if method != "GET":
            return self.send(405, {"error": "Method not allowed"})
        rel = "index.html" if path in ("/", "") else unquote(path.lstrip("/"))
        full = os.path.realpath(os.path.join(STATIC_DIR, rel))
        if not full.startswith(os.path.realpath(STATIC_DIR) + os.sep) or not os.path.isfile(full):
            return self.send(404, "Not found", "text/plain; charset=utf-8")
        with open(full, "rb") as f:
            self.send(200, f.read(), MIME.get(os.path.splitext(full)[1], "application/octet-stream"))

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")


def app(environ, start_response):
    """WSGI entry point (Vercel imports this). Runs the same Handler code without a socket."""
    h = Handler.__new__(Handler)
    method = environ.get("REQUEST_METHOD", "GET").upper()
    h.command = method
    h.path = (environ.get("PATH_INFO") or "/") + ("?" + environ["QUERY_STRING"] if environ.get("QUERY_STRING") else "")
    hdr = Message()
    for k, v in environ.items():
        if k.startswith("HTTP_"):
            hdr[k[5:].replace("_", "-").title()] = v
    for k in ("CONTENT_TYPE", "CONTENT_LENGTH"):
        if environ.get(k):
            hdr[k.replace("_", "-").title()] = environ[k]
    h.headers = hdr
    h.rfile = environ["wsgi.input"]
    out = {}

    def send(code, data, ctype="application/json; charset=utf-8", extra=None):
        raw = data if isinstance(data, bytes) else (json.dumps(data, ensure_ascii=False) if not isinstance(data, str) else data).encode("utf-8")
        headers = [("Content-Type", ctype), ("Content-Length", str(len(raw))), ("Cache-Control", "no-store")]
        headers += list((extra or {}).items())
        out.update(code=code, headers=headers, raw=raw)

    h.send = send
    if method in ("GET", "POST", "PUT", "DELETE"):
        h.route(method)
    else:
        send(405, {"error": "Method not allowed"})
    code = out.get("code", 500)
    start_response("%d %s" % (code, HTTPStatus(code).phrase), out.get("headers", []))
    return [out.get("raw", b"")]


def main():
    env_port = os.environ.get("PORT", "")
    port = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else int(env_port) if env_port.isdigit() else 8000
    host = os.environ.get("HOST") or ("0.0.0.0" if env_port else "127.0.0.1")
    with write_lock(True):
        save_db(load_db())  # create / upgrade data/data.json
        load_users()        # create data/users.json with the default admin / staff accounts
    server = ThreadingHTTPServer((host, port), Handler)
    url = "http://localhost:%d" % port
    print("AssetDesk is running at " + url + "  (press Ctrl+C to stop)")
    if "--no-browser" not in sys.argv and not env_port:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
