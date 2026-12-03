import React, { useState, useEffect, useRef } from 'react';
import { api } from './api';
import { Assignments } from './pages/Assignments';
import { Dashboard } from './pages/Dashboard';
import { EmployeeDetail } from './pages/EmployeeDetail';
import { Employees } from './pages/Employees';
import { Inventory } from './pages/Inventory';
import { LocationDetail } from './pages/LocationDetail';
import { Locations } from './pages/Locations';
import { Login } from './pages/Login';
import { Maintenance } from './pages/Maintenance';
import { Reports } from './pages/Reports';
import { Requests } from './pages/Requests';
import { Settings } from './pages/Settings';
import { Transactions } from './pages/Transactions';

export const NAV = [['Workspace', [['dashboard', '▦', 'Dashboard'], ['maintenance', '⚒', 'Maintenance'], ['assets', '▣', 'Inventory'], ['transactions', '⇅', 'Stock Transactions'], ['assignments', '⇄', 'Assignments & Shifts'], ['requests', '✉', 'Product Requests']]],
  ['Manage', [['people', '♙', 'Employees'], ['labs', '⚗', 'Locations'], ['reports', '▤', 'Reports & Export'], ['settings', '⚙', 'Settings']]]];

export const CRUMB = { dashboard: 'Dashboard', assets: 'Inventory', assignments: 'Assignments & Shifts', transactions: 'Stock Transactions', maintenance: 'Maintenance', people: 'Employees', labs: 'Locations', employee: 'Employee details', location: 'Location details', requests: 'Product Requests', reports: 'Reports & Export', settings: 'Settings' };

export const PAGES = { dashboard: Dashboard, assets: Inventory, maintenance: Maintenance, transactions: Transactions, assignments: Assignments, requests: Requests, people: Employees, employee: EmployeeDetail, labs: Locations, location: LocationDetail, reports: Reports, settings: Settings };

export function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState('dashboard');
  const [sel, setSel] = useState(null);
  const [modal, setModal] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const timer = useRef();
  // the basket survives page changes and reloads (kept in this browser only)
  const [basket, setBasket] = useState(() => { try { return JSON.parse(localStorage.getItem('ad_basket') || '[]'); } catch (e) { return []; } });
  useEffect(() => { try { localStorage.setItem('ad_basket', JSON.stringify(basket)); } catch (e) { /* ignore */ } }, [basket]);
  useEffect(() => { if (state) setBasket(b => b.filter(id => state.db.assets.some(a => a.id === id && a.status !== 'Dead'))); }, [state]);

  const [needLogin, setNeedLogin] = useState(false);
  const load = () => api('GET', 'state').then(st => { setState(st); setNeedLogin(false); setError(''); })
    .catch(e => { if (e.status === 401) { setNeedLogin(true); setState(null); } else setError(e.message); });
  useEffect(() => { load(); }, []);
  const logout = async () => { try { await api('POST', 'logout'); } catch (e) { /* ignore */ } setState(null); setNeedLogin(true); setPage('dashboard'); setModal(null); };

  const toast = msg => { setToastMsg(msg); clearTimeout(timer.current); timer.current = setTimeout(() => setToastMsg(''), 2600); };
  const ctx = {
    state, page, sel, toast,
    go: (p, s) => { setPage(p); setSel(s ?? null); window.scrollTo(0, 0); },
    open: el => setModal(el),
    close: () => setModal(null),
    // Send a change to the Python backend; on success refresh everything and close the dialog. Returns true / false.
    run: async (method, path, body) => {
      try { const r = await api(method, path, body); setState(r.state); setModal(null); toast(r.message); return true; }
      catch (e) { if (e.status === 401) { setState(null); setNeedLogin(true); setModal(null); } toast(e.message); return false; }
    },
    me: state ? state.me : null,
    isAdmin: !!(state && state.me && state.me.role === 'admin'),
    pendingRequests: state ? (state.db.requests || []).filter(r => r.status === 'Pending' && (state.me.role === 'admin' || r.requestedBy === state.me.name)).length : 0,
    basket, setBasket,
    addToBasket: ids => setBasket(b => [...b, ...ids.filter(id => !b.includes(id))]),
    // drop products on an employee / location / Inventory; moved products leave the basket
    move: async (ids, target) => {
      const ok = await ctx.run('POST', 'move', { assetIds: ids, target });
      if (ok) setBasket(b => b.filter(x => !ids.includes(x)));
    },
  };

  if (needLogin) return <Login onLogin={load} />;
  if (error) return <div style={{ padding: 40, fontFamily: 'sans-serif' }}><h2>Cannot reach the AssetDesk server</h2><p>{error}</p><p>Start it with <b>python server.py</b> and open <b>http://localhost:8000</b>.</p></div>;
  if (!state) return <div style={{ padding: 40, fontFamily: 'sans-serif', color: '#667085' }}>Loading…</div>;
  const staffBlocked = !ctx.isAdmin && ['people', 'employee', 'labs', 'location', 'reports', 'settings'].includes(page);
  const Page = staffBlocked ? Dashboard : PAGES[page];
  const active = page === 'employee' ? 'people' : page === 'location' ? 'labs' : page;
  // re-bind modal ctx to the latest state so open dialogs see fresh data
  const modalEl = modal && React.cloneElement(modal, { ctx });
  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">A</div><div><strong>AssetDesk</strong><small>OFFICE INVENTORY</small></div></div>
      {NAV.filter(([label]) => ctx.isAdmin || label !== 'Manage').map(([label, items]) => <React.Fragment key={label}><div className="nav-label">{label}</div>
        {items.map(([k, ico, t]) => <button key={k} className={'nav-btn' + (active === k ? ' active' : '')} data-page={k} onClick={() => ctx.go(k)}><span className="ico">{ico}</span><span>{t}</span>{k === 'requests' && ctx.pendingRequests > 0 && <span className="nav-badge">{ctx.pendingRequests}</span>}</button>)}</React.Fragment>)}
      <div className="sidebar-bottom">AssetDesk Inventory v2.5<br />Python + React<br />Data: {state.storage || "Local files"}</div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="crumb">Workspace&nbsp; / &nbsp;<b>{staffBlocked ? 'Dashboard' : CRUMB[page]}</b></div><div className="top-right"><div className="today">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div><div className="profile"><div className="avatar">{(ctx.me.name || '?').split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()}</div><div><strong>{ctx.me.name}</strong><small>{ctx.isAdmin ? 'Admin' : 'Staff'} · {ctx.me.username}</small></div><button className="btn" style={{ marginLeft: 8 }} onClick={logout}>Log out</button></div></div></header>
      <div className="content">
        <section className="page active" key={page + (sel || '')}><Page ctx={ctx} /></section>
        <div className="footer-note">AssetDesk · Office Hardware Inventory · Python backend + React frontend</div>
      </div>
    </main>
    {modalEl}
    <div className={'toast' + (toastMsg ? ' show' : '')}>{toastMsg}</div>
  </div>;
}

