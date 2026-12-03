import { useState } from 'react';
import { Basket, Chip, DropZone, LabSystems } from '../components/dragdrop';
import { AssignModal } from '../components/modals';
import { TrashTab } from '../components/trash';
import { By, PageHead } from '../components/ui';

export function Assignments({ ctx }) {
  const { db, store } = ctx.state;
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('ad_assign_tab') || 'inventory'; } catch (e) { return 'inventory'; } });
  const [q, setQ] = useState('');
  const [openLab, setOpenLab] = useState(null);
  const pick = t => { setTab(t); setOpenLab(null); try { localStorage.setItem('ad_assign_tab', t); } catch (e) { /* ignore */ } };
  const match = (...xs) => !q || xs.join(' ').toLowerCase().includes(q.toLowerCase());
  const amatch = a => match(a.name, a.id, a.category, a.serial, a.brand, a.model);
  const inv = db.assets.filter(a => a.location === store && !a.employee && a.status !== 'Dead');
  const empDevs = p => db.assets.filter(a => a.employee === p.name && a.status !== 'Dead');
  const locDevs = l => db.assets.filter(a => a.location === l && !a.employee && a.status !== 'Dead');
  const dead = db.assets.filter(a => a.status === 'Dead');
  const tabs = [['labs', '⚗ Labs / Locations', db.labs.length], ['employees', '♙ Employees', db.people.length], ['inventory', '▣ Inventory', inv.length], ['trash', '🗑 Trash', dead.length]];
  return <>
    <PageHead eyebrow="Ownership & movement" title="Assignments & Shifts" text="Put products in the basket, open the tab you want, then drag the basket (or one item) onto an employee, a location or Inventory.">
      <button className="btn" onClick={() => ctx.open(<AssignModal ctx={ctx} />)}>⇄ Assign with form</button>
    </PageHead>
    <div className="panel">
      <div className="tabs">{tabs.map(([k, t, c]) => <button key={k} className={'tab ' + (tab === k ? 'active' : '')} onClick={() => pick(k)}>{t}<span>{c}</span></button>)}</div>
      <div className="toolbar"><div className="filters"><div className="search"><input placeholder={tab === 'employees' ? 'Search employee or device…' : tab === 'labs' ? 'Search location or device…' : tab === 'trash' ? 'Search dead stock…' : 'Search product…'} value={q} onChange={e => setQ(e.target.value)} /></div></div>
        <small style={{ color: 'var(--muted)' }}>{tab === 'inventory' ? 'Drop here to return products to Inventory' : tab === 'trash' ? 'Drop products here to mark them dead' : 'Drop on a card to move products there'}</small></div>

      {tab === 'inventory' && <DropZone className="drop-area" onDrop={ids => ctx.move(ids, { type: 'inventory' })} hint="Drop to return to Inventory">
        <div className="chip-grid">{inv.filter(amatch).length ? inv.filter(amatch).slice().reverse().map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="empty">No products waiting in Inventory.</div>}</div>
        {inv.length > 0 && <div style={{ padding: '0 19px 16px' }}><button className="btn" onClick={() => ctx.addToBasket(inv.filter(amatch).filter(a => a.status !== 'Repair').map(a => a.id))}>＋ Add all shown to basket</button></div>}
      </DropZone>}

      {tab === 'trash' && <TrashTab ctx={ctx} dead={dead.filter(amatch)} all={dead} />}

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
