import { useState } from 'react';
import { api, enc } from '../api';
import { Field, FileLink, Modal, Switch, useForm } from './ui';

import { STATUSES, TX_TYPES, WIPE, addYear } from '../utils';

export function ProductModal({ ctx, id }) {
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

export function AssignModal({ ctx, id, person }) {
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

export function TransactionModal({ ctx, index }) {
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

export function MaintenanceModal({ ctx, id }) {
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

export function EmployeeModal({ ctx, id }) {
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

export function NameModal({ ctx, title, label, value, placeholder, onSave }) {
  const [v, setV] = useState(value || '');
  return <Modal title={title} onClose={ctx.close} onSave={() => onSave(v)}>
    <div className="form-grid"><Field label={label} full><input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} autoFocus /></Field></div>
  </Modal>;
}

export function SystemModal({ ctx, location, id }) {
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

export function WipeModal({ ctx, scopes }) {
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

export function locationModal(ctx, old) {
  return <NameModal ctx={ctx} title={old ? 'Edit location' : 'Add location'} label="Location name *" value={old} placeholder="e.g. Computer Lab 3"
    onSave={v => ctx.run(old ? 'PUT' : 'POST', old ? 'locations/' + enc(old) : 'locations', { name: v }).then(ok => { if (ok && old && ctx.page === 'location') ctx.go('location', v.trim()); })} />;
}

export function UserModal({ ctx, user, onDone }) {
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
