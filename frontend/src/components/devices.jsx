import { AssignModal, ProductModal } from './modals';
import { AssetName, By, CondTag, Empty, StatusTag, Warranty } from './ui';

export function AssignBtn({ a, ctx }) {
  const inInv = a && a.location === ctx.state.store && !a.employee && !['Repair', 'Dead'].includes(a.status);
  const go = () => { ctx.addToBasket([a.id]); try { localStorage.setItem('ad_assign_tab', 'inventory'); } catch (e) { /* ignore */ } ctx.go('assignments'); ctx.toast(a.name + ' is in the basket'); };
  return inInv ? <button className="btn primary" style={{ padding: '5px 12px', fontSize: 12 }} title="Put in the basket and open Assignments" onClick={go}>Assign</button> : null;
}

export function DeviceTable({ ctx, list, withSys, withEmp }) {
  const sysOf = id => ctx.state.db.systems.find(s => s.assetIds.includes(id));
  return <div className="table-wrap"><table><thead><tr><th>Device</th><th>Asset ID</th><th>Category</th><th>Serial number</th><th>Status</th><th>Condition</th><th>Warranty</th><th>Location</th>{withSys && <th>System</th>}{withEmp && <th>Assigned to</th>}<th>Actions</th></tr></thead>
    <tbody>{list.length ? list.map(x => <tr key={x.id}><td><AssetName a={x} /></td><td>{x.id}</td><td>{x.category}</td><td>{x.serial || '—'}</td><td><StatusTag s={x.status} /></td><td><CondTag c={x.condition} /></td><td><Warranty d={x.warranty} /></td><td>{x.location}</td>
      {withSys && <td>{sysOf(x.id)?.name || '—'}</td>}{withEmp && <td>{x.employee || '—'}</td>}
      <td><div className="row-actions"><button className="btn" onClick={() => ctx.open(<ProductModal ctx={ctx} id={x.id} />)}>✎ Edit</button><button className="icon-btn" title="Assign / shift" onClick={() => ctx.open(<AssignModal ctx={ctx} id={x.id} />)}>⇄</button></div></td></tr>)
      : <Empty cols={9 + (withSys ? 1 : 0) + (withEmp ? 1 : 0)} text="No devices registered." />}</tbody></table></div>;
}

export function History({ ctx, list }) {
  if (!list.length) return <div className="empty">No movement or assignment history yet.</div>;
  return <div className="history-list">{list.map((m, i) => { const a = ctx.state.db.assets.find(x => x.id === m.assetId); return <div className="history-item" key={i}><div className="history-dot" /><div><strong>{m.action} · {m.assetId}{a ? ' — ' + a.name : ''}</strong><p>{m.from || '—'} → {m.to || '—'}{m.notes ? ' · ' + m.notes : ''}</p><p>{m.date} <By name={m.by} /></p></div></div>; })}</div>;
}
