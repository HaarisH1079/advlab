import { useState } from 'react';
import { enc } from '../api';
import { NameModal, ProductModal } from '../components/modals';
import { Empty, PageHead } from '../components/ui';
import { iconFor, money, muted } from '../utils';

export function Requests({ ctx }) {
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
