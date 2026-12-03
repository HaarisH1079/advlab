import { useState, useEffect, useRef } from 'react';
import { api, enc } from '../api';
import { NameModal, UserModal, WipeModal } from '../components/modals';
import { MultiSelect, PageHead } from '../components/ui';
import { WIPE, iconFor, muted } from '../utils';

export function Settings({ ctx }) {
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

export function UsersPanel({ ctx }) {
  const [users, setUsers] = useState([]);
  useEffect(() => { api('GET', 'users').then(r => setUsers(r.users)).catch(e => ctx.toast(e.message)); }, []);
  const del = async u => { if (!confirm('Delete user ' + u.username + '?')) return; try { const r = await api('DELETE', 'users/' + enc(u.username)); setUsers(r.users); ctx.toast(r.message); } catch (e) { ctx.toast(e.message); } };
  return <div className="panel" style={{ marginTop: 16 }}><div className="panel-head"><h3>Users &amp; logins</h3><button className="btn primary" onClick={() => ctx.open(<UserModal ctx={ctx} onDone={setUsers} />)}>＋ Add user</button></div>
    <div className="table-wrap"><table><thead><tr><th>Username</th><th>Name (shown in logs)</th><th>Role</th><th>Actions</th></tr></thead>
      <tbody>{users.map(u => <tr key={u.username}><td>{u.username}{u.username === ctx.me.username && <small style={muted}>you</small>}</td><td>{u.name}</td><td><span className={'tag ' + (u.role === 'admin' ? 'assigned' : 'available')}>{u.role === 'admin' ? 'Admin' : 'Staff'}</span></td>
        <td><button className="icon-btn" title="Edit / reset password" onClick={() => ctx.open(<UserModal ctx={ctx} user={u} onDone={setUsers} />)}>✎</button>{' '}{u.username !== ctx.me.username && <button className="icon-btn" title="Delete" onClick={() => del(u)}>×</button>}</td></tr>)}</tbody></table></div></div>;
}
