import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  clearList, createPlaylist, deletePlaylist, getPlaylist, getSettings, listIds, playlistsOf, removeFromList,
  saveSettings, setInPlaylist, updatePlaylist, videosByIds, type ListName,
} from '../data';
import { useSession } from '../auth';
import type { Visibility as Privacy } from '../types';
import { State, useAsync, useProfile, VideoCard } from '../ui';

const TABS: [ListName | 'playlists', string][] = [['history', 'History'], ['later', 'Watch later'], ['liked', 'Liked'], ['playlists', 'Playlists']];

export function Library() {
  const [tab, setTab] = useState<ListName | 'playlists'>('history');
  return (
    <>
      <h1>Library</h1>
      <div className="chips">{TABS.map(([id, label]) => <button key={id} className={id === tab ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>
      {tab === 'playlists' ? <Playlists /> : <SavedList key={tab} name={tab} />}
    </>
  );
}

function SavedList({ name }: { name: ListName }) {
  const { user } = useSession();
  const uid = user!.uid;
  const { data, loading, error, reload } = useAsync(async () => videosByIds(await listIds(uid, name)), [uid, name]);
  const settings = useAsync(() => getSettings(uid), [uid]);
  return (
    <>
      {name === 'history' && (
        <div className="toolbar">
          <button onClick={() => { if (confirm('Clear your watch history?')) void clearList(uid, 'history').then(reload); }}>Clear history</button>
          <button onClick={() => void saveSettings(uid, { historyPaused: !settings.data?.historyPaused }).then(settings.reload)}>
            {settings.data?.historyPaused ? 'Resume history' : 'Pause history'}
          </button>
        </div>
      )}
      <State loading={loading && !data} error={error} empty={data?.length === 0 && 'Nothing here yet.'}>
        {data?.map((v) => (
          <VideoCard key={v.id} video={v} row actions={name === 'liked' ? undefined :
            <button className="link" onClick={() => void removeFromList(uid, name, v.id).then(reload)}>Remove</button>} />
        ))}
      </State>
    </>
  );
}

function Playlists() {
  const { user } = useSession();
  const { data, loading, error, reload } = useAsync(() => playlistsOf(user!.uid, true), []);
  const [title, setTitle] = useState('');
  return (
    <>
      <form className="toolbar composer" onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) void createPlaylist(user!.uid, title.trim(), 'private').then(() => { setTitle(''); reload(); });
      }}>
        <input value={title} maxLength={100} placeholder="New playlist name" onChange={(e) => setTitle(e.target.value)} />
        <button>Create</button>
      </form>
      <State loading={loading && !data} error={error} empty={data?.length === 0 && 'No playlists yet.'}>
        {data?.map((p) => (
          <Link key={p.id} to={`/playlist/${p.id}`} className="panel block">
            <strong>{p.title}</strong> <span className="muted">{p.videoIds.length} videos · {p.visibility}</span>
          </Link>
        ))}
      </State>
    </>
  );
}

export function PlaylistPage() {
  const { id = '' } = useParams();
  const { user } = useSession();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(async () => {
    const list = await getPlaylist(id);
    return list ? { list, videos: await videosByIds(list.videoIds) } : null;
  }, [id, user?.uid]);
  const owner = useProfile(data?.list.ownerId ?? user?.uid ?? '-');
  const own = user?.uid === data?.list.ownerId;
  return (
    <State loading={loading && !data} error={error} empty={!data && 'This playlist is private or no longer exists.'}>
      {data && <>
        <h1>{data.list.title}</h1>
        <p className="muted">by <Link to={`/@${owner?.handle ?? ''}`}>@{owner?.handle}</Link> · {data.videos.length} videos · {data.list.visibility}</p>
        <div className="toolbar">
          {data.videos[0] && <Link className="button primary" to={`/watch/${data.videos[0].id}?list=${id}`}>Play all</Link>}
          {own && <button onClick={() => { if (confirm('Delete this playlist?')) void deletePlaylist(id).then(() => navigate('/library')); }}>Delete playlist</button>}
        </div>
        {own && <Visibility id={id} value={data.list.visibility} onChange={reload} />}
        {data.videos.map((v) => (
          <VideoCard key={v.id} video={v} row actions={own ?
            <button className="link" onClick={() => void setInPlaylist(id, v.id, false).then(reload)}>Remove</button> : undefined} />
        ))}
      </>}
    </State>
  );
}

function Visibility({ id, value, onChange }: { id: string; value: string; onChange: () => void }) {
  return (
    <label className="inline-field">Who can see it
      <select value={value} onChange={(e) => void updatePlaylist(id, e.target.value as Privacy).then(onChange)}>
        <option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option>
      </select>
    </label>
  );
}
