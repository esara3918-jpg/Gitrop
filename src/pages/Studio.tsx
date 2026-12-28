import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { channelVideos, deleteVideo, keywordsFor, publishVideo, updateVideo } from '../data';
import { useSession } from '../auth';
import { CATEGORIES, type Video, type Visibility } from '../types';
import { compact, State, useAsync, VideoCard } from '../ui';

const MAX_BYTES = 500 * 1024 * 1024;

/** Reads length and size from the chosen file and grabs a frame to use as the thumbnail. */
function inspect(file: File) {
  return new Promise<{ duration: number; portrait: boolean; frame: Blob }>((done, fail) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const giveUp = setTimeout(() => fail(new Error('This device could not read that video. Try an MP4 (H.264).')), 20000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onerror = () => { clearTimeout(giveUp); fail(new Error('That file does not play here. Use MP4 (H.264) for every device.')); };
    video.onloadeddata = () => { video.currentTime = Math.min(1, video.duration / 2); };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = video.videoWidth * scale;
      canvas.height = video.videoHeight * scale;
      canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((frame) => {
        clearTimeout(giveUp);
        URL.revokeObjectURL(url);
        if (frame) done({ duration: video.duration, portrait: video.videoHeight > video.videoWidth, frame });
        else fail(new Error('Could not make a thumbnail from that video.'));
      }, 'image/jpeg', 0.82);
    };
    video.src = url;
    video.load();
  });
}

function toVtt(text: string) {
  const body = text.replace(/\r/g, '');
  return body.startsWith('WEBVTT') ? body : 'WEBVTT\n\n' + body.replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2');
}
const tagList = (s: string) => [...new Set(s.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 15);

function Fields({ value, set }: {
  value: { title: string; description: string; category: string; tags: string; visibility: Visibility };
  set: (patch: Partial<{ title: string; description: string; category: string; tags: string; visibility: Visibility }>) => void;
}) {
  return (
    <>
      <label>Title<input required maxLength={100} value={value.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Description<textarea rows={5} maxLength={5000} value={value.description}
        placeholder="Timestamps like 1:30 become chapter links" onChange={(e) => set({ description: e.target.value })} /></label>
      <label>Category<select value={value.category} onChange={(e) => set({ category: e.target.value })}>
        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Tags, separated by commas<input value={value.tags} onChange={(e) => set({ tags: e.target.value })} /></label>
      <label>Who can see it<select value={value.visibility} onChange={(e) => set({ visibility: e.target.value as Visibility })}>
        <option value="public">Public</option><option value="unlisted">Unlisted (anyone with the link)</option>
        <option value="private">Private (only you)</option></select></label>
    </>
  );
}

export function Upload() {
  const { user, profile } = useSession();
  const navigate = useNavigate();
  const [file, setFile] = useState<File>();
  const [thumb, setThumb] = useState<File>();
  const [captions, setCaptions] = useState('');
  const [form, setForm] = useState({ title: '', description: '', category: CATEGORIES[0], tags: '', visibility: 'public' as Visibility });
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return setError('Choose a video file.');
    if (file.size > MAX_BYTES) return setError('Videos can be up to 500 MB.');
    if (!form.title.trim()) return setError('Add a title.');
    setError(''); setProgress(0);
    try {
      const info = await inspect(file);
      const id = await publishVideo(user!.uid, profile!.handle, {
        ...form, title: form.title.trim(), tags: tagList(form.tags), file, thumb: thumb ?? info.frame, captions,
        duration: info.duration, isClip: info.portrait && info.duration <= 180,
      }, setProgress);
      navigate(`/watch/${id}`);
    } catch (err) { setError((err as Error).message); setProgress(undefined); }
  };

  return (
    <form onSubmit={submit} className="stack form-page">
      <h1>Upload a video</h1>
      <label>Video file (up to 500 MB)<input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => {
        const f = e.target.files?.[0];
        setFile(f);
        if (f && !form.title) setForm((v) => ({ ...v, title: f.name.replace(/\.\w+$/, '').slice(0, 100) }));
      }} /></label>
      <Fields value={form} set={(patch) => setForm((v) => ({ ...v, ...patch }))} />
      <label>Thumbnail (optional)<input type="file" accept="image/*" onChange={(e) => setThumb(e.target.files?.[0])} /></label>
      <label>Captions, .vtt or .srt (optional)<input type="file" accept=".vtt,.srt" onChange={async (e) => {
        const f = e.target.files?.[0];
        if (f && f.size > 500_000) return setError('Caption files can be up to 500 KB.');
        setCaptions(f ? toVtt(await f.text()) : '');
      }} /></label>
      <p className="muted">Vertical videos up to 3 minutes also appear in Clips.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {progress !== undefined && <progress value={progress} max={1} />}
      <button className="primary" disabled={progress !== undefined}>
        {progress === undefined ? 'Publish' : `Uploading ${Math.round(progress * 100)}%`}
      </button>
    </form>
  );
}

export function Studio() {
  const { user } = useSession();
  const { data, loading, error, reload } = useAsync(() => channelVideos(user!.uid, true), []);
  const [editing, setEditing] = useState<Video>();
  const sum = (key: 'views' | 'likes') => (data ?? []).reduce((n, v) => n + v[key], 0);
  return (
    <>
      <h1>Workshop</h1>
      <div className="stats">
        {[['Videos', data?.length ?? 0], ['Views', sum('views')], ['Likes', sum('likes')]].map(([label, n]) => (
          <div key={label} className="panel"><span className="muted">{label}</span><strong>{compact(n as number)}</strong></div>
        ))}
      </div>
      {editing && <Editor video={editing} onDone={() => { setEditing(undefined); reload(); }} />}
      <State loading={loading && !data} error={error} empty={data?.length === 0 && 'You have not uploaded anything yet.'}>
        {data?.map((v) => (
          <VideoCard key={v.id} video={v} row actions={
            <div className="toolbar small">
              <button onClick={() => { setEditing(v); window.scrollTo(0, 0); }}>Edit</button>
              <button onClick={() => { if (confirm(`Delete "${v.title}" for good?`)) void deleteVideo(v).then(reload, (e) => alert(e.message)); }}>Delete</button>
              <span className="muted">👍 {v.likes} · 👎 {v.dislikes}</span>
            </div>
          } />
        ))}
      </State>
    </>
  );
}

function Editor({ video, onDone }: { video: Video; onDone: () => void }) {
  const { profile } = useSession();
  const [form, setForm] = useState({
    title: video.title, description: video.description, category: video.category,
    tags: video.tags.join(', '), visibility: video.visibility,
  });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const tags = tagList(form.tags);
    await updateVideo(video.id, { ...form, tags, keywords: keywordsFor(form.title, tags.join(' '), profile!.handle) });
    onDone();
  };
  return (
    <form onSubmit={save} className="stack panel">
      <Fields value={form} set={(patch) => setForm((v) => ({ ...v, ...patch }))} />
      <div className="toolbar"><button className="primary">Save</button><button type="button" onClick={onDone}>Cancel</button></div>
    </form>
  );
}
