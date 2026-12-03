import { useState, useEffect } from 'react';

import { DND, dragIds, iconFor, srcCls } from '../utils';

export function DropZone({ onDrop, className = '', children, hint }) {
  const [over, setOver] = useState(0);
  useEffect(() => { // an inner zone stops the drop event, so clear the highlight on every drop / drag end
    const reset = () => setOver(0);
    window.addEventListener('drop', reset, true); window.addEventListener('dragend', reset, true);
    return () => { window.removeEventListener('drop', reset, true); window.removeEventListener('dragend', reset, true); };
  }, []);
  return <div className={className + (over ? ' drop-over' : '')} data-hint={hint}
    onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
    onDragEnter={e => { e.preventDefault(); setOver(n => n + 1); }} onDragLeave={() => setOver(n => Math.max(0, n - 1))}
    onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(0); let ids = []; try { ids = JSON.parse(e.dataTransfer.getData(DND) || '[]'); } catch (err) { /* ignore */ } if (ids.length) onDrop(ids); }}>{children}</div>;
}

export function Chip({ a, ctx, extra }) {
  const inB = ctx.basket.includes(a.id);
  return <div className={'chip' + srcCls(a, ctx.state.store) + (inB ? ' in-basket' : '')} draggable onDragStart={e => dragIds(e, [a.id])} title="Drag to the basket, an employee, a location or Inventory">
    <span className="chip-ico">{iconFor(a.category)}</span><span className="chip-txt"><b>{a.name}</b><small>{a.id} · {a.category}{extra ? ' · ' + extra : ''}</small></span>
    {a.status === 'Repair' && <span className="tag repair">Repair</span>}
    <button className="chip-add" title={inB ? 'Already in basket' : 'Add to basket'} disabled={inB} onClick={() => ctx.addToBasket([a.id])}>{inB ? '✓' : '＋'}</button>
  </div>;
}

export function Basket({ ctx }) {
  const { db } = ctx.state;
  const [min, setMin] = useState(false);
  const items = ctx.basket.map(id => db.assets.find(a => a.id === id)).filter(Boolean);
  return <DropZone className={'basket' + (min ? ' min' : '')} onDrop={ids => ctx.addToBasket(ids)} hint="Drop to add to basket">
    <div className="basket-head" draggable={items.length > 0} onDragStart={e => dragIds(e, items.map(a => a.id))} title={items.length ? 'Drag the whole basket onto an employee, a location or Inventory' : ''}>
      <span>🧺 Basket <b>{items.length}</b></span>
      <span className="row-actions">{items.length > 0 && <button className="icon-btn" title="Empty basket" onClick={() => ctx.setBasket([])}>⌫</button>}<button className="icon-btn" title={min ? 'Expand' : 'Minimise'} onClick={() => setMin(m => !m)}>{min ? '▴' : '▾'}</button></span>
    </div>
    {!min && <>
      <div className="basket-body">{items.length ? items.map(a => <div className={'basket-item' + srcCls(a, ctx.state.store)} key={a.id} draggable onDragStart={e => dragIds(e, [a.id])}>
        <span className="chip-ico">{iconFor(a.category)}</span><span className="chip-txt"><b>{a.name}</b><small>{a.id} · now: {a.employee ? a.employee : a.location}</small></span>
        <button className="icon-btn" title="Remove from basket" onClick={() => ctx.setBasket(b => b.filter(x => x !== a.id))}>×</button></div>)
        : <div className="basket-empty">Drag products here, or press ＋ on a product.</div>}</div>
      {items.length > 0 && <div className="basket-foot">Drag <b>🧺 Basket</b> (all) or one item onto an employee, a location or Inventory.</div>}
    </>}
  </DropZone>;
}

export function LabSystems({ ctx, lab, q, onBack }) {
  const { db } = ctx.state;
  const devs = db.assets.filter(a => a.location === lab && !a.employee && a.status !== 'Dead');
  const ok = a => !q || [a.name, a.id, a.category, a.serial].join(' ').toLowerCase().includes(q.toLowerCase());
  const sys = db.systems.filter(x => x.lab === lab);
  const inSys = new Set(sys.flatMap(x => x.assetIds));
  const loose = devs.filter(a => !inSys.has(a.id));
  return <DropZone className="drop-area" onDrop={ids => ctx.move(ids, { type: 'location', name: lab })} hint={'Drop to move to ' + lab}>
    <div className="lab-head"><button className="btn" onClick={onBack}>← All labs</button><div><strong>{lab}</strong><small>{sys.length} system{sys.length === 1 ? '' : 's'} · {devs.length} product{devs.length === 1 ? '' : 's'} · drag a part onto another system to shift it · drop on the lab to move products here</small></div>
      {devs.length > 0 && <button className="btn" onClick={() => ctx.addToBasket(devs.filter(ok).map(a => a.id))}>＋ Add all to basket</button>}</div>
    <div className="sys-grid" style={{ padding: '16px 19px' }}>
      {sys.map(sy => { const parts = sy.assetIds.map(id => devs.find(a => a.id === id)).filter(Boolean);
        return <DropZone className="sys-card" key={sy.id} hint={'Drop to put into ' + sy.name} onDrop={ids => ctx.move(ids, { type: 'system', id: sy.id })}>
          <div className="sys-head" draggable={parts.length > 0} onDragStart={e => dragIds(e, parts.map(a => a.id))} title="Drag the whole system to the basket" style={{ cursor: parts.length ? 'grab' : 'default' }}>
            <div><strong>🖥 {sy.name}</strong><small>{sy.id} · {parts.length} part{parts.length === 1 ? '' : 's'}</small></div>
            {parts.length > 0 && <button className="btn" style={{ padding: '5px 9px', fontSize: 11 }} onClick={() => ctx.addToBasket(parts.map(a => a.id))}>＋ Whole system</button>}</div>
          <div className="sys-parts">{parts.filter(ok).length ? parts.filter(ok).map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="drop-hint">No parts · drop products here</div>}</div>
        </DropZone>; })}
      <DropZone className="sys-card" hint="Drop to take out of its system" onDrop={ids => ctx.move(ids, { type: 'location', name: lab })}>
        <div className="sys-head"><div><strong>Not in a system</strong><small>{loose.length} product{loose.length === 1 ? '' : 's'}</small></div></div>
        <div className="sys-parts">{loose.filter(ok).length ? loose.filter(ok).map(a => <Chip key={a.id} a={a} ctx={ctx} />) : <div className="drop-hint">Nothing loose in this lab</div>}</div>
      </DropZone>
    </div>
  </DropZone>;
}
