import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  deleteVideo, dismissReport, getSettings, getVideo, HANDLE_RE, notifications, reports, saveProfile, saveSettings, uploadFile,
} from '../data';
import { authMessage, deleteAccount, logOut, useSession } from '../auth';
import { ago, Avatar, forgetProfile, State, useAsync, useProfile } from '../ui';
import type { Note, Report } from '../types';

export function Settings() {
  const { user, profile, blocked, block, refresh } = useSession();
  const navigate = useNavigate();
  const p = profile!;
  const [form, setForm] = useState({ name: p.name, handle: p.handle, bio: p.bio, photoURL: p.photoURL, bannerURL: p.bannerURL });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const [password, setPassword] = useState('');
  const usesPassword = user!.providerData.some((d) => d.providerId === 'password');

  const image = async (file: File | undefined, kind: 'avatar' | 'banner') => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setMessage('Images can be up to 5 MB.');
    setBusy(true);
    try {
      const url = await uploadFile(`users/${user!.uid}/${kind}`, file);
      setForm((f) => ({ ...f, [kind === 'avatar' ? 'photoURL' : 'bannerURL']: url }));
      setMessage('Image uploaded. Press Save to use it.');
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !HANDLE_RE.test(form.handle)) return setMessage('Enter a name and a valid username (3–20: a–z, 0–9, _ or .).');
    setBusy(true);
    try {
      await saveProfile(user!.uid, { ...form, name: form.name.trim() });
      forgetProfile(user!.uid);
      await refresh();
      setMessage('Saved.');
    } catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  };
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch { /* storage can be unavailable */ }
    setTheme(next);
  };
  const remove = async () => {
    if (!confirm('Delete your account, videos, comments and playlists for good?')) return;
    setBusy(true);
    try { await deleteAccount(password); navigate('/'); }
    catch (e) { setMessage(authMessage(e)); setBusy(false); }
  };

  return (
    <div className="form-page">
      <h1>Your account</h1>
      <div className="toolbar">
        <Link className="button" to={`/@${p.handle}`}>Your channel</Link>
        <Link className="button" to="/studio">Workshop</Link>
        <button onClick={flip}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
        <button onClick={() => void logOut().then(() => navigate('/'))}>Sign out</button>
      </div>
      <form onSubmit={save} className="stack panel">
        <div className="person"><Avatar profile={{ ...p, ...form }} size={72} /><span className="muted">{user!.email}</span></div>
        <label>Profile picture<input type="file" accept="image/*" onChange={(e) => void image(e.target.files?.[0], 'avatar')} /></label>
        <label>Channel banner<input type="file" accept="image/*" onChange={(e) => void image(e.target.files?.[0], 'banner')} /></label>
        <label>Profile name<input value={form.name} maxLength={50} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Username<span className="at"><span>@</span><input value={form.handle} maxLength={20} autoCapitalize="none"
          onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase().replace(/^@/, '') })} /></span></label>
        <label>About you<textarea rows={4} maxLength={1000} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></label>
        <button className="primary" disabled={busy}>Save</button>
      </form>
      {message && <p role="status" className="notice">{message}</p>}

      {blocked.size > 0 && (
        <div className="panel">
          <h2>Blocked channels</h2>
          {[...blocked].map((id) => <Blocked key={id} uid={id} unblock={() => void block(id, false)} />)}
        </div>
      )}

      <div className="panel stack">
        <h2>Delete account</h2>
        {usesPassword
          ? <label>Confirm your password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          : <p className="muted">You will be asked to sign in with Google again to confirm.</p>}
        <button className="danger" disabled={busy || (usesPassword && !password)} onClick={() => void remove()}>Delete my account</button>
      </div>
      <p className="muted"><Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link></p>
    </div>
  );
}

function Blocked({ uid, unblock }: { uid: string; unblock: () => void }) {
  const p = useProfile(uid);
  return <div className="toolbar spread"><span>@{p?.handle ?? 'deleted account'}</span><button onClick={unblock}>Unblock</button></div>;
}

export function Notifications() {
  const { user, blocked } = useSession();
  const { data, loading, error } = useAsync(async () => {
    const [items, settings] = await Promise.all([notifications(user!.uid), getSettings(user!.uid)]);
    await saveSettings(user!.uid, { seenAt: Date.now() });
    return { items, seenAt: settings.seenAt ?? 0 };
  }, [user?.uid]);
  const items = data?.items.filter((n) => !blocked.has(n.fromUid)) ?? [];
  return (
    <>
      <h1>Notifications</h1>
      <State loading={loading} error={error} empty={!items.length && 'Nothing new. Comments and new followers show up here.'}>
        {items.map((n) => <NoteRow key={n.id} note={n} fresh={(n.createdAt?.toMillis() ?? 0) > data!.seenAt} />)}
      </State>
    </>
  );
}

function NoteRow({ note, fresh }: { note: Note; fresh: boolean }) {
  const from = useProfile(note.fromUid);
  return (
    <Link to={note.type === 'comment' ? `/watch/${note.videoId}` : `/@${from?.handle ?? ''}`} className={fresh ? 'panel person fresh' : 'panel person'}>
      <Avatar profile={from} />
      <span>
        <strong>@{from?.handle}</strong> {note.type === 'comment' ? `commented: ${note.text}` : 'started following you'}
        <span className="muted">{ago(note.createdAt)}</span>
      </span>
    </Link>
  );
}

export function Admin() {
  const { admin } = useSession();
  const { data, loading, error, reload } = useAsync(() => (admin ? reports() : Promise.resolve([])), [admin]);
  if (!admin) return <p className="notice">Moderators only.</p>;
  return (
    <>
      <h1>Reports</h1>
      <State loading={loading} error={error} empty={data?.length === 0 && 'No open reports.'}>
        {data?.map((r) => <ReportRow key={r.id} item={r} reload={reload} />)}
      </State>
    </>
  );
}

function ReportRow({ item, reload }: { item: Report; reload: () => void }) {
  const remove = async () => {
    if (!confirm('Remove this video?')) return;
    const video = await getVideo(item.videoId);
    if (video) await deleteVideo(video);
    await dismissReport(item.id);
    reload();
  };
  return (
    <div className="panel">
      <p>{item.reason}</p>
      <div className="toolbar small">
        <Link className="button" to={`/watch/${item.videoId}`}>Open video</Link>
        <button onClick={() => void dismissReport(item.id).then(reload)}>Dismiss</button>
        <button className="danger" onClick={() => void remove()}>Remove video</button>
      </div>
    </div>
  );
}

export function Legal({ page }: { page: 'terms' | 'privacy' }) {
  return (
    <div className="form-page">
      <h1>{page === 'terms' ? 'Terms of use' : 'Privacy policy'}</h1>
      <p className="notice">Starter text. The site owner must review it and add a contact address before launch.</p>
      {page === 'terms' ? <>
        <p>Upload only videos you made or have permission to share. No illegal, hateful, sexual, violent or harassing content, and no spam.</p>
        <p>Reported content may be removed and accounts that break these rules may be closed. You keep ownership of what you upload and allow git rop to store and show it.</p>
      </> : <>
        <p>git rop stores your email address, profile name, username, pictures, videos, comments, playlists, watch history and reactions, using Google Firebase.</p>
        <p>Profiles, public videos and comments are visible to anyone. Your history and private videos are visible only to you (private videos also to moderators).</p>
        <p>You can delete your account and its content at any time from the account page.</p>
      </>}
    </div>
  );
}
