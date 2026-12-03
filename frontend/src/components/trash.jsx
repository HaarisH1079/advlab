import { useState } from 'react';
import { enc } from '../api';

import { DropZone } from './dragdrop';
import { AssetName, Empty, Field, Modal } from './ui';

import { downloadTrashCsv, money, muted, pct, place, spanText, trashTotals } from '../utils';

export function TrashModal({ ctx, ids }) {
  const { db } = ctx.state;
  const items = db.assets.filter(a => ids.includes(a.id) && a.status !== 'Dead');
  const [reason, setReason] = useState('Not working / end of life');
  const [dt, setDt] = useState(ctx.state.today);
  const save = async () => {
    if (await ctx.run('POST', 'trash', { assetIds: items.map(a => a.id), reason, date: dt })) ctx.setBasket(b => b.filter(x => !ids.includes(x)));
  };
  if (!items.length) return <Modal title="Move to Trash" onClose={ctx.close}><p>Those products are already in Trash.</p></Modal>;
  return <Modal title={'Move ' + items.length + ' product' + (items.length === 1 ? '' : 's') + ' to Trash'} onClose={ctx.close} onSave={save} saveText="🗑 Mark dead">
    <div className="notice">These products will be marked <b>Dead</b>, taken off any employee or system and kept in the Trash list with their lifetime record.</div>
    <div className="trash-list">{items.map(a => <div key={a.id}><b>{a.name}</b> <small>{a.id} · {place(a)}</small></div>)}</div>
    <div className="form-grid">
      <Field label="Reason"><input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Motherboard failure, beyond repair" /></Field>
      <Field label="Dead on"><input type="date" value={dt} onChange={e => setDt(e.target.value)} /></Field>
    </div>
  </Modal>;
}

export function UsageBar({ l }) {
  const d = l.days, tot = Math.max(1, d.employee + d.location + d.inventory);
  return <div className="usage"><div className="usage-bar">
    <span className="u-emp" style={{ width: pct(d.employee, tot) + '%' }} /><span className="u-loc" style={{ width: pct(d.location, tot) + '%' }} /><span className="u-inv" style={{ width: pct(d.inventory, tot) + '%' }} />
  </div><small>{l.usagePct}% in use</small></div>;
}

export function LifeReport({ ctx, id }) {
  const { db, life } = ctx.state;
  const a = db.assets.find(x => x.id === id), l = life[id];
  if (!a || !l) return null;
  const moves = db.movements.filter(m => m.assetId === id);
  const reps = db.maintenance.filter(m => m.assetId === id);
  const row = (k, v) => <tr><th>{k}</th><td>{v}</td></tr>;
  return <Modal wide title={'Lifetime report · ' + a.id} onClose={ctx.close} onSave={() => window.print()} saveText="🖨 Print / Save PDF">
    <div className="print-area report">
      <div className="rep-head"><div><h2>{a.name}</h2><p>{a.id} · {a.category} · {[a.brand, a.model].filter(Boolean).join(' ') || '—'} · Serial {a.serial || '—'}</p></div><div className="rep-stamp">DEAD STOCK</div></div>
      <div className="rep-kpis">
        <div><small>Alive for</small><b>{l.alive}</b><span>{l.start} → {l.end}</span></div>
        <div><small>Purchase cost</small><b>{money(l.cost)}</b><span>{a.vendor || 'Vendor —'}</span></div>
        <div><small>Repairs</small><b>{money(l.repairCost)}</b><span>{l.repairs} case{l.repairs === 1 ? '' : 's'}</span></div>
        <div><small>Total cost of ownership</small><b>{money(l.totalCost)}</b><span>{money(l.costPerMonth)} per month of life</span></div>
      </div>
      <h4>Usage over its life</h4>
      <UsageBar l={l} />
      <div className="legend"><span><i className="dot u-emp" />With employees {l.days.employee} d</span><span><i className="dot u-loc" />At locations {l.days.location} d</span><span><i className="dot u-inv" />Idle in Inventory {l.days.inventory} d</span></div>
      <table className="rep-table"><tbody>
        {row('Used by', l.employees.length ? l.employees.join(', ') : 'Never assigned to an employee')}
        {row('Movements', l.moves)}
        {row('Purchased', (a.purchaseDate || '—') + (a.invoice ? ' · Invoice ' + a.invoice : ''))}
        {row('Warranty', a.warranty ? a.warranty + (l.warrantyLeft ? ' (still under warranty when it died)' : ' (expired)') : '—')}
        {row('Marked dead', (a.deadDate || '—') + (a.deadBy ? ' by ' + a.deadBy : ''))}
        {row('Reason', a.deadReason || '—')}
      </tbody></table>
      {reps.length > 0 && <><h4>Repairs</h4><table className="rep-table"><thead><tr><th>Date</th><th>Issue</th><th>Vendor</th><th>Cost</th><th>Status</th></tr></thead>
        <tbody>{reps.map(m => <tr key={m.id}><td>{m.date}</td><td>{m.issue}</td><td>{m.vendor || '—'}</td><td>{money(m.cost)}</td><td>{m.status}</td></tr>)}</tbody></table></>}
      <h4>History</h4>
      <table className="rep-table"><thead><tr><th>Date</th><th>Event</th><th>From → To</th><th>By</th></tr></thead>
        <tbody>{moves.length ? moves.map((m, i) => <tr key={i}><td>{m.date}</td><td>{m.action}</td><td>{m.from || '—'} → {m.to || '—'}{m.notes ? ' · ' + m.notes : ''}</td><td>{m.by || '—'}</td></tr>) : <tr><td colSpan={4}>No movements recorded.</td></tr>}</tbody></table>
      <p className="rep-foot">AssetDesk · generated {ctx.state.today} by {ctx.me ? ctx.me.name : ''}</p>
    </div>
  </Modal>;
}

export function TrashReport({ ctx, list }) {
  const { life } = ctx.state;
  const t = trashTotals(list, life);
  return <Modal wide title="Dead stock report" onClose={ctx.close} onSave={() => window.print()} saveText="🖨 Print / Save PDF">
    <div className="print-area report">
      <div className="rep-head"><div><h2>Dead stock · lifetime and usage report</h2><p>{t.n} product{t.n === 1 ? '' : 's'} in Trash · as of {ctx.state.today}</p></div></div>
      <div className="rep-kpis">
        <div><small>Products</small><b>{t.n}</b><span>marked dead</span></div>
        <div><small>Average life</small><b>{spanText(t.avgDays)}</b><span>purchase → dead</span></div>
        <div><small>Purchase value</small><b>{money(t.cost)}</b><span>+ {money(t.repair)} repairs</span></div>
        <div><small>Average usage</small><b>{t.usage}%</b><span>of life in use</span></div>
      </div>
      <table className="rep-table"><thead><tr><th>Product</th><th>Purchased</th><th>Dead on</th><th>Alive</th><th>Cost</th><th>Repairs</th><th>Total</th><th>Usage</th><th>Used by</th><th>Reason</th></tr></thead>
        <tbody>{list.map(a => { const l = life[a.id] || {}; return <tr key={a.id}><td><b>{a.name}</b><br /><small>{a.id} · {a.category}</small></td><td>{a.purchaseDate || '—'}</td><td>{a.deadDate || '—'}</td><td>{l.alive}</td><td>{money(l.cost)}</td><td>{money(l.repairCost)}</td><td>{money(l.totalCost)}</td><td>{l.usagePct}%</td><td>{(l.employees || []).join(', ') || '—'}</td><td>{a.deadReason || '—'}</td></tr>; })}
          <tr className="rep-total"><td>Total</td><td /><td /><td /><td>{money(t.cost)}</td><td>{money(t.repair)}</td><td>{money(t.total)}</td><td /><td /><td /></tr></tbody></table>
      <p className="rep-foot">AssetDesk · generated {ctx.state.today} by {ctx.me ? ctx.me.name : ''}</p>
    </div>
  </Modal>;
}

export function TrashTab({ ctx, dead, all }) {
  const { life } = ctx.state;
  const list = dead.slice().sort((x, y) => (y.deadDate || '').localeCompare(x.deadDate || ''));
  const t = trashTotals(all, life);
  const restore = a => { if (confirm('Restore ' + a.name + ' to Inventory as working?')) ctx.run('POST', 'trash/' + enc(a.id) + '/restore'); };
  return <DropZone className="drop-area trash-zone" onDrop={ids => ctx.open(<TrashModal ctx={ctx} ids={ids} />)} hint="Drop to mark dead">
    <div className="trash-sum">
      <div><small>Dead products</small><b>{t.n}</b></div>
      <div><small>Average life</small><b>{spanText(t.avgDays)}</b></div>
      <div><small>Purchase value</small><b>{money(t.cost)}</b></div>
      <div><small>Repairs spent</small><b>{money(t.repair)}</b></div>
      <div><small>Average usage</small><b>{t.usage}%</b></div>
      <div className="trash-actions"><button className="btn" disabled={!all.length} onClick={() => downloadTrashCsv(list, life)}>⇩ CSV</button><button className="btn primary" disabled={!all.length} onClick={() => ctx.open(<TrashReport ctx={ctx} list={list} />)}>▤ Report</button></div>
    </div>
    <div className="table-wrap"><table><thead><tr><th>Product</th><th>Purchased</th><th>Dead on</th><th>Alive</th><th>Cost</th><th>Repairs</th><th>Usage</th><th>Reason</th><th>Actions</th></tr></thead>
      <tbody>{list.length ? list.map(a => { const l = life[a.id] || { days: {} }; return <tr key={a.id}>
        <td><AssetName a={a} sep=" · " /><small style={muted}>{a.id} · {a.category}</small></td>
        <td>{a.purchaseDate || '—'}</td><td>{a.deadDate || '—'}{a.deadBy && <small style={muted}>by {a.deadBy}</small>}</td>
        <td><b>{l.alive}</b><small style={muted}>{l.aliveDays} days</small></td>
        <td>{money(l.cost)}{l.totalCost > l.cost && <small style={muted}>total {money(l.totalCost)}</small>}</td>
        <td>{l.repairs ? l.repairs + ' · ' + money(l.repairCost) : '—'}</td>
        <td><UsageBar l={l} /></td>
        <td style={{ whiteSpace: 'normal', maxWidth: 220 }}>{a.deadReason || '—'}</td>
        <td><button className="btn" style={{ padding: '5px 9px', fontSize: 11 }} onClick={() => ctx.open(<LifeReport ctx={ctx} id={a.id} />)}>Life report</button>{ctx.isAdmin && <>{' '}<button className="btn" style={{ padding: '5px 9px', fontSize: 11 }} onClick={() => restore(a)}>↺ Restore</button></>}</td>
      </tr>; }) : <Empty cols={9} text={all.length ? 'No dead stock matches the search.' : 'Trash is empty. Drag products (or the basket) here to mark them dead.'} />}</tbody></table></div>
  </DropZone>;
}
