import { enc } from '../api';
import { MaintenanceModal } from '../components/modals';
import { Empty, PageHead, Stat } from '../components/ui';
import { money, muted } from '../utils';

export function Maintenance({ ctx }) {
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
