import { enc } from '../api';
import { DeviceTable, History } from '../components/devices';
import { AssignModal, ProductModal, SystemModal, locationModal } from '../components/modals';
import { CondTag, PageHead, Stat, StatusTag } from '../components/ui';
import { iconFor } from '../utils';

export function LocationDetail({ ctx }) {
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
