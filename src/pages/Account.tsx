import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { authMessage, logOut, resetPassword, signInEmail, signInGoogle, signUpEmail, useSession } from '../auth';
import { HANDLE_RE, saveProfile } from '../data';

export function SignIn() {
  const { user, loading } = useSession();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  if (!loading && user) return <Navigate to="/" replace />;

  const run = async (work: () => Promise<unknown>) => {
    setError(''); setInfo(''); setBusy(true);
    try { await work(); } catch (e) { setError(authMessage(e)); }
    setBusy(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => (mode === 'in' ? signInEmail : signUpEmail)(email.trim(), password));
  };
  const forgot = () => run(async () => {
    if (!email.trim()) throw new Error('Type your email first, then press "Forgot password?".');
    await resetPassword(email.trim());
    setInfo('If an account uses that email, a reset link is on its way.');
  });

  return (
    <div className="center-card">
      <h1>{mode === 'in' ? 'Sign in to git rop' : 'Create your account'}</h1>
      <button onClick={() => void run(signInGoogle)} disabled={busy}>Sign in with Google</button>
      <div className="divider">or use email</div>
      <form onSubmit={submit} className="stack">
        <label>Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" required minLength={6} value={password}
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p role="status">{info}</p>}
        <button className="primary" disabled={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      {mode === 'in' && <button className="link" onClick={() => void forgot()}>Forgot password?</button>}
      <button className="link" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(''); }}>
        {mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
      </button>
      <p className="muted">By continuing you accept the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.</p>
    </div>
  );
}

export function Welcome() {
  const { user, profile, loading, refresh } = useSession();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (loading) return <p className="notice">Loading…</p>;
  if (!user) return <Navigate to="/signin" replace />;
  if (profile) return <Navigate to="/" replace />;
  const shownName = name || user.displayName || '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shownName.trim()) return setError('Enter a profile name.');
    if (!HANDLE_RE.test(handle)) return setError('Usernames are 3–20 characters: a–z, 0–9, "_" or ".", starting with a letter or number.');
    setBusy(true);
    try {
      await saveProfile(user.uid, { handle, name: shownName.trim().slice(0, 50), bio: '', photoURL: user.photoURL ?? '', bannerURL: '' });
      await refresh();
      navigate('/', { replace: true });
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return (
    <div className="center-card">
      <h1>Set up your profile</h1>
      <form onSubmit={submit} className="stack">
        <label>Profile name<input value={shownName} maxLength={50} onChange={(e) => setName(e.target.value)} /></label>
        <label>Username
          <span className="at"><span>@</span>
            <input value={handle} maxLength={20} autoCapitalize="none" autoCorrect="off"
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/^@/, ''))} />
          </span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Continue</button>
      </form>
      <button className="link" onClick={() => void logOut()}>Use a different account</button>
    </div>
  );
}
