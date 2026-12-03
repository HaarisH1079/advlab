import { useState } from 'react';
import { api } from '../api';

export function Login({ onLogin }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await api('POST', 'login', { username: u, password: p }); onLogin(); } catch (x) { setErr(x.message); } setBusy(false); };
  return <div className="login-wrap"><form className="login-card" onSubmit={submit}>
    <div className="brand" style={{ padding: '0 0 18px' }}><div className="brand-mark">A</div><div><strong style={{ color: 'var(--text)' }}>AssetDesk</strong><small>OFFICE INVENTORY</small></div></div>
    <h2>Sign in</h2><p>Use your admin or staff account.</p>
    <div className="form-group"><label>Username</label><input value={u} onChange={e => setU(e.target.value)} autoFocus autoComplete="username" /></div>
    <div className="form-group" style={{ marginTop: 12 }}><label>Password</label><input type="password" value={p} onChange={e => setP(e.target.value)} autoComplete="current-password" /></div>
    {err && <div className="login-err">{err}</div>}
    <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 16, padding: 11 }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form></div>;
}
