/* AssetDesk — React frontend.
   This file only draws the screens and sends what you type to the Python backend (server.py).
   Every rule (IDs, statuses, assignments, repairs, validation, reports, CSV) runs in Python. */
const { useState, useEffect, useMemo, useRef } = React;

/* ---------------------------------------------------------------- API */
async function api(method, path, body) {
  const res = await fetch('/api/' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok || data.ok === false) { const e = new Error(data.error || 'Server error (' + res.status + ')'); e.status = res.status; throw e; }
  return data;
}
const enc = encodeURIComponent;

/* ---------------------------------------------------------------- small helpers (display only) */
const STATUSES = ['Available', 'Live', 'Assigned', 'Repair', 'Dead'];
const ICONS = { Laptop: '💻', 'Desktop Computer': '🖥️', Server: '🗄️', Monitor: '🖥️', Printer: '🖨️', Scanner: '📠', Projector: '📽️', 'Network Switch': '🌐', Router: '📡', 'UPS (Power Backup)': '🔋', 'Smart TV': '📺', 'Biometric Device': '☝️', Keyboard: '⌨️', Mouse: '🖱️', RAM: '💾', SSD: '💽', HDD: '💽', CPU: '🔲', Webcam: '📷', Microphone: '🎙️', Headset: '🎧', Speakers: '🔊', 'Laptop Battery': '🔋', 'CMOS Battery': '🔋', 'Adapter / Charger': '🔌', 'USB Hub': '🔌', 'Docking Station': '🔌', 'Memory Card': '💾', 'Cooling Fan': '🌀', 'Processor Cooler': '🌀' };
const iconFor = c => ICONS[c] || '🔧';
const money = v => '₹' + Number(v || 0).toLocaleString('en-IN');
const muted = { display: 'block', color: '#98a3b3', marginTop: 3 };
function daysTo(d) { if (!d) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(d + 'T00:00:00') - t) / 86400000); }
function addYear(d) { const x = new Date(d + 'T00:00:00'); x.setFullYear(x.getFullYear() + 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }

function Switch({ on, onChange, disabled, labels = ['Working', 'Not working'] }) {
  return <button type="button" className={'switch' + (on ? ' on' : '')} disabled={disabled} onClick={() => onChange(!on)} title={on ? 'Click to mark ' + labels[1].toLowerCase() : 'Click to mark ' + labels[0].toLowerCase()}>
    <span className="knob" /><span className="switch-txt">{on ? labels[0] : labels[1]}</span></button>;
}
const By = ({ name }) => name ? <span className="by">by {name}</span> : null;
function FileLink({ f }) { return f ? <a className="file-link" href={'/api/uploads/' + f.id} target="_blank" rel="noopener" title={'Open ' + f.name}>📎 {f.name}</a> : null; }
function StatusTag({ s }) { const cls = { Available: 'available', Live: 'live', Assigned: 'assigned', Repair: 'repair', Dead: 'retired' }[s] || 'retired'; return <span className={'tag ' + cls}>{s}</span>; }
function CondTag({ c }) { return c === 'Not Working' ? <span className="tag low">Not working</span> : <span className="tag available">Working</span>; }
function Warranty({ d }) {
  if (!d) return '—';
  const n = daysTo(d);
  return <>{d}{n < 0 ? <><br /><span className="tag low">Expired</span></> : n <= 60 ? <><br /><span className="tag repair">{n === 0 ? 'Expires today' : 'Expires in ' + n + 'd'}</span></> : null}</>;
}
function AssetName({ a, sep = ' ' }) {
  return <div className="asset-name"><div className="asset-icon">{iconFor(a.category)}</div><div><strong>{a.name}</strong><small>{[a.brand, a.model].filter(Boolean).join(sep) || '—'}</small></div></div>;
}
function Empty({ cols, text }) { return <tr><td colSpan={cols} className="empty">{text}</td></tr>; }
function PageHead({ eyebrow, title, text, children }) {
  return <div className="page-head"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{text}</p></div>{children && <div className="actions">{children}</div>}</div>;
}
function Stat({ color, title, icon, value, foot }) {
  return <div className={'stat ' + color}><div className="stat-top">{title} {icon && <span className="stat-icon">{icon}</span>}</div><div className="stat-num">{value}</div><div className="stat-foot">{foot}</div></div>;
}
function CatOptions({ db }) {
  const ct = c => db.catTypes[c] || 'Asset';
  return ['Asset', 'Component'].map(t => <optgroup key={t} label={t === 'Asset' ? 'Assets (complete devices)' : 'Components (parts & accessories)'}>{db.categories.filter(c => ct(c) === t).map(c => <option key={c}>{c}</option>)}</optgroup>);
}

/* A dropdown whose options are checkboxes (multi-select). */
function MultiSelect({ options, value, onToggle, placeholder }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  const label = value.length ? options.filter(([k]) => value.includes(k)).map(([, t]) => t).join(', ') : placeholder;
  return <div className="msel" ref={ref}>
    <button type="button" className={'field msel-btn' + (value.length ? '' : ' ph')} onClick={() => setOpen(o => !o)}><span>{label}</span><span>▾</span></button>
    {open && <div className="msel-menu">{options.map(([k, t]) => <label key={k} className="msel-opt"><input type="checkbox" checked={value.includes(k)} onChange={() => onToggle(k)} /><span>{t}</span></label>)}</div>}
  </div>;
}

/* ---------------------------------------------------------------- modal shell + form bits */
function Modal({ title, onClose, onSave, saveText = 'Save', children }) {
  return <div className="modal-backdrop show" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="modal">
      <div className="modal-head"><h3>{title}</h3><button className="close" onClick={onClose}>×</button></div>
      <div className="modal-content">{children}</div>
      <div className="modal-foot"><button className="btn" onClick={onClose}>Cancel</button>{onSave && <button className="btn primary" onClick={onSave}>{saveText}</button>}</div>
    </div>
  </div>;
}
function Field({ label, full, children, id }) { return <div className={'form-group' + (full ? ' full' : '')}><label id={id}>{label}</label>{children}</div>; }
function useForm(init) {
  const [f, setF] = useState(init);
  const bind = k => ({ value: f[k] ?? '', onChange: e => setF(o => ({ ...o, [k]: e.target.value })) });
  return [f, setF, bind];
}

/* ---------------------------------------------------------------- modals */
function ProductModal({ ctx, id }) {
  const { db, nextIds, store } = ctx.state;
  const x = db.assets.find(a => a.id === id) || {};
  const editing = !!id;
  const ct = c => db.catTypes[c] || 'Asset';
  const [mode, setMode] = useState('single');
  const [pcat, setPcat] = useState(x.category && ct(x.category) === 'Component' ? 'COMPONENT' : 'ASSET');
  const typesFor = pc => { const want = pc === 'COMPONENT' ? 'Component' : 'Asset'; const l = db.categories.filter(c => ct(c) === want); if (x.category && !l.includes(x.category) && ct(x.category) === want) l.push(x.category); return l; };
  const [f, setF, bind] = useForm({
    id: x.id || nextIds[pcat], category: x.category || typesFor(pcat)[0] || '', name: x.name, brand: x.brand, model: x.model, serial: x.serial,
    purchaseDate: x.purchaseDate, purchaseCost: x.purchaseCost || '', vendor: x.vendor, invoice: x.invoice, warranty: x.warranty, notes: x.notes,
    location: x.location || store, status: x.status || 'Available', condition: x.condition || 'Working', employee: x.employee || '',
    quantity: 10, serials: '', invoiceFile: x.invoiceFile || null,
  });
  const [uploading, setUploading] = useState(false);
  const changeCat = pc => { setPcat(pc); setF(o => ({ ...o, category: typesFor(pc)[0] || '', id: editing ? o.id : nextIds[pc] })); };
  const plusYear = () => { const base = f.warranty || f.purchaseDate; if (!base) return ctx.toast('Enter the purchase date first'); setF(o => ({ ...o, warranty: addYear(base) })); };
  const upload = e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const maxB = ctx.state.maxUpload || 10 * 1024 * 1024;
    if (file.size > maxB) return ctx.toast('File is larger than ' + Math.round(maxB / 1048576) + ' MB');
    const rd = new FileReader();
    rd.onload = async () => { setUploading(true); try { const r = await api('POST', 'uploads', { name: file.name, data: rd.result }); setF(o => ({ ...o, invoiceFile: r.file })); ctx.toast('Invoice file attached'); } catch (err) { ctx.toast(err.message); } setUploading(false); };
    rd.readAsDataURL(file);
  };
  const bulk = !editing && mode === 'bulk';
  const qty = Math.max(0, parseInt(f.quantity, 10) || 0);
  const firstNum = parseInt(String(nextIds[pcat]).split('-')[1], 10), pre = pcat === 'COMPONENT' ? 'CMP-' : 'AST-';
  const save = () => {
    if (bulk) return ctx.run('POST', 'products/bulk', { ...f, pcat, serials: (f.serials || '').split('\n').map(v => v.trim()).filter(Boolean) });
    return ctx.run(editing ? 'PUT' : 'POST', editing ? 'products/' + enc(id) : 'products', { ...f, pcat });
  };
  const types = typesFor(pcat);
  const asks = !editing && !ctx.isAdmin;
  return <Modal title={editing ? 'Edit product' : asks ? 'Request new product' : 'Add product'} onClose={ctx.close} onSave={save} saveText={asks ? 'Send request' : bulk ? 'Add ' + qty + ' products' : 'Save'}>
    {asks && <div className="notice">Staff product additions go to an admin for approval. The product is added (with its ID) once an admin approves the request.</div>}
    {!editing && <div className="seg">{[['single', 'Single product'], ['bulk', 'Bulk (many of the same)']].map(([k, t]) => <button key={k} type="button" className={'seg-btn' + (mode === k ? ' active' : '')} onClick={() => setMode(k)}>{t}</button>)}</div>}
    <div className="form-grid">
      <Field label="Product category *"><div className="pcat-toggle">{['ASSET', 'COMPONENT'].map(c =>
        <label className="pcat-opt" key={c}><input type="radio" name="f-pcat" value={c} checked={pcat === c} onChange={() => changeCat(c)} /><span>{c === 'ASSET' ? 'Asset' : 'Component'}</span></label>)}</div></Field>
      {bulk ? <Field label="IDs (given automatically)"><input readOnly value={qty >= 2 ? pre + (firstNum) + ' to ' + pre + (firstNum + qty - 1) : '—'} /></Field>
        : <Field label={(pcat === 'COMPONENT' ? 'Component' : 'Asset') + ' ID *'}><input {...bind('id')} readOnly={editing} /></Field>}
      <Field label="Product type *"><select {...bind('category')}>{types.length ? types.map(c => <option key={c}>{c}</option>) : <option value="">No types — add one in Settings</option>}</select></Field>
      <Field label="Product name *"><input {...bind('name')} placeholder={bulk ? 'e.g. Kingston 8GB DDR4 RAM' : 'e.g. Dell 24-inch Monitor'} /></Field>
      {bulk && <Field label="Quantity * (2–500)"><input type="number" min="2" max="500" {...bind('quantity')} /></Field>}
      <Field label="Brand"><input {...bind('brand')} placeholder="e.g. Dell" /></Field>
      <Field label="Model"><input {...bind('model')} /></Field>
      {bulk ? <Field label={'Serial numbers (optional, one per line, up to ' + qty + ')'} full><textarea {...bind('serials')} placeholder={'SN-0001\nSN-0002\n…'} /></Field>
        : <Field label="Serial number"><input {...bind('serial')} /></Field>}
      {!editing && <Field label="Condition"><Switch on={f.condition !== 'Not Working'} onChange={on => setF(o => ({ ...o, condition: on ? 'Working' : 'Not Working' }))} /></Field>}
      {editing && <>
        <Field label="Location *"><select {...bind('location')}>{[store, ...db.labs].map(l => <option key={l}>{l}</option>)}</select></Field>
        <Field label={<>Status <small style={{ fontWeight: 400, color: 'var(--muted)' }}>(Live = at a location, Assigned = with an employee; set automatically)</small></>}><select {...bind('status')}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Condition *"><Switch on={f.condition !== 'Not Working'} onChange={on => setF(o => ({ ...o, condition: on ? 'Working' : 'Not Working' }))} /></Field>
      </>}
      <Field label="Purchase date"><input type="date" {...bind('purchaseDate')} /></Field>
      <Field label={bulk ? 'Purchase cost per unit (₹)' : 'Purchase cost (₹)'}><input type="number" min="0" {...bind('purchaseCost')} /></Field>
      <Field label="Vendor / Supplier"><input {...bind('vendor')} /></Field>
      <Field label="Invoice number"><input {...bind('invoice')} /></Field>
      <Field label={<>Invoice file <small style={{ fontWeight: 400, color: 'var(--muted)' }}>(PDF or image, max {Math.round((ctx.state.maxUpload || 10485760) / 1048576)} MB)</small></>}>
        <div className="upload-row">{f.invoiceFile ? <><FileLink f={f.invoiceFile} /><button type="button" className="icon-btn" title="Remove file" onClick={() => setF(o => ({ ...o, invoiceFile: null }))}>×</button></>
          : <label className="btn upload-btn">{uploading ? 'Uploading…' : '⤒ Upload invoice'}<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif" hidden disabled={uploading} onChange={upload} /></label>}</div></Field>
      <Field label={<>Warranty expiry <small style={{ fontWeight: 400, color: 'var(--muted)' }}>(＋ adds 1 year from purchase date)</small></>}>
        <div style={{ display: 'flex', gap: 8 }}><input type="date" {...bind('warranty')} style={{ flex: 1 }} /><button type="button" className="btn" title="Add 1 year" onClick={plusYear}>＋ 1 yr</button></div></Field>
      {editing && <Field label="Assigned employee (if applicable)"><select {...bind('employee')}><option value="">Not assigned</option>{db.people.map(p => <option key={p.id}>{p.name}</option>)}</select></Field>}
      <Field label="Notes" full><textarea {...bind('notes')} /></Field>
      {editing && (x.addedBy || x.updatedBy) && <div className="form-group full"><small style={{ color: 'var(--muted)' }}>{x.addedBy ? 'Added by ' + x.addedBy + (x.addedOn ? ' on ' + x.addedOn : '') : ''}{x.updatedBy ? ' · last edited by ' + x.updatedBy : ''}</small></div>}
    </div>
  </Modal>;
}

function AssignModal({ ctx, id, person }) {
  const { db, store, today } = ctx.state;
  const list = db.assets.filter(x => x.status !== 'Dead');
  const label = x => x.id + ' — ' + x.name + ' (' + x.status + ')';
  const pre = list.find(x => x.id === id);
  const [f, setF, bind] = useForm({ asset: pre ? label(pre) : '', action: 'Assign to employee', date: today, person: person || '', location: '', notes: '' });
  const find = v => { v = (v || '').trim().toLowerCase(); return list.find(x => label(x).toLowerCase() === v || x.id.toLowerCase() === v); };
  const a = find(f.asset), asg = f.action === 'Assign to employee', p = db.people.find(x => x.name === f.person);
  const save = () => {
    if (!a) return ctx.toast('Select a device from the list');
    ctx.run('POST', 'assign', { assetId: a.id, action: f.action, person: f.person, location: f.location, date: f.date, notes: f.notes });
  };
  return <Modal title="Assign or shift device" onClose={ctx.close} onSave={save}>
    <div className="form-grid">
      <Field label="Device *" full><input {...bind('asset')} list="as-asset-list" autoComplete="off" placeholder="Type to search or pick a device from the list" />
        <datalist id="as-asset-list">{list.map(x => <option key={x.id} value={label(x)} />)}</datalist></Field>
      <Field label="Action"><select value={f.action} onChange={e => { const v = e.target.value; setF(o => ({ ...o, action: v, location: v === 'Return to store' ? store : '' })); }}>
        <option>Assign to employee</option><option>Transfer location</option><option>Return to store</option></select></Field>
      <Field label="Effective date"><input type="date" {...bind('date')} /></Field>
      {asg && <Field label="Employee *" full><select {...bind('person')}><option value="">Select employee</option>{db.people.map(x => <option key={x.id}>{x.name}</option>)}</select></Field>}
      {a && <Field label="Previous location"><input readOnly value={a.location + (a.employee ? ' · with ' + a.employee : '')} /></Field>}
      {a && <Field label="New location">{asg ? <input readOnly value={p ? (p.location || store) : 'Select an employee'} />
        : <select {...bind('location')}><option value="">Select location</option>{[store, ...db.labs].map(l => <option key={l}>{l}</option>)}</select>}</Field>}
      <Field label="Reason / notes" full><textarea {...bind('notes')} placeholder="Optional notes" /></Field>
    </div>
  </Modal>;
}

const TX_TYPES = ['Purchase / Stock In', 'Return to Store', 'Stock Adjustment', 'Stock Out'];
function TransactionModal({ ctx, index }) {
  const t = index !== undefined ? ctx.state.db.transactions[index] : {};
  const [f, , bind] = useForm({ type: t.type || TX_TYPES[0], date: t.date || ctx.state.today, item: t.item, quantity: t.quantity || 1, reference: t.reference, vendor: t.vendor, notes: t.notes });
  const types = TX_TYPES.includes(f.type) ? TX_TYPES : [f.type, ...TX_TYPES];
  const save = () => ctx.run(index !== undefined ? 'PUT' : 'POST', index !== undefined ? 'transactions/' + index : 'transactions', f);
  return <Modal title={index !== undefined ? 'Edit stock transaction' : 'New stock transaction'} onClose={ctx.close} onSave={save}>
    <div className="form-grid">
      <Field label="Transaction type *"><select {...bind('type')}>{types.map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Date *"><input type="date" {...bind('date')} /></Field>
      <Field label="Item / asset name *"><input {...bind('item')} placeholder="e.g. Wireless mouse" /></Field>
      <Field label="Quantity *"><input type="number" min="1" {...bind('quantity')} /></Field>
      <Field label="Invoice / reference"><input {...bind('reference')} /></Field>
      <Field label="Vendor / source"><input {...bind('vendor')} /></Field>
      <Field label="Notes" full><textarea {...bind('notes')} /></Field>
    </div>
  </Modal>;
}

function MaintenanceModal({ ctx, id }) {
  const { db, today } = ctx.state;
  const m = db.maintenance.find(x => x.id === id) || {};
  const [f, , bind] = useForm({ assetId: m.assetId || (db.assets[0] || {}).id, issue: m.issue, date: m.date || today, vendor: m.vendor, cost: m.cost ?? 0, status: m.status || 'Open', resolution: m.resolution });
  const save = () => ctx.run(id ? 'PUT' : 'POST', id ? 'maintenance/' + enc(id) : 'maintenance', f);
  return <Modal title={id ? 'Edit maintenance case' : 'Log maintenance / repair'} onClose={ctx.close} onSave={save}>
    <div className="form-grid">
      <Field label="Asset *" full><select {...bind('assetId')}>{db.assets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}</select></Field>
      <Field label="Issue description *" full><textarea {...bind('issue')} placeholder="Describe the fault or service required" /></Field>
      <Field label="Reported date"><input type="date" {...bind('date')} /></Field>
      <Field label="Vendor / technician"><input {...bind('vendor')} /></Field>
      <Field label="Estimated / actual cost (₹)"><input type="number" min="0" {...bind('cost')} /></Field>
      <Field label="Status"><select {...bind('status')}><option>Open</option><option>In Progress</option><option>Resolved</option></select></Field>
      {id && <Field label="Resolution notes" full><textarea {...bind('resolution')} placeholder="What was done to fix it" /></Field>}
    </div>
  </Modal>;
}

function EmployeeModal({ ctx, id }) {
  const { db } = ctx.state;
  const p = db.people.find(x => x.id === id) || {};
  const [f, , bind] = useForm({ id: p.id, name: p.name, dept: p.dept, location: p.location || '' });
  const save = () => ctx.run(id ? 'PUT' : 'POST', id ? 'employees/' + enc(id) : 'employees', f);
  return <Modal title={id ? 'Edit employee' : 'Add employee'} onClose={ctx.close} onSave={save}>
    <div className="form-grid">
      <Field label="Employee ID *"><input {...bind('id')} readOnly={!!id} placeholder="EMP004" /></Field>
      <Field label="Full name *"><input {...bind('name')} /></Field>
      <Field label="Department"><input {...bind('dept')} placeholder="IT / HR / Accounts" /></Field>
      {id ? <Field label="Location"><select {...bind('location')}><option value="">No location</option>{db.labs.map(l => <option key={l}>{l}</option>)}</select></Field>
        : <Field label="Location"><input readOnly value="None (a new employee has no location; set it later with Edit)" /></Field>}
    </div>
  </Modal>;
}

function NameModal({ ctx, title, label, value, placeholder, onSave }) {
  const [v, setV] = useState(value || '');
  return <Modal title={title} onClose={ctx.close} onSave={() => onSave(v)}>
    <div className="form-grid"><Field label={label} full><input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} autoFocus /></Field></div>
  </Modal>;
}

function SystemModal({ ctx, location, id }) {
  const { db } = ctx.state;
  const s = db.systems.find(x => x.id === id);
  const taken = new Set(db.systems.filter(x => !s || x.id !== s.id).flatMap(x => x.assetIds));
  const avail = db.assets.filter(a => a.location === location && !taken.has(a.id));
  const [name, setName] = useState(s ? s.name : 'Sys ' + (db.systems.filter(x => x.lab === location).length + 1));
  const [ids, setIds] = useState(s ? s.assetIds : []);
  const toggle = i => setIds(o => o.includes(i) ? o.filter(x => x !== i) : [...o, i]);
  const save = () => ctx.run(s ? 'PUT' : 'POST', s ? 'systems/' + enc(s.id) : 'systems', { location, name, assetIds: ids });
  return <Modal title={s ? 'Edit system' : 'Add system'} onClose={ctx.close} onSave={save}>
    <div className="form-grid">
      <Field label="System name *" full><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sys 1" /></Field>
      <Field label={'Components (hardware registered at ' + location + ', not already in another system)'} full>
        <div className="chk-list">{avail.length ? avail.map(a => <label className="chk" key={a.id}><input type="checkbox" checked={ids.includes(a.id)} onChange={() => toggle(a.id)} /><span>{a.name} <small>{a.category} · {a.id}</small></span></label>)
          : <div className="empty">No free hardware at this location. Use “Assign” to move products here first.</div>}</div></Field>
    </div>
  </Modal>;
}

const WIPE = [['employees', 'Employees', 'Removes every employee. Their products stay where they are and become unassigned.'],
  ['locations', 'Locations', 'Removes every location and its systems. Products at those locations move back to Inventory; employees lose their location.'],
  ['products', 'Products (assets + components)', 'Removes every product, with its repairs, shift logs and system links.'],
  ['assets', 'Assets only', 'Removes every asset (complete device), with its repairs, shift logs and system links.'],
  ['components', 'Components only', 'Removes every component (part or accessory), with its repairs, shift logs and system links.'],
  ['shiftlogs', 'Shift logs', 'Removes the whole assignment / transfer / movement history. Products stay where they are.'],
  ['all', 'All data', 'Removes every employee, location, product, system, stock transaction, repair and shift log. Only the category list is kept.']];
function WipeModal({ ctx, scopes }) {
  const [text, setText] = useState('');
  const picked = scopes.includes('all') ? WIPE.filter(x => x[0] === 'all') : WIPE.filter(x => scopes.includes(x[0]));
  const ok = text.trim().toLowerCase() === 'delete';
  return <Modal title={'Delete ' + picked.map(w => w[1].toLowerCase()).join(', ') + '?'} onClose={ctx.close}>
    <div className="notice" style={{ background: '#fff0f0', borderColor: '#f5cccc', color: '#b23b3b' }}>
      {picked.map(w => <div key={w[0]} style={{ marginBottom: 4 }}><b>{w[1]}:</b> {w[2]}</div>)}This cannot be undone. Download a backup first if you may need it.</div>
    <div className="form-grid"><Field label={<>Type <b>delete</b> to confirm</>} full><input value={text} onChange={e => setText(e.target.value)} placeholder="delete" autoFocus /></Field></div>
    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
      <button className="btn danger-solid" disabled={!ok} onClick={() => ctx.run('POST', 'wipe', { scopes, confirm: text })}>Delete {picked.length} selected</button></div>
  </Modal>;
}

/* ---------------------------------------------------------------- shared tables */
function AssignBtn({ a, ctx }) {
  const inInv = a && a.location === ctx.state.store && !a.employee && !['Repair', 'Dead'].includes(a.status);
  const go = () => { ctx.addToBasket([a.id]); try { localStorage.setItem('ad_assign_tab', 'inventory'); } catch (e) { /* ignore */ } ctx.go('assignments'); ctx.toast(a.name + ' is in the basket'); };
  return inInv ? <button className="btn primary" style={{ padding: '5px 12px', fontSize: 12 }} title="Put in the basket and open Assignments" onClick={go}>Assign</button> : null;
}
function DeviceTable({ ctx, list, withSys, withEmp }) {
  const sysOf = id => ctx.state.db.systems.find(s => s.assetIds.includes(id));
  return <div className="table-wrap"><table><thead><tr><th>Device</th><th>Asset ID</th><th>Category</th><th>Serial number</th><th>Status</th><th>Condition</th><th>Warranty</th><th>Location</th>{withSys && <th>System</th>}{withEmp && <th>Assigned to</th>}<th>Actions</th></tr></thead>
    <tbody>{list.length ? list.map(x => <tr key={x.id}><td><AssetName a={x} /></td><td>{x.id}</td><td>{x.category}</td><td>{x.serial || '—'}</td><td><StatusTag s={x.status} /></td><td><CondTag c={x.condition} /></td><td><Warranty d={x.warranty} /></td><td>{x.location}</td>
      {withSys && <td>{sysOf(x.id)?.name || '—'}</td>}{withEmp && <td>{x.employee || '—'}</td>}
      <td><div className="row-actions"><button className="btn" onClick={() => ctx.open(<ProductModal ctx={ctx} id={x.id} />)}>✎ Edit</button><button className="icon-btn" title="Assign / shift" onClick={() => ctx.open(<AssignModal ctx={ctx} id={x.id} />)}>⇄</button></div></td></tr>)
      : <Empty cols={9 + (withSys ? 1 : 0) + (withEmp ? 1 : 0)} text="No devices registered." />}</tbody></table></div>;
}
function History({ ctx, list }) {
  if (!list.length) return <div className="empty">No movement or assignment history yet.</div>;
  return <div className="history-list">{list.map((m, i) => { const a = ctx.state.db.assets.find(x => x.id === m.assetId); return <div className="history-item" key={i}><div className="history-dot" /><div><strong>{m.action} · {m.assetId}{a ? ' — ' + a.name : ''}</strong><p>{m.from || '—'} → {m.to || '—'}{m.notes ? ' · ' + m.notes : ''}</p><p>{m.date} <By name={m.by} /></p></div></div>; })}</div>;
}

/* ---------------------------------------------------------------- pages */
function Dashboard({ ctx }) {
  const { db, stats, logs } = ctx.state;
  const mx = Math.max(1, ...stats.chart.map(c => Math.max(c.received, c.assigned)));
  const byId = id => db.assets.find(x => x.id === id);
  return <>
    {ctx.isAdmin && ctx.pendingRequests > 0 && <div className="notice req-notice" onClick={() => ctx.go('requests')}>✉ {ctx.pendingRequests} product request{ctx.pendingRequests === 1 ? '' : 's'} from staff waiting for your approval. <b>Review →</b></div>}
    <PageHead eyebrow="Overview" title="Inventory Dashboard" text="Track your office hardware, assignments and asset health in one place.">
      {ctx.isAdmin && <a className="btn" href="/api/export/assets.csv">↓ Export CSV</a>}<button className="btn primary" onClick={() => ctx.open(<ProductModal ctx={ctx} />)}>＋ Add Product</button>
    </PageHead>
    <div className="stats" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
      <Stat color="blue" title="Total assets" icon="▣" value={stats.total} foot={stats.assets + ' assets · ' + stats.components + ' components'} />
      <Stat color="green" title="Working" icon="✓" value={stats.working} foot="In working condition" />
      <Stat color="red" title="Not working" icon="⚠" value={stats.notWorking} foot="Faulty, under repair or dead" />
    </div>
    <div className="stats" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
      <Stat color="green" title="Available" icon="✓" value={stats.byStatus.Available} foot="In inventory, ready to use" />
      <Stat color="blue" title="Live" icon="⚗" value={stats.byStatus.Live} foot="In use at locations" />
      <Stat color="orange" title="Assigned" icon="♙" value={stats.byStatus.Assigned} foot="Currently with employees" />
      <Stat color="red" title="Repair" icon="⚒" value={stats.byStatus.Repair} foot="Under maintenance" />
      <Stat color="blue" title="Dead" icon="✕" value={stats.byStatus.Dead} foot="Retired / written off" />
    </div>
    <div className="grid-two">
      <div className="panel"><div className="panel-head"><h3>Asset movement</h3><small>Last 7 months</small></div><div className="panel-body">
        <div className="chart">{stats.chart.map((m, i) => <div className="bar-wrap" key={i}><div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: '100%', width: '100%', justifyContent: 'center' }}>
          <div className="bar" title={m.received + ' received'} style={{ height: Math.max(m.received ? 4 : 1, m.received / mx * 90) + '%' }} />
          <div className="bar alt" title={m.assigned + ' assigned'} style={{ height: Math.max(m.assigned ? 4 : 1, m.assigned / mx * 90) + '%' }} /></div><div className="bar-label">{m.label}</div></div>)}</div>
        <div className="legend"><span><i className="dot" style={{ background: '#3976dc' }} />Stock received</span><span><i className="dot" style={{ background: '#18a7a0' }} />Assigned</span></div></div></div>
      <div className="panel"><div className="panel-head"><h3>Recent activity</h3><small>Latest updates</small></div><div className="panel-body"><div className="activity-list">
        {logs.length ? logs.slice(0, 5).map((e, i) => { const a = byId(e.id); return <div className="activity" key={i}><div className="activity-ico">{e.k === 'Maintenance' ? '⚒' : /Purchase|Added/.test(e.event) ? '＋' : /Return/.test(e.event) ? '↩' : '⇄'}</div>
          <div><strong>{e.event} · {a ? a.name : (e.item || e.id || '')}</strong><p>{e.k === 'Movement' ? e.move + (e.info ? ' · ' + e.info : '') : (e.info || 'Inventory log recorded')}</p><time>{e.date} <By name={e.by} /></time></div></div>; })
          : <div className="empty">No activity recorded yet.</div>}</div></div></div>
    </div>
    <div className="panel"><div className="panel-head"><h3>Recently added products</h3><button className="btn" onClick={() => ctx.go('assets')}>View all →</button></div>
      <div className="table-wrap"><table><thead><tr><th>Product</th><th>ID</th><th>Category</th><th>Location</th><th>Status</th></tr></thead>
        <tbody>{db.assets.length ? [...db.assets].slice(-5).reverse().map(x => <tr key={x.id}><td><AssetName a={x} /></td><td>{x.id}</td><td>{x.category}</td><td>{x.location}</td><td><StatusTag s={x.status} /></td></tr>) : <Empty cols={5} text="No products added." />}</tbody></table></div></div>
  </>;
}

function Requests({ ctx }) {
  const { db } = ctx.state;
  const [show, setShow] = useState('Pending');
  const mine = ctx.isAdmin ? db.requests : db.requests.filter(r => r.requestedBy === ctx.me.name);
  const list = mine.filter(r => !show || r.status === show).slice().reverse();
  const reject = r => ctx.open(<NameModal ctx={ctx} title={'Reject ' + r.id + '?'} label="Reason (optional, shown to the staff member)" value="" onSave={v => ctx.run('POST', 'requests/' + enc(r.id) + '/reject', { note: v })} />);
  const tag = st => <span className={'tag ' + ({ Pending: 'repair', Approved: 'available', Rejected: 'low', Cancelled: 'retired' }[st] || 'retired')}>{st}</span>;
  return <>
    <PageHead eyebrow="Approvals" title="Product Requests" text={ctx.isAdmin ? 'Products added by staff wait here until you approve or reject them.' : 'Products you asked to add. An admin approves or rejects each request.'}>
      <button className="btn primary" onClick={() => ctx.open(<ProductModal ctx={ctx} />)}>{ctx.isAdmin ? '＋ Add Product' : '＋ Request product'}</button>
    </PageHead>
    <div className="panel">
      <div className="tabs">{['Pending', 'Approved', 'Rejected', 'Cancelled', ''].map(k => <button key={k || 'all'} className={'tab ' + (show === k ? 'active' : '')} onClick={() => setShow(k)}>{k || 'All'}<span>{mine.filter(r => !k || r.status === k).length}</span></button>)}</div>
      <div className="table-wrap"><table><thead><tr><th>Request</th><th>Product</th><th>Type</th><th>Requested by</th><th>Status</th><th>Decision</th><th>Actions</th></tr></thead>
        <tbody>{list.length ? list.map(r => { const pl = r.payload || {}; const qty = r.kind === 'bulk' ? Number(pl.quantity) || 0 : 1;
          return <tr key={r.id}><td><b>{r.id}</b><small style={muted}>{r.requestedOn}</small></td>
            <td><div className="asset-name"><div className="asset-icon">{iconFor(pl.category)}</div><div><strong>{pl.name}</strong><small>{[pl.brand, pl.model].filter(Boolean).join(' · ') || '—'}{pl.invoiceFile ? ' · 📎 invoice' : ''}</small></div></div></td>
            <td>{qty > 1 ? qty + ' × ' : ''}{pl.category}<small style={muted}>{pl.pcat === 'COMPONENT' ? 'Component' : 'Asset'}{pl.purchaseCost ? ' · ' + money(pl.purchaseCost) + (qty > 1 ? ' each' : '') : ''}</small></td>
            <td>{r.requestedBy}</td><td>{tag(r.status)}</td>
            <td style={{ whiteSpace: 'normal', maxWidth: 260 }}>{r.decidedBy ? <>{r.status} by <b>{r.decidedBy}</b> · {r.decidedOn}</> : '—'}{r.result && <small style={muted}>Added: {r.result}</small>}{r.note && <small style={muted}>“{r.note}”</small>}</td>
            <td>{r.status === 'Pending' && <div className="row-actions">
              {ctx.isAdmin && <><button className="btn primary" style={{ padding: '5px 11px' }} onClick={() => ctx.run('POST', 'requests/' + enc(r.id) + '/approve')}>✓ Approve</button><button className="btn danger" style={{ padding: '5px 11px' }} onClick={() => reject(r)}>Reject</button></>}
              {r.requestedBy === ctx.me.name && <button className="btn" style={{ padding: '5px 11px' }} onClick={() => ctx.run('POST', 'requests/' + enc(r.id) + '/cancel')}>Cancel</button>}</div>}</td></tr>; })
          : <Empty cols={7} text={show === 'Pending' ? 'No pending requests.' : 'No requests here.'} />}</tbody></table></div></div>
  </>;
}

function Inventory({ ctx }) {
  const { db } = ctx.state;
  const [q, setQ] = useState(''), [ty, setTy] = useState(''), [cat, setCat] = useState(''), [cd, setCd] = useState(''), [st, setSt] = useState('');
  const ct = c => db.catTypes[c] || 'Asset';
  const list = [...db.assets].reverse().filter(x => (!q || [x.name, x.id, x.serial, x.brand, x.model, x.employee].join(' ').toLowerCase().includes(q.toLowerCase())) && (!cat || x.category === cat) && (!st || x.status === st) && (!ty || ct(x.category) === ty) && (!cd || x.condition === cd));
  const free = list.filter(x => x.status === 'Available'), used = list.filter(x => x.status !== 'Available');
  const ordered = [...(free.length ? [{ hdr: 'Not assigned · waiting in Inventory', n: free.length, cls: 'free' }] : []), ...free,
    ...(used.length ? [{ hdr: 'Assigned / in use, repair or dead', n: used.length, cls: 'used' }] : []), ...used];
  const del = x => { if (confirm('Delete this product? This cannot be undone.')) ctx.run('DELETE', 'products/' + enc(x.id)); };
  return <>
    <PageHead eyebrow="Hardware register" title="Inventory Register" text="All products: not assigned (waiting in Inventory) on top, assigned / in use below. Newest first in each group.">
      {ctx.isAdmin && <a className="btn" href="/api/export/assets.csv">↓ Export</a>}<button className="btn primary" onClick={() => ctx.open(<ProductModal ctx={ctx} />)}>＋ Add Product</button>
    </PageHead>
    <div className="panel"><div className="toolbar"><div className="filters">
      <div className="search"><input placeholder="Search name, ID, serial..." value={q} onChange={e => setQ(e.target.value)} /></div>
      <select value={ty} onChange={e => setTy(e.target.value)}><option value="">Assets & components</option><option value="Asset">Assets only</option><option value="Component">Components only</option></select>
      <select value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option><CatOptions db={db} /></select>
      <select value={cd} onChange={e => setCd(e.target.value)}><option value="">Any condition</option><option>Working</option><option>Not Working</option></select>
      <select value={st} onChange={e => setSt(e.target.value)}><option value="">All statuses</option>{STATUSES.map(s => <option key={s} value={s}>{s === 'Available' ? 'Available (not in use)' : s}</option>)}</select>
    </div><small style={{ color: 'var(--muted)' }}>{list.length} item{list.length === 1 ? '' : 's'}</small></div>
      <div className="table-wrap"><table><thead><tr><th>Item details</th><th>ID</th><th>Serial number</th><th>Category</th><th>Location</th><th>Assigned to</th><th>Status</th><th>Condition</th><th>Actions</th></tr></thead>
        <tbody>{list.length ? ordered.map(x => x.hdr ? <tr key={x.hdr} className={'grp-row ' + x.cls}><td colSpan={9}>{x.hdr} <span>{x.n}</span></td></tr> : <tr key={x.id}><td><AssetName a={x} sep=" · " />{x.invoiceFile && <FileLink f={x.invoiceFile} />}</td><td>{x.id}{x.addedBy && <small style={muted}>added by {x.addedBy}</small>}</td><td>{x.serial || '—'}</td><td>{x.category}<small style={muted}>{ct(x.category)}</small></td><td>{x.location}</td><td>{x.employee || '—'}</td><td><StatusTag s={x.status} /></td>
          <td>{['Repair', 'Dead'].includes(x.status) ? <CondTag c={x.condition} /> : <Switch on={x.condition !== 'Not Working'} onChange={on => ctx.run('POST', 'products/' + enc(x.id) + '/condition', { condition: on ? 'Working' : 'Not Working' })} />}</td>
          <td><div className="row-actions"><AssignBtn a={x} ctx={ctx} /><button className="icon-btn" title="Edit" onClick={() => ctx.open(<ProductModal ctx={ctx} id={x.id} />)}>✎</button><button className="icon-btn" title="Assign / shift" onClick={() => ctx.open(<AssignModal ctx={ctx} id={x.id} />)}>⇄</button>{ctx.isAdmin && <button className="icon-btn" title="Delete" onClick={() => del(x)}>×</button>}</div></td></tr>)
          : <Empty cols={9} text="No matching items found." />}</tbody></table></div></div>
  </>;
}

function Maintenance({ ctx }) {
  const { db, stats } = ctx.state;
  const del = m => { if (confirm('Delete maintenance record?')) ctx.run('DELETE', 'maintenance/' + enc(m.id)); };
  return <>
    <PageHead eyebrow="Asset health" title="Maintenance & Warranty" text="Monitor service requests, repairs, warranty dates and equipment downtime.">
      <button className="btn primary" onClick={() => ctx.open(<MaintenanceModal ctx={ctx} />)}>＋ Log Maintenance</button>
    </PageHead>
    <div className="stats" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
      <Stat color="orange" title="Open repair cases" value={stats.maintOpen} foot="Awaiting service or resolution" />
      <Stat color="blue" title="Warranty expiring soon" value={stats.warrantySoon} foot="Within the next 60 days" />
      <Stat color="green" title="Resolved cases" value={stats.maintDone} foot="Completed maintenance records" />
    </div>
    <div className="panel"><div className="panel-head"><h3>Maintenance register</h3><small>Service and repair log</small></div>
      <div className="table-wrap"><table><thead><tr><th>Asset</th><th>Issue</th><th>Reported date</th><th>Vendor / Technician</th><th>Cost</th><th>Status</th><th>Staff</th><th>Actions</th></tr></thead>
        <tbody>{db.maintenance.length ? db.maintenance.slice().reverse().map(m => { const a = db.assets.find(x => x.id === m.assetId); return <tr key={m.id}>
          <td>{a?.name || m.assetId}<small style={muted}>{m.assetId}</small></td><td>{m.issue}</td><td>{m.date}</td><td>{m.vendor || '—'}</td><td>{money(m.cost)}</td>
          <td><span className={'tag ' + (m.status === 'Resolved' ? 'available' : 'repair')}>{m.status}</span></td>
          <td className="staff-cell">{m.by ? <div>Logged: <b>{m.by}</b></div> : '—'}{m.updatedBy && <div>Edited: <b>{m.updatedBy}</b></div>}{m.resolvedBy && <div>Resolved: <b>{m.resolvedBy}</b></div>}</td>
          <td><button className="btn" onClick={() => m.status !== 'Resolved' && ctx.run('POST', 'maintenance/' + enc(m.id) + '/resolve')}>{m.status === 'Resolved' ? 'Resolved' : 'Mark resolved'}</button>{' '}
            <button className="icon-btn" onClick={() => ctx.open(<MaintenanceModal ctx={ctx} id={m.id} />)}>✎</button>{' '}<button className="icon-btn" onClick={() => del(m)}>×</button></td></tr>; })
          : <Empty cols={8} text="No maintenance cases logged." />}</tbody></table></div></div>
  </>;
}

function Transactions({ ctx }) {
  const { db, logs } = ctx.state;
  const [tab, setTab] = useState('all'), [q, setQ] = useState(''), [kind, setKind] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const byId = id => db.assets.find(x => x.id === id);
  const status = tab === 'all' ? '' : tab;
  const list = logs.filter(e => { const a = byId(e.id); return (!status || (a && a.status === status)) && (!kind || e.k === kind) && (!from || e.date >= from) && (!to || e.date <= to)
    && (!q || [e.event, a?.name, a?.serial, a?.employee, e.id, e.item, e.move, e.info].join(' ').toLowerCase().includes(q.toLowerCase())); });
  const exportUrl = '/api/export/stock.csv?' + new URLSearchParams({ q, kind, from, to, status }).toString();
  const del = i => { if (confirm('Delete this transaction?')) ctx.run('DELETE', 'transactions/' + i); };
  return <>
    <PageHead eyebrow="Stock control" title="Stock Transactions" text="A running report of every device log: movements, stock transactions and repairs." />
    <div className="panel">
      <div className="tabs">{[['all', 'All logs', logs.length], ...STATUSES.map(x => [x, x, db.assets.filter(a => a.status === x).length])].map(([k, n, c]) =>
        <button key={k} className={'tab ' + (tab === k ? 'active' : '')} onClick={() => setTab(k)}>{n}<span>{c}</span></button>)}</div>
      <div className="toolbar"><div className="filters">
        <div className="search"><input placeholder="Search device, ID, serial, location, reference..." value={q} onChange={e => setQ(e.target.value)} /></div>
        <select value={kind} onChange={e => setKind(e.target.value)}><option value="">All log types</option><option value="Movement">Device movements</option><option value="Stock">Stock transactions</option><option value="Maintenance">Maintenance</option></select>
        <input type="date" title="From date" value={from} onChange={e => setFrom(e.target.value)} /><input type="date" title="To date" value={to} onChange={e => setTo(e.target.value)} />
      </div><div className="filters"><small style={{ color: 'var(--muted)' }}>{list.length} log{list.length === 1 ? '' : 's'}</small>{ctx.isAdmin && <a className="btn" href={exportUrl}>↓ Export report</a>}</div></div>
      <div className="table-wrap"><table><thead><tr><th>Date</th><th>Event</th><th>By</th><th>Device / Item</th><th>From → To</th><th>Details</th><th>Current status</th><th>Actions</th></tr></thead>
        <tbody>{list.length ? list.map((e, i) => { const a = byId(e.id); return <tr key={i}><td>{e.date || '—'}</td><td>{e.event}</td><td>{e.by || '—'}</td>
          <td>{a ? <><strong>{a.name}</strong><small style={muted}>{e.id}</small></> : (e.item || e.id || '—')}</td><td>{e.move}</td><td>{e.info || '—'}</td><td>{a ? <StatusTag s={a.status} /> : '—'}</td>
          <td><AssignBtn a={a} ctx={ctx} />{e.tx !== undefined && <><button className="icon-btn" onClick={() => ctx.open(<TransactionModal ctx={ctx} index={e.tx} />)}>✎</button>{' '}<button className="icon-btn" onClick={() => del(e.tx)}>×</button></>}</td></tr>; })
          : <Empty cols={8} text="No logs match these filters." />}</tbody></table></div>
    </div>
  </>;
}

/* ---------- drag & drop helpers for the Assignments basket */
const DND = 'application/x-assetdesk';
function dragIds(e, ids) { e.dataTransfer.setData(DND, JSON.stringify(ids)); e.dataTransfer.setData('text/plain', ids.join(',')); e.dataTransfer.effectAllowed = 'move'; }
function DropZone({ onDrop, className = '', children, hint }) {
  const [over, setOver] = useState(0);
  useEffect(() => { // an inner zone stops the drop event, so clear the highlight on every drop / drag end
    const reset = () => setOver(0);
    window.addEventListener('drop', reset, true); window.addEventListener('dragend', reset, true);
    return () => { window.removeEventListener('drop', reset, true); window.removeEventListener('dragend', reset, true); };
  }, []);
  return <div className={className + (over ? ' drop-over' : '')} data-hint={hint}
    onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
    onDragEnter={e => { e.preventDefault(); setOver(n => n + 1); }} onDragLeave={() => setOver(n => Math.max(0, n - 1))}
    onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(0); let ids = []; try { ids = JSON.parse(e.dataTransfer.getData(DND) || '[]'); } catch (err) { /* ignore */ } if (ids.length) onDrop(ids); }}>{children}</div>;
}
const srcCls = (a, store) => (a.location === store && !a.employee ? ' src-inv' : ' src-out');
function Chip({ a, ctx, extra }) {
  const inB = ctx.basket.includes(a.id);
  return <div className={'chip' + srcCls(a, ctx.state.store) + (inB ? ' in-basket' : '')} draggable onDragStart={e => dragIds(e, [a.id])} title="Drag to the basket, an employee, a location or Inventory">
    <span className="chip-ico">{iconFor(a.category)}</span><span className="chip-txt"><b>{a.name}</b><small>{a.id} · {a.category}{extra ? ' · ' + extra : ''}</small></span>
    {a.status === 'Repair' && <span className="tag repair">Repair</span>}
    <button className="chip-add" title={inB ? 'Already in basket' : 'Add to basket'} disabled={inB} onClick={() => ctx.addToBasket([a.id])}>{inB ? '✓' : '＋'}</button>
  </div>;
}
function Basket({ ctx }) {
  const { db } = ctx.state;
  const [min, setMin] = useState(false);
  const items = ctx.basket.map(id => db.assets.find(a => a.id === id)).filter(Boolean);
  return <DropZone className={'basket' + (min ? ' min' : '')} onDrop={ids => ctx.addToBasket(ids)} hint="Drop to add to basket">
    <div className="basket-head" draggable={items.length > 0} onDragStart={e => dragIds(e, items.map(a => a.id))} title={items.length ? 'Drag the whole basket onto an employee, a location or Inventory' : ''}>
      <span>🧺 Basket <b>{items.length}</b></span>
      <span className="row-actions">{items.length > 0 && <button className="icon-btn" title="Empty basket" onClick={() => ctx.setBasket([])}>⌫</button>}<button className="icon-btn" title={min ? 'Expand' : 'Minimise'} onClick={() => setMin(m => !m)}>{min ? '▴' : '▾'}</button></span>
    </div>
    {!min && <>
      <div className="basket-body">{items.length ? items.map(a => <div className={'basket-item' + srcCls(a, ctx.state.store)} key={a.id} draggable onDragStart={e => dragIds(e, [a.id])}>
        <span className="chip-ico">{iconFor(a.category)}</span><span className="chip-txt"><b>{a.name}</b><small>{a.id} · now: {a.employee ? a.employee : a.location}</small></span>
        <button className="icon-btn" title="Remove from basket" onClick={() => ctx.setBasket(b => b.filter(x => x !== a.id))}>×</button></div>)
        : <div className="basket-empty">Drag products here, or press ＋ on a product.</div>}</div>
      {items.length > 0 && <div className="basket-foot">Drag <b>🧺 Basket</b> (all) or one item onto an employee, a location or Inventory.</div>}
    </>}
  </DropZone>;
}

function LabSystems({ ctx, lab, q, onBack }) {
  const { db } = ctx.state;
  const devs = db.assets.filter(a => a.location === lab && !a.employee);
  const ok = a => !q || [a.name, a.id, a.category, a.serial].join(' ').toLowerCase().includes(q.toLowerCase());
  const sys = db.systems.filter(x => x.lab === lab);
  const inSys = new Set(sys.flatMap(x => x.assetIds));
  const loose = devs.filter(a => !inSys.has(a.id));
  return <DropZone className="drop-area" onDrop={ids => ctx.move(ids, { type: 'location', name: lab })} hint={'Drop to move to ' + lab}>
    <div className="lab-head"><button className="btn" onClick={onBack}>← All labs</button><div><strong>{lab}</strong><small>{sys.length} system{sys.length === 1 ? '' : 's'} · {devs.length} product{devs.length === 1 ? '' : 's'} · drag a part onto another system to shift it · drop on the lab to move products here</small></div>
      {devs.length > 0 && <button className="btn" onClick={() => ctx.addToBasket(devs.filter(ok).map(a => a.id))}>＋ Add all to basket</button>}</div>
    <div className="sys-grid" style={{ padding: '16px 19px' }}>
      {sys.map(sy => { const parts = sy.assetIds.map(id => devs.find(a => a.id === id)).filter(Boolean);
        return <DropZone className="sys-card" key={sy.id} hint={'Drop to put into ' + sy.name} onDrop={ids => ctx.move(ids, { type: 'system', id: sy.id })}>
          <div className="sys-head" draggable={parts.length > 0} onDragStart={e => dragIds(e, parts.map(a => a.id))} title="Drag the whole system to the basket" style={{ cursor: parts.length ? 'grab' : 'default' }}>
            <div><strong>🖥 {sy.name}</strong><small>{sy.id} · {parts.length} part{parts.length === 1 ? '' : 's'}</small></div>
            {parts.length > 0 && <button className="btn" style={{ padding: '5px 9px', fontSize: 11 }} onClick={() => ctx.addToBasket(parts.map(a => a.id))}>＋ Whole system</button>}</div>
          <div className="sys-parts">{parts.filter(ok).length ? parts.filter(ok).map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="drop-hint">No parts · drop products here</div>}</div>
        </DropZone>; })}
      <DropZone className="sys-card" hint="Drop to take out of its system" onDrop={ids => ctx.move(ids, { type: 'location', name: lab })}>
        <div className="sys-head"><div><strong>Not in a system</strong><small>{loose.length} product{loose.length === 1 ? '' : 's'}</small></div></div>
        <div className="sys-parts">{loose.filter(ok).length ? loose.filter(ok).map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="drop-hint">Nothing loose in this lab</div>}</div>
      </DropZone>
    </div>
  </DropZone>;
}

function Assignments({ ctx }) {
  const { db, store } = ctx.state;
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('ad_assign_tab') || 'inventory'; } catch (e) { return 'inventory'; } });
  const [q, setQ] = useState('');
  const [openLab, setOpenLab] = useState(null);
  const pick = t => { setTab(t); setOpenLab(null); try { localStorage.setItem('ad_assign_tab', t); } catch (e) { /* ignore */ } };
  const match = (...xs) => !q || xs.join(' ').toLowerCase().includes(q.toLowerCase());
  const amatch = a => match(a.name, a.id, a.category, a.serial, a.brand, a.model);
  const inv = db.assets.filter(a => a.location === store && !a.employee && a.status !== 'Dead');
  const empDevs = p => db.assets.filter(a => a.employee === p.name);
  const locDevs = l => db.assets.filter(a => a.location === l && !a.employee);
  const tabs = [['labs', '⚗ Labs / Locations', db.labs.length], ['employees', '♙ Employees', db.people.length], ['inventory', '▣ Inventory', inv.length]];
  return <>
    <PageHead eyebrow="Ownership & movement" title="Assignments & Shifts" text="Put products in the basket, open the tab you want, then drag the basket (or one item) onto an employee, a location or Inventory.">
      <button className="btn" onClick={() => ctx.open(<AssignModal ctx={ctx} />)}>⇄ Assign with form</button>
    </PageHead>
    <div className="panel">
      <div className="tabs">{tabs.map(([k, t, c]) => <button key={k} className={'tab ' + (tab === k ? 'active' : '')} onClick={() => pick(k)}>{t}<span>{c}</span></button>)}</div>
      <div className="toolbar"><div className="filters"><div className="search"><input placeholder={tab === 'employees' ? 'Search employee or device…' : tab === 'labs' ? 'Search location or device…' : 'Search product…'} value={q} onChange={e => setQ(e.target.value)} /></div></div>
        <small style={{ color: 'var(--muted)' }}>{tab === 'inventory' ? 'Drop here to return products to Inventory' : 'Drop on a card to move products there'}</small></div>

      {tab === 'inventory' && <DropZone className="drop-area" onDrop={ids => ctx.move(ids, { type: 'inventory' })} hint="Drop to return to Inventory">
        <div className="chip-grid">{inv.filter(amatch).length ? inv.filter(amatch).slice().reverse().map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="empty">No products waiting in Inventory.</div>}</div>
        {inv.length > 0 && <div style={{ padding: '0 19px 16px' }}><button className="btn" onClick={() => ctx.addToBasket(inv.filter(amatch).filter(a => a.status !== 'Repair').map(a => a.id))}>＋ Add all shown to basket</button></div>}
      </DropZone>}

      {tab === 'employees' && <div className="card-grid">{db.people.filter(p => match(p.name, p.dept, p.location, ...empDevs(p).map(a => a.name + ' ' + a.id))).map(p => { const d = empDevs(p);
        return <DropZone key={p.id} className="drop-card" onDrop={ids => ctx.move(ids, { type: 'employee', id: p.id })} hint={'Drop to assign to ' + p.name}>
          <div className="drop-card-head"><span className="avatar sm">{p.name.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()}</span><div><strong className={ctx.isAdmin ? 'link' : ''} onClick={() => ctx.isAdmin && ctx.go('employee', p.id)}>{p.name}</strong><small>{p.dept || 'No department'} · {p.location || 'No location'}</small></div><span className="count">{d.length}</span></div>
          <div className="drop-card-body">{d.length ? d.map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="drop-hint">Drop products here to assign</div>}</div>
        </DropZone>; })}{!db.people.length && <div className="empty">No employees yet. Add them on the Employees page.</div>}</div>}

      {tab === 'labs' && openLab && db.labs.includes(openLab) && <LabSystems ctx={ctx} lab={openLab} q={q} onBack={() => setOpenLab(null)} />}
      {tab === 'labs' && !(openLab && db.labs.includes(openLab)) && <div className="card-grid">{db.labs.filter(l => match(l, ...locDevs(l).map(a => a.name + ' ' + a.id))).map(l => { const d = locDevs(l);
        return <DropZone key={l} className="drop-card" onDrop={ids => ctx.move(ids, { type: 'location', name: l })} hint={'Drop to move to ' + l}>
          <div className="drop-card-head"><span className="loc-ico">⌖</span><div><strong className="link" onClick={() => setOpenLab(l)}>{l}</strong><small>{db.systems.filter(x => x.lab === l).length} systems</small></div><span className="count">{d.length}</span><button className="btn" style={{ padding: '5px 9px', fontSize: 11 }} onClick={() => setOpenLab(l)}>Open ›</button></div>
          <div className="drop-card-body">{d.length ? d.map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="drop-hint">Drop products here to move them in</div>}</div>
        </DropZone>; })}{!db.labs.length && <div className="empty">No locations yet. Add them on the Locations page.</div>}</div>}
    </div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Movement history</h3><small>Transfers and returns</small></div><div className="panel-body">
      <div className="history-list">{db.movements.length ? db.movements.slice().reverse().slice(0, 50).map((m, i) => <div className="history-item" key={i}><div className="history-dot" /><div><strong>{m.action} · {m.assetId}</strong><p>{m.from || '—'} → {m.to || '—'}{m.notes ? ' · ' + m.notes : ''}</p><p>{m.date} <By name={m.by} /></p></div></div>) : <div className="empty">No movement history.</div>}</div></div></div>
    <Basket ctx={ctx} />
  </>;
}

function Employees({ ctx }) {
  const { db } = ctx.state;
  const del = p => { if (confirm('Remove ' + p.name + '?')) ctx.run('DELETE', 'employees/' + enc(p.id)); };
  return <>
    <PageHead eyebrow="Reference data" title="Employees" text="Manage the people who can be assigned hardware. Locations are managed on the Locations page.">
      <button className="btn primary" onClick={() => ctx.open(<EmployeeModal ctx={ctx} />)}>＋ Add Employee</button>
    </PageHead>
    <div className="panel"><div className="panel-head"><h3>Employees</h3><small>{db.people.length} people</small></div>
      <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Department</th><th>Location</th><th>Actions</th></tr></thead>
        <tbody>{db.people.length ? db.people.map(p => <tr key={p.id}><td><strong className="link" onClick={() => ctx.go('employee', p.id)}>{p.name}</strong><small style={muted}>{p.id}</small></td><td>{p.dept || '—'}</td><td>{p.location || 'No location'}</td>
          <td><button className="icon-btn" onClick={() => ctx.open(<EmployeeModal ctx={ctx} id={p.id} />)}>✎</button>{' '}<button className="icon-btn" onClick={() => del(p)}>×</button></td></tr>) : <Empty cols={4} text="No employees added." />}</tbody></table></div></div>
  </>;
}

function EmployeeDetail({ ctx }) {
  const { db } = ctx.state;
  const p = db.people.find(x => x.id === ctx.sel);
  if (!p) return <div className="empty">Employee not found.</div>;
  const devs = db.assets.filter(a => a.employee === p.name);
  const hist = db.movements.filter(m => [m.from, m.to].some(s => (s || '').split(' · ')[0] === p.name)).reverse();
  return <>
    <button className="btn back" onClick={() => ctx.go('people')}>← Back to employees</button>
    <PageHead eyebrow="Employee" title={p.name} text={p.id + ' · ' + (p.dept || 'No department') + ' · ' + (p.location || 'No location')}>
      <button className="btn" onClick={() => ctx.open(<EmployeeModal ctx={ctx} id={p.id} />)}>✎ Edit employee</button>
      <button className="btn primary" onClick={() => ctx.open(<AssignModal ctx={ctx} person={p.name} />)}>⇄ Assign device</button>
    </PageHead>
    <div className="panel"><div className="panel-head"><h3>Assigned devices</h3><small>{devs.length} device{devs.length === 1 ? '' : 's'}</small></div><DeviceTable ctx={ctx} list={devs} /></div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Assignment &amp; movement history</h3><small>Assignments, returns and transfers for {p.name}</small></div><div className="panel-body"><History ctx={ctx} list={hist} /></div></div>
  </>;
}

function locationModal(ctx, old) {
  return <NameModal ctx={ctx} title={old ? 'Edit location' : 'Add location'} label="Location name *" value={old} placeholder="e.g. Computer Lab 3"
    onSave={v => ctx.run(old ? 'PUT' : 'POST', old ? 'locations/' + enc(old) : 'locations', { name: v }).then(ok => { if (ok && old && ctx.page === 'location') ctx.go('location', v.trim()); })} />;
}

function Locations({ ctx }) {
  const { db } = ctx.state;
  const del = l => { if (confirm('Remove ' + l + '?')) ctx.run('DELETE', 'locations/' + enc(l)); };
  return <>
    <PageHead eyebrow="Location administration" title="Locations & Hardware" text="Manage locations and the systems and components at each one. New products wait in Inventory until assigned.">
      <button className="btn primary" onClick={() => ctx.open(locationModal(ctx))}>＋ Add Location</button>
    </PageHead>
    <div className="panel"><div className="panel-head"><h3>Registered locations</h3><small>{db.labs.length} locations · click a box to see details</small></div>
      {db.labs.length ? <div className="loc-grid">{db.labs.map(l => { const a = db.assets.filter(x => x.location === l), sys = db.systems.filter(x => x.lab === l).length, bad = a.filter(x => x.condition === 'Not Working').length;
        return <div className="loc-card" key={l} role="button" tabIndex={0} title={'Open ' + l} onClick={() => ctx.go('location', l)} onKeyDown={e => { if (e.key === 'Enter') ctx.go('location', l); }}>
          <div className="loc-top"><span className="loc-ico">⌖</span><span className="row-actions" onClick={e => e.stopPropagation()}>
            <button className="icon-btn" title="Edit location" onClick={() => ctx.open(locationModal(ctx, l))}>✎</button><button className="icon-btn" title="Remove location" onClick={() => del(l)}>×</button></span></div>
          <strong>{l}</strong>
          <div className="loc-num">{a.length}<small> device{a.length === 1 ? '' : 's'}</small></div>
          <div className="loc-meta"><span>{a.filter(x => x.status === 'Live').length} live</span><span>{a.filter(x => x.status === 'Assigned').length} assigned</span><span>{sys} system{sys === 1 ? '' : 's'}</span>{bad > 0 && <span className="bad">{bad} not working</span>}</div>
        </div>; })}</div> : <div className="empty">No locations added.</div>}</div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Hardware by location</h3></div>
      <div className="table-wrap"><table><thead><tr><th>Asset</th><th>Asset ID</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{(() => { const l = db.assets.filter(a => db.labs.includes(a.location)); return l.length ? l.map(a => <tr key={a.id}><td>{a.name}</td><td>{a.id}</td><td>{a.location}</td><td><StatusTag s={a.status} /></td>
          <td><button className="icon-btn" onClick={() => ctx.open(<ProductModal ctx={ctx} id={a.id} />)}>✎</button>{' '}<button className="icon-btn" onClick={() => ctx.open(<AssignModal ctx={ctx} id={a.id} />)}>⇄</button></td></tr>) : <Empty cols={5} text="No hardware at any location yet." />; })()}</tbody></table></div></div>
  </>;
}

function LocationDetail({ ctx }) {
  const { db } = ctx.state;
  const loc = ctx.sel;
  if (!db.labs.includes(loc)) return <div className="empty">Location not found.</div>;
  const devs = db.assets.filter(a => a.location === loc), ids = new Set(devs.map(a => a.id)), sys = db.systems.filter(s => s.lab === loc);
  const hist = db.movements.filter(m => ids.has(m.assetId) || [m.from, m.to].some(s => (s || '').split(' · ').includes(loc))).reverse();
  const n = st => devs.filter(a => a.status === st).length;
  const delSys = s => { if (confirm('Delete ' + s.name + '? The hardware stays registered at this location.')) ctx.run('DELETE', 'systems/' + enc(s.id)); };
  return <>
    <button className="btn back" onClick={() => ctx.go('labs')}>← Back to locations</button>
    <PageHead eyebrow="Location" title={loc} text="Registered hardware, systems, components and movement history for this location.">
      <button className="btn" onClick={() => ctx.open(locationModal(ctx, loc))}>✎ Edit location</button>
      <button className="btn primary" onClick={() => ctx.open(<AssignModal ctx={ctx} />)}>⇄ Assign product here</button>
    </PageHead>
    <div className="stats">
      <Stat color="blue" title="Hardware units" icon="▣" value={devs.length} foot="Registered at this location" />
      <Stat color="green" title="Live" icon="✓" value={n('Live')} foot="In use at this location" />
      <Stat color="red" title="Needs attention" icon="⚠" value={n('Repair')} foot="Under repair" />
      <Stat color="orange" title="Systems" icon="⚒" value={sys.length} foot="Complete computer builds" />
    </div>
    <div className="panel"><div className="panel-head"><h3>Systems</h3><button className="btn primary" onClick={() => ctx.open(<SystemModal ctx={ctx} location={loc} />)}>＋ Add system</button></div>
      {sys.length ? <div className="sys-grid">{sys.map(s => { const comps = s.assetIds.map(id => db.assets.find(a => a.id === id)).filter(a => a && a.location === loc), bad = comps.some(a => a.status === 'Repair' || a.condition === 'Not Working');
        return <div className="sys-card" key={s.id}><div className="sys-head"><div><strong>{s.name}</strong><small>{s.id} · {comps.length} component{comps.length === 1 ? '' : 's'}</small></div>
          <div className="row-actions">{bad && <span className="tag repair">Needs attention</span>}<button className="icon-btn" title="Edit system" onClick={() => ctx.open(<SystemModal ctx={ctx} location={loc} id={s.id} />)}>✎</button><button className="icon-btn" title="Delete system" onClick={() => delSys(s)}>×</button></div></div>
          <div className="sys-sum">{comps.map(a => a.category).join(' + ') || 'No components yet'}</div>
          {comps.map(a => <div className="sys-item" key={a.id}><span className="asset-icon">{iconFor(a.category)}</span><div><strong>{a.name}</strong><small>{a.category} · {a.id} · SN {a.serial || '—'}</small></div><StatusTag s={a.status} /><CondTag c={a.condition} /><button className="btn" onClick={() => ctx.open(<ProductModal ctx={ctx} id={a.id} />)}>✎ Edit</button></div>)}</div>; })}</div>
        : <div className="empty">No systems yet. Add one to group a monitor, CPU, keyboard, mouse and other parts into a single build.</div>}</div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Registered hardware</h3><small>{devs.length} device{devs.length === 1 ? '' : 's'}</small></div><DeviceTable ctx={ctx} list={devs} withSys /></div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Device movement &amp; assignment history</h3><small>Everything that moved in, out or within {loc}</small></div><div className="panel-body"><History ctx={ctx} list={hist} /></div></div>
  </>;
}

function Reports({ ctx }) {
  const { stats } = ctx.state;
  const cards = [['assets', 'Complete Asset Register', 'All hardware with asset ID, serial number, category, purchase details, location, assignment and status.', true],
    ['assignments', 'Employee Allocation Report', 'Shows every asset currently assigned to an employee, department and office location.'],
    ['maintenance', 'Maintenance Report', 'Repair history, service vendor, cost, issue description and resolution status.'],
    ['transactions', 'Stock Transaction Report', 'Purchase entries, receipts, returns and adjustments with reference numbers.']];
  return <>
    <PageHead eyebrow="Insights" title="Reports & Export" text="Download useful inventory registers for audits and office administration." />
    <div className="report-grid">{cards.map(([k, t, d, p]) => <div className="report-card" key={k}><h3>{t}</h3><p>{d}</p><a className={'btn' + (p ? ' primary' : '')} href={'/api/export/' + k + '.csv'}>↓ Download CSV</a></div>)}</div>
    <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Inventory summary by category</h3><small>Live count</small></div>
      <div className="table-wrap"><table><thead><tr><th>Category</th><th>Type</th><th>Total units</th><th>Working</th><th>Not working</th>{STATUSES.map(s => <th key={s}>{s}</th>)}</tr></thead>
        <tbody>{stats.categorySummary.map(r => <tr key={r.category}><td>{r.category}</td><td>{r.type}</td><td>{r.total}</td><td>{r.working}</td><td>{r.notWorking}</td>{STATUSES.map(s => <td key={s}>{r[s]}</td>)}</tr>)}</tbody></table></div></div>
  </>;
}

function Settings({ ctx }) {
  const { db } = ctx.state;
  const [name, setName] = useState(''), [type, setType] = useState('Asset');
  const fileRef = useRef();
  const ct = c => db.catTypes[c] || 'Asset';
  const add = () => ctx.run('POST', 'categories', { name, type }).then(ok => ok && setName(''));
  const edit = c => ctx.open(<NameModal ctx={ctx} title="Edit category" label="Category name *" value={c} onSave={v => ctx.run('PUT', 'categories/' + enc(c), { name: v })} />);
  const remove = c => { if (confirm('Remove category ' + c + '?')) ctx.run('DELETE', 'categories/' + enc(c)); };
  const restore = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { let d; try { d = JSON.parse(r.result); } catch (err) { return ctx.toast('Invalid backup file'); } ctx.run('POST', 'restore', d); }; r.readAsText(f); e.target.value = ''; };
  const reset = () => { if (confirm('Replace current data with demo data? Download a backup first if needed.')) ctx.run('POST', 'reset'); };
  const [scopes, setScopes] = useState([]);
  const toggleScope = k => setScopes(o => o.includes(k) ? o.filter(x => x !== k) : [...o, k]);
  const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderBottom: '1px solid var(--line)', fontSize: 12 };
  return <>
    <PageHead eyebrow="Workspace configuration" title="Settings & Data" text="Configure categories (they feed the Product type list) and protect or reset your inventory data." />
    <div className="grid-two">
      <div className="panel"><div className="panel-head"><h3>Categories</h3><small>Assets are complete devices; components are parts and accessories</small></div><div className="panel-body">
        {['Asset', 'Component'].map(t => <div key={t}><div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--muted)', margin: (t === 'Asset' ? 0 : 16) + 'px 0 4px' }}>{t === 'Asset' ? 'Assets' : 'Components'}</div>
          {db.categories.filter(c => ct(c) === t).map(c => <div key={c} style={row}><span>{iconFor(c)} {c} <small style={{ color: '#98a3b3' }}>{db.assets.filter(a => a.category === c).length}</small></span>
            <span className="row-actions"><button className="icon-btn" title={'Move to ' + (t === 'Asset' ? 'Components' : 'Assets')} onClick={() => ctx.run('POST', 'categories/' + enc(c) + '/toggle')}>⇅</button><button className="icon-btn" onClick={() => edit(c)}>✎</button><button className="icon-btn" onClick={() => remove(c)}>×</button></span></div>)}</div>)}
        <div style={{ display: 'flex', gap: 7, marginTop: 14 }}><input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Tablet" style={{ flex: 1 }} />
          <select className="field" value={type} onChange={e => setType(e.target.value)} style={{ width: 'auto' }}><option>Asset</option><option>Component</option></select><button className="btn primary" onClick={add}>Add</button></div>
      </div></div>
      <div className="panel"><div className="panel-head"><h3>Data backup</h3><small>Python server storage</small></div><div className="panel-body">
        <p style={{ color: 'var(--muted)', fontSize: 11, lineHeight: 1.6 }}>Your data is saved by the Python server in <b>data/data.json</b>. Download a backup regularly.</p>
        <div className="actions"><a className="btn primary" href="/api/backup">↓ Download Backup</a><button className="btn" onClick={() => fileRef.current.click()}>↑ Restore Backup</button><input ref={fileRef} type="file" accept=".json" hidden onChange={restore} /></div>
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '20px 0' }} /><button className="btn danger" onClick={reset}>Reset demo data</button>
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '20px 0' }} />
        <h3 style={{ fontSize: 13, margin: '0 0 6px' }}>Delete data</h3>
        <p style={{ color: 'var(--muted)', fontSize: 11, lineHeight: 1.6, margin: '0 0 10px' }}>Tick one or more, then press Delete. You will be asked to type <b>delete</b> to confirm.</p>
        <MultiSelect options={WIPE.map(([k, t]) => [k, t])} value={scopes} onToggle={toggleScope} placeholder="Select data to delete…" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}><small style={{ color: 'var(--muted)' }}>{scopes.length} selected</small>
          <button className="btn danger" disabled={!scopes.length} onClick={() => ctx.open(<WipeModal ctx={ctx} scopes={scopes} />)}>🗑 Delete data</button></div>
      </div></div>
    </div>
    <UsersPanel ctx={ctx} />
    <div className="notice" style={{ marginTop: 16 }}>Data is stored on the computer running server.py. Anyone who can open the server address can use it; for a multi-user office deployment add user logins and run it behind a secure web server.</div>
  </>;
}

function UserModal({ ctx, user, onDone }) {
  const [f, , bind] = useForm({ username: user?.username || '', name: user?.name || '', role: user?.role || 'staff', password: '' });
  const save = async () => {
    try { const r = await api(user ? 'PUT' : 'POST', user ? 'users/' + enc(user.username) : 'users', f); onDone(r.users); ctx.close(); ctx.toast(r.message); }
    catch (e) { ctx.toast(e.message); }
  };
  return <Modal title={user ? 'Edit user' : 'Add user'} onClose={ctx.close} onSave={save}>
    <div className="form-grid">
      <Field label="Username *"><input {...bind('username')} readOnly={!!user} placeholder="e.g. ravi" /></Field>
      <Field label="Display name * (shown in logs)"><input {...bind('name')} placeholder="e.g. Ravi Kumar" /></Field>
      <Field label="Role"><select {...bind('role')}><option value="staff">Staff (no Manage section)</option><option value="admin">Admin (full access)</option></select></Field>
      <Field label={user ? 'New password (leave blank to keep)' : 'Password * (min 6 characters)'}><input type="password" {...bind('password')} autoComplete="new-password" /></Field>
    </div>
  </Modal>;
}
function UsersPanel({ ctx }) {
  const [users, setUsers] = useState([]);
  useEffect(() => { api('GET', 'users').then(r => setUsers(r.users)).catch(e => ctx.toast(e.message)); }, []);
  const del = async u => { if (!confirm('Delete user ' + u.username + '?')) return; try { const r = await api('DELETE', 'users/' + enc(u.username)); setUsers(r.users); ctx.toast(r.message); } catch (e) { ctx.toast(e.message); } };
  return <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Users &amp; logins</h3><button className="btn primary" onClick={() => ctx.open(<UserModal ctx={ctx} onDone={setUsers} />)}>＋ Add user</button></div>
    <div className="table-wrap"><table><thead><tr><th>Username</th><th>Name (shown in logs)</th><th>Role</th><th>Actions</th></tr></thead>
      <tbody>{users.map(u => <tr key={u.username}><td>{u.username}{u.username === ctx.me.username && <small style={muted}>you</small>}</td><td>{u.name}</td><td><span className={'tag ' + (u.role === 'admin' ? 'assigned' : 'available')}>{u.role === 'admin' ? 'Admin' : 'Staff'}</span></td>
        <td><button className="icon-btn" title="Edit / reset password" onClick={() => ctx.open(<UserModal ctx={ctx} user={u} onDone={setUsers} />)}>✎</button>{' '}{u.username !== ctx.me.username && <button className="icon-btn" title="Delete" onClick={() => del(u)}>×</button>}</td></tr>)}</tbody></table></div></div>;
}

function Login({ onLogin }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await api('POST', 'login', { username: u, password: p }); onLogin(); } catch (x) { setErr(x.message); } setBusy(false); };
  return <div className="login-wrap"><form className="login-card" onSubmit={submit}>
    <div className="brand" style={{ padding: '0 0 18px' }}><div className="brand-mark">A</div><div><strong style={{ color: 'var(--text)' }}>AssetDesk</strong><small>OFFICE INVENTORY</small></div></div>
    <h2>Sign in</h2><p>Use your admin or staff account.</p>
    <div className="form-group"><label>Username</label><input value={u} onChange={e => setU(e.target.value)} autoFocus autoComplete="username" /></div>
    <div className="form-group" style={{ marginTop: 12 }}><label>Password</label><input type="password" value={p} onChange={e => setP(e.target.value)} autoComplete="current-password" /></div>
    {err && <div className="login-err">{err}</div>}
    <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 16, padding: 11 }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form></div>;
}

/* ---------------------------------------------------------------- app shell */
const NAV = [['Workspace', [['dashboard', '▦', 'Dashboard'], ['maintenance', '⚒', 'Maintenance'], ['assets', '▣', 'Inventory'], ['transactions', '⇅', 'Stock Transactions'], ['assignments', '⇄', 'Assignments & Shifts'], ['requests', '✉', 'Product Requests']]],
  ['Manage', [['people', '♙', 'Employees'], ['labs', '⚗', 'Locations'], ['reports', '▤', 'Reports & Export'], ['settings', '⚙', 'Settings']]]];
const CRUMB = { dashboard: 'Dashboard', assets: 'Inventory', assignments: 'Assignments & Shifts', transactions: 'Stock Transactions', maintenance: 'Maintenance', people: 'Employees', labs: 'Locations', employee: 'Employee details', location: 'Location details', requests: 'Product Requests', reports: 'Reports & Export', settings: 'Settings' };
const PAGES = { dashboard: Dashboard, assets: Inventory, maintenance: Maintenance, transactions: Transactions, assignments: Assignments, requests: Requests, people: Employees, employee: EmployeeDetail, labs: Locations, location: LocationDetail, reports: Reports, settings: Settings };

function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState('dashboard');
  const [sel, setSel] = useState(null);
  const [modal, setModal] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const timer = useRef();
  // the basket survives page changes and reloads (kept in this browser only)
  const [basket, setBasket] = useState(() => { try { return JSON.parse(localStorage.getItem('ad_basket') || '[]'); } catch (e) { return []; } });
  useEffect(() => { try { localStorage.setItem('ad_basket', JSON.stringify(basket)); } catch (e) { /* ignore */ } }, [basket]);
  useEffect(() => { if (state) setBasket(b => b.filter(id => state.db.assets.some(a => a.id === id && a.status !== 'Dead'))); }, [state]);

  const [needLogin, setNeedLogin] = useState(false);
  const load = () => api('GET', 'state').then(st => { setState(st); setNeedLogin(false); setError(''); })
    .catch(e => { if (e.status === 401) { setNeedLogin(true); setState(null); } else setError(e.message); });
  useEffect(() => { load(); }, []);
  const logout = async () => { try { await api('POST', 'logout'); } catch (e) { /* ignore */ } setState(null); setNeedLogin(true); setPage('dashboard'); setModal(null); };

  const toast = msg => { setToastMsg(msg); clearTimeout(timer.current); timer.current = setTimeout(() => setToastMsg(''), 2600); };
  const ctx = {
    state, page, sel, toast,
    go: (p, s) => { setPage(p); setSel(s ?? null); window.scrollTo(0, 0); },
    open: el => setModal(el),
    close: () => setModal(null),
    // Send a change to the Python backend; on success refresh everything and close the dialog. Returns true / false.
    run: async (method, path, body) => {
      try { const r = await api(method, path, body); setState(r.state); setModal(null); toast(r.message); return true; }
      catch (e) { if (e.status === 401) { setState(null); setNeedLogin(true); setModal(null); } toast(e.message); return false; }
    },
    me: state ? state.me : null,
    isAdmin: !!(state && state.me && state.me.role === 'admin'),
    pendingRequests: state ? (state.db.requests || []).filter(r => r.status === 'Pending' && (state.me.role === 'admin' || r.requestedBy === state.me.name)).length : 0,
    basket, setBasket,
    addToBasket: ids => setBasket(b => [...b, ...ids.filter(id => !b.includes(id))]),
    // drop products on an employee / location / Inventory; moved products leave the basket
    move: async (ids, target) => {
      const ok = await ctx.run('POST', 'move', { assetIds: ids, target });
      if (ok) setBasket(b => b.filter(x => !ids.includes(x)));
    },
  };

  if (needLogin) return <Login onLogin={load} />;
  if (error) return <div style={{ padding: 40, fontFamily: 'sans-serif' }}><h2>Cannot reach the AssetDesk server</h2><p>{error}</p><p>Start it with <b>python server.py</b> and open <b>http://localhost:8000</b>.</p></div>;
  if (!state) return <div style={{ padding: 40, fontFamily: 'sans-serif', color: '#667085' }}>Loading…</div>;
  const staffBlocked = !ctx.isAdmin && ['people', 'employee', 'labs', 'location', 'reports', 'settings'].includes(page);
  const Page = staffBlocked ? Dashboard : PAGES[page];
  const active = page === 'employee' ? 'people' : page === 'location' ? 'labs' : page;
  // re-bind modal ctx to the latest state so open dialogs see fresh data
  const modalEl = modal && React.cloneElement(modal, { ctx });
  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">A</div><div><strong>AssetDesk</strong><small>OFFICE INVENTORY</small></div></div>
      {NAV.filter(([label]) => ctx.isAdmin || label !== 'Manage').map(([label, items]) => <React.Fragment key={label}><div className="nav-label">{label}</div>
        {items.map(([k, ico, t]) => <button key={k} className={'nav-btn' + (active === k ? ' active' : '')} data-page={k} onClick={() => ctx.go(k)}><span className="ico">{ico}</span><span>{t}</span>{k === 'requests' && ctx.pendingRequests > 0 && <span className="nav-badge">{ctx.pendingRequests}</span>}</button>)}</React.Fragment>)}
      <div className="sidebar-bottom">AssetDesk Inventory v2.2<br />Python + React</div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="crumb">Workspace&nbsp; / &nbsp;<b>{staffBlocked ? 'Dashboard' : CRUMB[page]}</b></div><div className="top-right"><div className="today">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div><div className="profile"><div className="avatar">{(ctx.me.name || '?').split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()}</div><div><strong>{ctx.me.name}</strong><small>{ctx.isAdmin ? 'Admin' : 'Staff'} · {ctx.me.username}</small></div><button className="btn" style={{ marginLeft: 8 }} onClick={logout}>Log out</button></div></div></header>
      <div className="content">
        <section className="page active" key={page + (sel || '')}><Page ctx={ctx} /></section>
        <div className="footer-note">AssetDesk · Office Hardware Inventory · Python backend + React frontend</div>
      </div>
    </main>
    {modalEl}
    <div className={'toast' + (toastMsg ? ' show' : '')}>{toastMsg}</div>
  </div>;
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
