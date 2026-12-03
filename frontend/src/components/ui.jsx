import { useState, useRef } from 'react';

import { daysTo, iconFor } from '../utils';

export function Switch({ on, onChange, disabled, labels = ['Working', 'Not working'] }) {
  return <button type="button" className={'switch' + (on ? ' on' : '')} disabled={disabled} onClick={() => onChange(!on)} title={on ? 'Click to mark ' + labels[1].toLowerCase() : 'Click to mark ' + labels[0].toLowerCase()}>
    <span className="knob" /><span className="switch-txt">{on ? labels[0] : labels[1]}</span></button>;
}

export const By = ({ name }) => name ? <span className="by">by {name}</span> : null;

export function FileLink({ f }) { return f ? <a className="file-link" href={'/api/uploads/' + f.id} target="_blank" rel="noopener noreferrer" title={'Open ' + f.name}>📎 {f.name}</a> : null; }

export function StatusTag({ s }) { const cls = { Available: 'available', Live: 'live', Assigned: 'assigned', Repair: 'repair', Dead: 'retired' }[s] || 'retired'; return <span className={'tag ' + cls}>{s}</span>; }

export function CondTag({ c }) { return c === 'Not Working' ? <span className="tag low">Not working</span> : <span className="tag available">Working</span>; }

export function Warranty({ d }) {
  if (!d) return '—';
  const n = daysTo(d);
  return <>{d}{n < 0 ? <><br /><span className="tag low">Expired</span></> : n <= 60 ? <><br /><span className="tag repair">{n === 0 ? 'Expires today' : 'Expires in ' + n + 'd'}</span></> : null}</>;
}

export function AssetName({ a, sep = ' ' }) {
  return <div className="asset-name"><div className="asset-icon">{iconFor(a.category)}</div><div><strong>{a.name}</strong><small>{[a.brand, a.model].filter(Boolean).join(sep) || '—'}</small></div></div>;
}

export function Empty({ cols, text }) { return <tr><td colSpan={cols} className="empty">{text}</td></tr>; }

export function PageHead({ eyebrow, title, text, children }) {
  return <div className="page-head"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{text}</p></div>{children && <div className="actions">{children}</div>}</div>;
}

export function Stat({ color, title, icon, value, foot }) {
  return <div className={'stat ' + color}><div className="stat-top">{title} {icon && <span className="stat-icon">{icon}</span>}</div><div className="stat-num">{value}</div><div className="stat-foot">{foot}</div></div>;
}

export function CatOptions({ db }) {
  const ct = c => db.catTypes[c] || 'Asset';
  return ['Asset', 'Component'].map(t => <optgroup key={t} label={t === 'Asset' ? 'Assets (complete devices)' : 'Components (parts & accessories)'}>{db.categories.filter(c => ct(c) === t).map(c => <option key={c}>{c}</option>)}</optgroup>);
}

export function MultiSelect({ options, value, onToggle, placeholder }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  const label = value.length ? options.filter(([k]) => value.includes(k)).map(([, t]) => t).join(', ') : placeholder;
  return <div className="msel" ref={ref}>
    <button type="button" className={'field msel-btn' + (value.length ? '' : ' ph')} onClick={() => setOpen(o => !o)}><span>{label}</span><span>▾</span></button>
    {open && <div className="msel-menu">{options.map(([k, t]) => <label key={k} className="msel-opt"><input type="checkbox" checked={value.includes(k)} onChange={() => onToggle(k)} /><span>{t}</span></label>)}</div>}
  </div>;
}

export function Modal({ title, onClose, onSave, saveText = 'Save', children, wide }) {
  return <div className="modal-backdrop show" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={'modal' + (wide ? ' wide' : '')}>
      <div className="modal-head"><h3>{title}</h3><button className="close" onClick={onClose}>×</button></div>
      <div className="modal-content">{children}</div>
      <div className="modal-foot"><button className="btn" onClick={onClose}>Cancel</button>{onSave && <button className="btn primary" onClick={onSave}>{saveText}</button>}</div>
    </div>
  </div>;
}

export function Field({ label, full, children, id }) { return <div className={'form-group' + (full ? ' full' : '')}><label id={id}>{label}</label>{children}</div>; }

export function useForm(init) {
  const [f, setF] = useState(init);
  const bind = k => ({ value: f[k] ?? '', onChange: e => setF(o => ({ ...o, [k]: e.target.value })) });
  return [f, setF, bind];
}
