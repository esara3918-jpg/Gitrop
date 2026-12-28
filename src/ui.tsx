import { useCallback, useEffect, useState, type DependencyList, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getProfile, setFollow, followingIds } from './data';
import { useSession } from './auth';
import { publicUrl } from './firebase';
import type { Profile, Video } from './types';

export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (e) => alive && setState({ error: (e as Error).message, loading: false }),
    );
    return () => { alive = false; };
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

export function State({ loading, error, empty, children }: {
  loading: boolean; error?: string; empty?: string | false; children: ReactNode;
}) {
  if (error) return <p className="notice error">{error}</p>;
  if (loading) return <p className="notice">Loading…</p>;
  if (empty) return <p className="notice">{empty}</p>;
  return <>{children}</>;
}

export const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact' }).format(n);
export const followersLabel = (n: number) => `${compact(n)} follower${n === 1 ? '' : 's'}`;
export function ago(t?: { toMillis(): number } | null) {
  if (!t) return 'just now';
  const s = (Date.now() - t.toMillis()) / 1000;
  const steps: [number, string][] = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [size, unit] of steps) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${n} ${unit}${n > 1 ? 's' : ''} ago`;
  }
  return 'just now';
}
export const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(sec).padStart(2, '0');
};

const profileCache = new Map<string, Promise<Profile | null>>();
export const forgetProfile = (uid: string) => profileCache.delete(uid);
export function useProfile(uid: string) {
  const [p, setP] = useState<Profile | null>(null);
  useEffect(() => {
    let alive = true;
    if (!profileCache.has(uid)) {
      profileCache.set(uid, getProfile(uid).catch(() => { profileCache.delete(uid); return null; }));
    }
    profileCache.get(uid)!.then((v) => alive && setP(v));
    return () => { alive = false; };
  }, [uid]);
  return p;
}

export function Avatar({ profile, size = 36 }: { profile: Profile | null | undefined; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.45 };
  return profile?.photoURL
    ? <img className="avatar" style={style} src={profile.photoURL} alt="" />
    : <span className="avatar" style={style}>{(profile?.name ?? '?').charAt(0).toUpperCase()}</span>;
}

export function VideoCard({ video, row, actions }: { video: Video; row?: boolean; actions?: ReactNode }) {
  const owner = useProfile(video.ownerId);
  const watch = `/watch/${video.id}`;
  return (
    <article className={row ? 'card row' : 'card'}>
      <Link to={watch} className="thumb">
        <img src={video.thumbURL} alt="" loading="lazy" />
        <span className="length">{clock(video.duration)}</span>
      </Link>
      <div className="card-info">
        {!row && <Link to={`/@${owner?.handle ?? ''}`} aria-label={owner?.name}><Avatar profile={owner} /></Link>}
        <div>
          <Link to={watch} className="card-title">{video.title}</Link>
          <Link to={`/@${owner?.handle ?? ''}`} className="muted">{owner?.name}</Link>
          <div className="muted">
            {compact(video.views)} views · {ago(video.createdAt)}
            {video.visibility !== 'public' && ` · ${video.visibility}`}
          </div>
          {actions}
        </div>
      </div>
    </article>
  );
}

export function Grid({ videos }: { videos: Video[] }) {
  const { blocked } = useSession();
  return <div className="grid">{videos.filter((v) => !blocked.has(v.ownerId)).map((v) => <VideoCard key={v.id} video={v} />)}</div>;
}

/** Sends signed-out visitors (or people without a @username yet) to the right screen. */
export function useGate() {
  const { user, profile } = useSession();
  const navigate = useNavigate();
  return () => {
    if (user && profile) return true;
    navigate(user ? '/welcome' : '/signin');
    return false;
  };
}

export function FollowButton({ channelId, onChange }: { channelId: string; onChange?: (delta: number) => void }) {
  const { user } = useSession();
  const gate = useGate();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setOn(false);
    if (user) followingIds(user.uid).then((ids) => setOn(ids.includes(channelId)));
  }, [user, channelId]);
  if (user?.uid === channelId) return null;
  const toggle = async () => {
    if (!gate()) return;
    setBusy(true);
    try {
      await setFollow(channelId, user!.uid, !on);
      setOn(!on);
      forgetProfile(channelId);
      onChange?.(on ? -1 : 1);
    } finally { setBusy(false); }
  };
  return <button className={on ? '' : 'primary'} disabled={busy} onClick={toggle}>{on ? 'Following' : 'Follow'}</button>;
}

export async function share(path: string, title: string) {
  const url = publicUrl(path);
  if (navigator.share) await navigator.share({ title, url }).catch(() => {});
  else {
    await navigator.clipboard.writeText(url);
    alert('Link copied');
  }
}
