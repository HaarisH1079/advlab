import { enc } from '../api';
import { AssignModal, ProductModal, locationModal } from '../components/modals';
import { Empty, PageHead, StatusTag } from '../components/ui';

export function Locations({ ctx }) {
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
