import { useState } from 'react';
import { enc } from '../api';
import { AssignBtn } from '../components/devices';
import { AssignModal, ProductModal } from '../components/modals';
import { AssetName, CatOptions, CondTag, Empty, FileLink, PageHead, StatusTag, Switch } from '../components/ui';
import { STATUSES, muted } from '../utils';

export function Inventory({ ctx }) {
  const { db } = ctx.state;
  const [q, setQ] = useState(''), [ty, setTy] = useState(''), [cat, setCat] = useState(''), [cd, setCd] = useState(''), [st, setSt] = useState('');
  const ct = c => db.catTypes[c] || 'Asset';
  const list = [...db.assets].reverse().filter(x => (!q || [x.name, x.id, x.serial, x.brand, x.model, x.employee].join(' ').toLowerCase().includes(q.toLowerCase())) && (!cat || x.category === cat) && (!st || x.status === st) && (!ty || ct(x.category) === ty) && (!cd || x.condition === cd));
  const free = list.filter(x => x.status === 'Available'), used = list.filter(x => x.status !== 'Available');
  const ordered = [...(free.length ? [{ hdr: 'Not assigned · waiting in Inventory', n: free.length, cls: 'free' }] : []), ...free,
    ...(used.length ? [{ hdr: 'Assigned / in use, repair or dead', n: used.length, cls: 'used' }] : []), ...used];
  const del = x => { if (confirm('Delete this product? This cannot be undone.')) ctx.run('DELETE', 'products/' + enc(x.id)); };
  return <>
    <PageHead eyebrow="Hardware register" title="Inventory Register" text="All products: not assigned (waiting in Inventory) on top, assigned / in use below. Newest first in each group.">
      {ctx.isAdmin && <a className="btn" href="/api/export/assets.csv">↓ Export</a>}<button className="btn primary" onClick={() => ctx.open(<ProductModal ctx={ctx} />)}>＋ Add Product</button>
    </PageHead>
    <div className="panel"><div className="toolbar"><div className="filters">
      <div className="search"><input placeholder="Search name, ID, serial..." value={q} onChange={e => setQ(e.target.value)} /></div>
      <select value={ty} onChange={e => setTy(e.target.value)}><option value="">Assets & components</option><option value="Asset">Assets only</option><option value="Component">Components only</option></select>
      <select value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option><CatOptions db={db} /></select>
      <select value={cd} onChange={e => setCd(e.target.value)}><option value="">Any condition</option><option>Working</option><option>Not Working</option></select>
      <select value={st} onChange={e => setSt(e.target.value)}><option value="">All statuses</option>{STATUSES.map(s => <option key={s} value={s}>{s === 'Available' ? 'Available (not in use)' : s}</option>)}</select>
    </div><small style={{ color: 'var(--muted)' }}>{list.length} item{list.length === 1 ? '' : 's'}</small></div>
      <div className="table-wrap"><table><thead><tr><th>Item details</th><th>ID</th><th>Serial number</th><th>Category</th><th>Location</th><th>Assigned to</th><th>Status</th><th>Condition</th><th>Actions</th></tr></thead>
        <tbody>{list.length ? ordered.map(x => x.hdr ? <tr key={x.hdr} className={'grp-row ' + x.cls}><td colSpan={9}>{x.hdr} <span>{x.n}</span></td></tr> : <tr key={x.id}><td><AssetName a={x} sep=" · " />{x.invoiceFile && <FileLink f={x.invoiceFile} />}</td><td>{x.id}{x.addedBy && <small style={muted}>added by {x.addedBy}</small>}</td><td>{x.serial || '—'}</td><td>{x.category}<small style={muted}>{ct(x.category)}</small></td><td>{x.location}</td><td>{x.employee || '—'}</td><td><StatusTag s={x.status} /></td>
          <td>{['Repair', 'Dead'].includes(x.status) ? <CondTag c={x.condition} /> : <Switch on={x.condition !== 'Not Working'} onChange={on => ctx.run('POST', 'products/' + enc(x.id) + '/condition', { condition: on ? 'Working' : 'Not Working' })} />}</td>
          <td><div className="row-actions"><AssignBtn a={x} ctx={ctx} /><button className="icon-btn" title="Edit" onClick={() => ctx.open(<ProductModal ctx={ctx} id={x.id} />)}>✎</button><button className="icon-btn" title="Assign / shift" onClick={() => ctx.open(<AssignModal ctx={ctx} id={x.id} />)}>⇄</button>{ctx.isAdmin && <button className="icon-btn" title="Delete" onClick={() => del(x)}>×</button>}</div></td></tr>)
          : <Empty cols={9} text="No matching items found." />}</tbody></table></div></div>
  </>;
}
