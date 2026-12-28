import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { addComment, comments, deleteComment, editComment, likeComment, updateVideo } from '../data';
import { useSession } from '../auth';
import type { Comment, Video } from '../types';
import { ago, Avatar, State, useAsync, useGate, useProfile } from '../ui';

function Composer({ onSend, placeholder }: { onSend: (text: string) => Promise<void>; placeholder: string }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const gate = useGate();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !gate()) return;
    setBusy(true); setError('');
    try { await onSend(text.trim()); setText(''); } catch { setError('Could not post this comment.'); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="toolbar composer">
      <input value={text} maxLength={2000} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)} />
      <button disabled={busy || !text.trim()}>Post</button>
      {error && <span className="error">{error}</span>}
    </form>
  );
}

export default function Comments({ video }: { video: Video }) {
  const { user, blocked } = useSession();
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [pinned, setPinned] = useState(video.pinnedCommentId);
  const { data, loading, error, reload } = useAsync(() => comments(video.id), [video.id]);
  const visible = (data ?? []).filter((c) => !blocked.has(c.authorId));
  const top = visible.filter((c) => !c.parentId);
  if (sort === 'top') top.sort((a, b) => b.likedBy.length - a.likedBy.length);
  top.sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned));

  const pin = async (id: string) => {
    const next = pinned === id ? '' : id;
    await updateVideo(video.id, { pinnedCommentId: next });
    setPinned(next);
  };
  const item = (c: Comment) => (
    <Item key={c.id} comment={c} video={video} reload={reload} pinned={c.id === pinned}
      onPin={user?.uid === video.ownerId && !c.parentId ? () => void pin(c.id) : undefined}>
      {!c.parentId && visible.filter((r) => r.parentId === c.id).reverse().map(item)}
    </Item>
  );

  return (
    <section>
      <div className="toolbar spread">
        <h2>{visible.length} comments</h2>
        <button onClick={() => setSort(sort === 'top' ? 'new' : 'top')}>Sorted by: {sort === 'top' ? 'Top' : 'Newest'}</button>
      </div>
      <Composer placeholder="Add a comment" onSend={async (t) => { await addComment(video, user!.uid, t); reload(); }} />
      <State loading={loading && !data} error={error}>{top.map(item)}</State>
    </section>
  );
}

function Item({ comment, video, reload, pinned, onPin, children }: {
  comment: Comment; video: Video; reload: () => void; pinned: boolean; onPin?: () => void; children?: React.ReactNode;
}) {
  const { user } = useSession();
  const gate = useGate();
  const author = useProfile(comment.authorId);
  const [replying, setReplying] = useState(false);
  const liked = Boolean(user && comment.likedBy.includes(user.uid));
  const own = user?.uid === comment.authorId;
  return (
    <div className="comment">
      <Avatar profile={author} size={comment.parentId ? 28 : 36} />
      <div>
        {pinned && <div className="muted">📌 Pinned by the channel</div>}
        <Link to={`/@${author?.handle ?? ''}`}><strong>@{author?.handle}</strong></Link>
        {comment.authorId === video.ownerId && <span className="tag">creator</span>}
        <span className="muted"> {ago(comment.createdAt)}{comment.edited && ' (edited)'}</span>
        <p className="pre">{comment.text}</p>
        <div className="toolbar small">
          <button className={liked ? 'on' : ''} aria-pressed={liked}
            onClick={() => { if (gate()) void likeComment(video.id, comment.id, user!.uid, !liked).then(reload); }}>
            👍 {comment.likedBy.length || ''}
          </button>
          {!comment.parentId && <button onClick={() => setReplying(!replying)}>Reply</button>}
          {own && <button onClick={() => {
            const text = prompt('Edit your comment', comment.text)?.trim();
            if (text) void editComment(video.id, comment.id, text.slice(0, 2000)).then(reload);
          }}>Edit</button>}
          {(own || user?.uid === video.ownerId) && <button onClick={() => {
            if (confirm('Delete this comment?')) void deleteComment(video.id, comment.id).then(reload);
          }}>Delete</button>}
          {onPin && <button onClick={onPin}>{pinned ? 'Unpin' : 'Pin'}</button>}
        </div>
        {replying && <Composer placeholder={`Reply to @${author?.handle}`}
          onSend={async (t) => { await addComment(video, user!.uid, t, comment.id); setReplying(false); reload(); }} />}
        {children}
      </div>
    </div>
  );
}
