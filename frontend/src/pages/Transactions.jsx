import { useState } from 'react';

import { AssignBtn } from '../components/devices';
import { TransactionModal } from '../components/modals';
import { Empty, PageHead, StatusTag } from '../components/ui';

import { STATUSES, muted } from '../utils';

export function Transactions({ ctx }) {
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
