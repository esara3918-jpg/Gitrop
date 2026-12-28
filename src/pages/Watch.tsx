import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  addLater, countView, createPlaylist, getCaptions, getPlaylist, getProgress, getReaction, getSettings, getVideo,
  latestVideos, playlistsOf, react, report, saveProgress, setInPlaylist, videosByIds,
} from '../data';
import { useSession } from '../auth';
import type { Video } from '../types';
import { ago, Avatar, clock, compact, FollowButton, followersLabel, share, State, useAsync, useGate, useProfile, VideoCard } from '../ui';
import Comments from './Comments';

export default function Watch() {
  const { id = '' } = useParams();
  const { data, loading, error } = useAsync(() => getVideo(id), [id]);
  if (data && data.id !== id) return <p className="notice">Loading…</p>;
  return (
    <State loading={loading && !data} error={error} empty={!data && 'This video is private or no longer exists.'}>
      {data && <Player key={data.id} video={data} />}
    </State>
  );
}

/** Turns "1:23" timestamps and links in a description into clickable parts. */
function rich(text: string, seek: (s: number) => void): ReactNode[] {
  return text.split(/(https?:\/\/\S+|\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b)/g).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('http')) return <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a>;
    const seconds = part.split(':').reduce((t, n) => t * 60 + Number(n), 0);
    return <button key={i} className="link inline" onClick={() => seek(seconds)}>{part}</button>;
  });
}

function Player({ video }: { video: Video }) {
  const { user, blocked, block } = useSession();
  const gate = useGate();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const listId = params.get('list');
  const player = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);
  const lastSaved = useRef(0);
  const paused = useRef(true);
  const owner = useProfile(video.ownerId);
  const [followers, setFollowers] = useState(0);
  const [mine, setMine] = useState(0);
  const [totals, setTotals] = useState({ likes: video.likes, dislikes: video.dislikes });
  const [wide, setWide] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [autoplay, setAutoplay] = useState(true);
  const [captions, setCaptions] = useState('');
  const [saving, setSaving] = useState(false);

  const playlist = useAsync(async () => {
    const list = listId ? await getPlaylist(listId) : null;
    return list ? { list, videos: await videosByIds(list.videoIds) } : null;
  }, [listId]);

  const related = useAsync(async () => {
    const [same, all] = await Promise.all([latestVideos(video.category, 20), latestVideos(undefined, 20)]);
    return [...new Map([...same, ...all].map((v) => [v.id, v])).values()].filter((v) => v.id !== video.id);
  }, [video.id]);
  const upNext = (related.data ?? []).filter((v) => !blocked.has(v.ownerId));

  useEffect(() => { setFollowers(owner?.subscriberCount ?? 0); }, [owner]);

  useEffect(() => {
    if (!user) return;
    getReaction(video.id, user.uid).then(setMine);
    getSettings(user.uid).then((s) => {
      paused.current = Boolean(s.historyPaused);
      if (paused.current) return;
      getProgress(user.uid, video.id).then((p) => {
        const el = player.current;
        if (el && el.currentTime < 1 && p > 5 && p < video.duration - 10) el.currentTime = p;
        void saveProgress(user.uid, video.id, p);
      });
    });
  }, [user, video.id, video.duration]);

  useEffect(() => {
    if (!video.hasCaptions) return;
    let url = '';
    getCaptions(video.id).then((vtt) => {
      if (vtt) setCaptions((url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }))));
    });
    return () => URL.revokeObjectURL(url);
  }, [video.id, video.hasCaptions]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const el = player.current;
      if (!el || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'k' || e.key === ' ') { e.preventDefault(); if (el.paused) void el.play(); else el.pause(); }
      else if (e.key === 'j') el.currentTime -= 10;
      else if (e.key === 'l') el.currentTime += 10;
      else if (e.key === 'm') el.muted = !el.muted;
      else if (e.key === 't') setWide((w) => !w);
      else if (e.key === 'f') void el.requestFullscreen?.();
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, []);

  const onTime = () => {
    const el = player.current!;
    // A view counts after 10 seconds of playback, or half of a shorter video.
    if (user && !counted.current && el.currentTime > Math.min(10, el.duration / 2)) {
      counted.current = true;
      void countView(video.id, user.uid);
    }
    if (user && !paused.current && Math.abs(el.currentTime - lastSaved.current) > 10) {
      lastSaved.current = el.currentTime;
      void saveProgress(user.uid, video.id, el.currentTime);
    }
  };

  const onEnded = () => {
    const queue = playlist.data?.videos ?? [];
    const next = queue[queue.findIndex((v) => v.id === video.id) + 1];
    if (next) navigate(`/watch/${next.id}?list=${listId}`);
    else if (autoplay && !listId && upNext[0]) navigate(`/watch/${upNext[0].id}`);
  };

  const rate = async (value: 1 | -1) => {
    if (!gate()) return;
    const next = mine === value ? 0 : value;
    await react(video.id, user!.uid, next);
    setTotals((t) => ({
      likes: t.likes + Number(next === 1) - Number(mine === 1),
      dislikes: t.dislikes + Number(next === -1) - Number(mine === -1),
    }));
    setMine(next);
  };

  const flag = async () => {
    if (!gate()) return;
    const reason = prompt('What is wrong with this video?')?.trim();
    if (!reason) return;
    await report(user!.uid, video.id, reason.slice(0, 500));
    alert('Thanks. A moderator will review it.');
  };

  return (
    <div className={wide ? 'watch wide' : 'watch'}>
      <div>
        <video ref={player} src={video.videoURL} poster={video.thumbURL} controls autoPlay playsInline
          onTimeUpdate={onTime} onEnded={onEnded} onLoadedMetadata={(e) => { e.currentTarget.playbackRate = speed; }}>
          {captions && <track kind="subtitles" src={captions} label="Captions" default />}
        </video>
        <div className="toolbar">
          <label className="inline-field">Speed
            <select value={speed} onChange={(e) => { setSpeed(+e.target.value); player.current!.playbackRate = +e.target.value; }}>
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
          </label>
          <button onClick={() => setWide(!wide)}>{wide ? 'Default view' : 'Theater'}</button>
          {document.pictureInPictureEnabled && <button onClick={() => void player.current!.requestPictureInPicture()}>Mini player</button>}
          <label className="inline-field"><input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} /> Autoplay</label>
        </div>

        <h1>{video.title}</h1>
        <div className="toolbar spread">
          <div className="person">
            <Link to={`/@${owner?.handle ?? ''}`}><Avatar profile={owner} size={44} /></Link>
            <Link to={`/@${owner?.handle ?? ''}`}>
              <strong>{owner?.name}</strong>
              <span className="muted">@{owner?.handle} · {followersLabel(followers)}</span>
            </Link>
            <FollowButton channelId={video.ownerId} onChange={(d) => setFollowers((n) => n + d)} />
          </div>
          <div className="toolbar">
            <button className={mine === 1 ? 'on' : ''} aria-pressed={mine === 1} onClick={() => void rate(1)}>👍 {compact(totals.likes)}</button>
            <button className={mine === -1 ? 'on' : ''} aria-pressed={mine === -1} aria-label="Dislike" onClick={() => void rate(-1)}>👎</button>
            <button onClick={() => void share(`/watch/${video.id}`, video.title)}>Share</button>
            <button onClick={() => gate() && setSaving(true)}>Save</button>
            <button onClick={() => void flag()}>Report</button>
            {user && user.uid !== video.ownerId && (
              <button onClick={() => { if (confirm(`Hide everything from ${owner?.name}?`)) void block(video.ownerId, true).then(() => navigate('/')); }}>Block</button>
            )}
          </div>
        </div>

        {saving && <SaveDialog videoId={video.id} onClose={() => setSaving(false)} />}

        <div className="panel">
          <strong>{compact(video.views)} views · {ago(video.createdAt)} · {video.category}</strong>
          <p className="pre">{rich(video.description, (s) => { player.current!.currentTime = s; void player.current!.play(); })}</p>
          {video.tags.map((t) => <Link key={t} to={`/search?q=${encodeURIComponent(t)}`} className="tag">#{t}</Link>)}
        </div>
        <Comments video={video} />
      </div>

      <aside>
        {playlist.data && (
          <div className="panel">
            <Link to={`/playlist/${playlist.data.list.id}`}><strong>{playlist.data.list.title}</strong></Link>
            {playlist.data.videos.map((v, i) => (
              <Link key={v.id} to={`/watch/${v.id}?list=${listId}`} className={v.id === video.id ? 'queue on' : 'queue'}>
                {i + 1}. {v.title} <span className="muted">{clock(v.duration)}</span>
              </Link>
            ))}
          </div>
        )}
        <h2>Up next</h2>
        {upNext.map((v) => <VideoCard key={v.id} video={v} row />)}
      </aside>
    </div>
  );
}

function SaveDialog({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  const { user } = useSession();
  const { data, loading, error, reload } = useAsync(() => playlistsOf(user!.uid, true), []);
  const [title, setTitle] = useState('');
  return (
    <div className="panel" role="dialog" aria-label="Save video">
      <div className="toolbar spread"><strong>Save to…</strong><button onClick={onClose}>Done</button></div>
      <button onClick={() => void addLater(user!.uid, videoId).then(onClose)}>Watch later</button>
      <State loading={loading && !data} error={error}>
        {data?.map((p) => (
          <label key={p.id} className="inline-field">
            <input type="checkbox" checked={p.videoIds.includes(videoId)}
              onChange={(e) => void setInPlaylist(p.id, videoId, e.target.checked).then(reload)} />
            {p.title} <span className="muted">({p.visibility})</span>
          </label>
        ))}
      </State>
      <form className="toolbar" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        void createPlaylist(user!.uid, title.trim().slice(0, 100), 'private', [videoId]).then(() => { setTitle(''); reload(); });
      }}>
        <input value={title} maxLength={100} placeholder="New playlist name" onChange={(e) => setTitle(e.target.value)} />
        <button>Create</button>
      </form>
    </div>
  );
}
