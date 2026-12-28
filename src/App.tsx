import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { App as NativeApp } from '@capacitor/app';
import { useSession } from './auth';
import { native } from './firebase';
import { Avatar } from './ui';
import { Home, Trending, Following, Search } from './pages/Feeds';
import Watch from './pages/Watch';
import Clips from './pages/Clips';
import Channel from './pages/Channel';
import { SignIn, Welcome } from './pages/Account';
import { Upload, Studio } from './pages/Studio';
import { Library, PlaylistPage } from './pages/Library';
import { Settings, Notifications, Admin, Legal } from './pages/More';

/** Pages that need a signed-in person with a @username. */
function Private({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useSession();
  if (loading) return <p className="notice">Loading…</p>;
  if (!user) return <Navigate to="/signin" replace />;
  if (!profile) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}

/** /@name addresses; anything else is a missing page. */
function HandleRoute() {
  const { at = '' } = useParams();
  if (!at.startsWith('@')) return <p className="notice">Page not found. <Link to="/">Go home</Link></p>;
  return <Channel key={at} handle={at.slice(1)} />;
}

export default function App() {
  const { user, profile, admin, loading } = useSession();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [term, setTerm] = useState('');

  useEffect(() => { setTerm(new URLSearchParams(search).get('q') ?? ''); window.scrollTo(0, 0); }, [pathname, search]);

  // Android hardware back button: go back in the app, and leave only from the first screen.
  useEffect(() => {
    if (!native) return;
    const handle = NativeApp.addListener('backButton', ({ canGoBack }) =>
      canGoBack ? history.back() : void NativeApp.exitApp());
    return () => { void handle.then((h) => h.remove()); };
  }, []);

  // A first-time Google or email user picks a @username before anything else.
  useEffect(() => {
    if (!loading && user && !profile && !['/welcome', '/terms', '/privacy'].includes(pathname)) navigate('/welcome');
  }, [loading, user, profile, pathname, navigate]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (term.trim()) navigate(`/search?q=${encodeURIComponent(term.trim())}`);
  };

  const links: [string, string, string][] = [
    ['/', 'Home', '⌂'], ['/clips', 'Clips', '▮'], ['/following', 'Following', '★'],
    ['/trending', 'Trending', '↗'], ['/library', 'Library', '≡'],
  ];

  return (
    <>
      <header>
        <Link to="/" className="brand"><img src="./logo.svg" alt="" width="30" height="30" /><span>git rop</span></Link>
        <form onSubmit={submit} role="search">
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search videos or @people" aria-label="Search" />
          <button aria-label="Search">⌕</button>
        </form>
        {profile ? (
          <nav className="account">
            <Link to="/upload" className="button" aria-label="Upload">＋</Link>
            <Link to="/notifications" className="button" aria-label="Notifications">🔔</Link>
            <Link to="/settings" aria-label="Your account"><Avatar profile={profile} size={32} /></Link>
          </nav>
        ) : <Link to="/signin" className="button primary">Sign in</Link>}
      </header>

      <nav className="side">
        {links.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end><span aria-hidden="true">{icon}</span>{label}</NavLink>
        ))}
        {profile && <>
          <NavLink to={`/@${profile.handle}`} className="extra"><span aria-hidden="true">◉</span>Your channel</NavLink>
          <NavLink to="/studio" className="extra"><span aria-hidden="true">⚒</span>Workshop</NavLink>
        </>}
        {admin && <NavLink to="/admin" className="extra"><span aria-hidden="true">⚑</span>Reports</NavLink>}
      </nav>

      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/trending" element={<Trending />} />
          <Route path="/following" element={<Private><Following /></Private>} />
          <Route path="/search" element={<Search />} />
          <Route path="/clips" element={<Clips />} />
          <Route path="/watch/:id" element={<Watch />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/upload" element={<Private><Upload /></Private>} />
          <Route path="/studio" element={<Private><Studio /></Private>} />
          <Route path="/library" element={<Private><Library /></Private>} />
          <Route path="/playlist/:id" element={<PlaylistPage />} />
          <Route path="/settings" element={<Private><Settings /></Private>} />
          <Route path="/notifications" element={<Private><Notifications /></Private>} />
          <Route path="/admin" element={<Private><Admin /></Private>} />
          <Route path="/terms" element={<Legal page="terms" />} />
          <Route path="/privacy" element={<Legal page="privacy" />} />
          <Route path="/:at" element={<HandleRoute />} />
        </Routes>
      </main>
    </>
  );
}
