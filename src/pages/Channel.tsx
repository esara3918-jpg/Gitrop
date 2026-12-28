import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addPost, channelVideos, deletePost, likePost, playlistsOf, postsOf, profileByHandle } from '../data';
import { useSession } from '../auth';
import type { Profile } from '../types';
import { ago, Avatar, compact, FollowButton, followersLabel, Grid, share, State, useAsync, useGate } from '../ui';

const TABS = ['Videos', 'Clips', 'Playlists', 'Posts', 'About'] as const;

export default function Channel({ handle }: { handle: string }) {
  const { data, loading, error } = useAsync(() => profileByHandle(handle), [handle]);
  return (
    <State loading={loading} error={error} empty={!data && `Nobody uses @${handle}.`}>
      {data && <View channel={data} />}
    </State>
  );
}

function View({ channel }: { channel: Profile }) {
  const { user, blocked, block } = useSession();
  const gate = useGate();
  const own = user?.uid === channel.id;
  const [tab, setTab] = useState<(typeof TABS)[number]>('Videos');
  const [followers, setFollowers] = useState(channel.subscriberCount);
  const videos = useAsync(() => channelVideos(channel.id, own), [channel.id, own]);
  const lists = useAsync(() => playlistsOf(channel.id, own), [channel.id, own]);
  const posts = useAsync(() => postsOf(channel.id), [channel.id]);
  const [text, setText] = useState('');
  const isBlocked = blocked.has(channel.id);
  const shown = (videos.data ?? []).filter((v) => v.isClip === (tab === 'Clips'));
  const totalViews = (videos.data ?? []).reduce((n, v) => n + v.views, 0);

  return (
    <>
      {channel.bannerURL && <img className="banner" src={channel.bannerURL} alt="" />}
      <div className="toolbar spread">
        <div className="person">
          <Avatar profile={channel} size={88} />
          <span>
            <h1>{channel.name}</h1>
            <span className="muted">@{channel.handle} · {followersLabel(followers)} · {videos.data?.length ?? 0} videos</span>
          </span>
        </div>
        <div className="toolbar">
          {own ? <Link to="/settings" className="button">Edit profile</Link>
            : !isBlocked && <FollowButton channelId={channel.id} onChange={(d) => setFollowers((n) => n + d)} />}
          <button onClick={() => void share(`/@${channel.handle}`, channel.name)}>Share</button>
          {!own && <button onClick={() => { if (gate()) void block(channel.id, !isBlocked); }}>{isBlocked ? 'Unblock' : 'Block'}</button>}
        </div>
      </div>
      <div className="chips">{TABS.map((t) => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>

      {isBlocked ? <p className="notice">You blocked this channel.</p> : <>
        {(tab === 'Videos' || tab === 'Clips') && (
          <State loading={videos.loading} error={videos.error} empty={!shown.length && 'Nothing here yet.'}>
            <Grid videos={shown} />
          </State>
        )}
        {tab === 'Playlists' && (
          <State loading={lists.loading} error={lists.error} empty={!lists.data?.length && 'No playlists yet.'}>
            {lists.data?.map((p) => (
              <Link key={p.id} to={`/playlist/${p.id}`} className="panel block">
                <strong>{p.title}</strong> <span className="muted">{p.videoIds.length} videos{own && ` · ${p.visibility}`}</span>
              </Link>
            ))}
          </State>
        )}
        {tab === 'Posts' && <>
          {own && (
            <form className="toolbar composer" onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) void addPost(channel.id, text.trim()).then(() => { setText(''); posts.reload(); });
            }}>
              <input value={text} maxLength={2000} placeholder="Share an update with your followers" onChange={(e) => setText(e.target.value)} />
              <button>Post</button>
            </form>
          )}
          <State loading={posts.loading && !posts.data} error={posts.error} empty={!posts.data?.length && 'No posts yet.'}>
            {posts.data?.map((p) => {
              const liked = Boolean(user && p.likedBy.includes(user.uid));
              return (
                <div key={p.id} className="panel">
                  <span className="muted">{ago(p.createdAt)}</span>
                  <p className="pre">{p.text}</p>
                  <div className="toolbar small">
                    <button className={liked ? 'on' : ''} onClick={() => { if (gate()) void likePost(p.id, user!.uid, !liked).then(posts.reload); }}>👍 {p.likedBy.length || ''}</button>
                    {own && <button onClick={() => { if (confirm('Delete this post?')) void deletePost(p.id).then(posts.reload); }}>Delete</button>}
                  </div>
                </div>
              );
            })}
          </State>
        </>}
        {tab === 'About' && (
          <div className="panel">
            <p className="pre">{channel.bio || 'No description.'}</p>
            <p className="muted">Joined {channel.createdAt?.toDate().toLocaleDateString()} · {compact(totalViews)} total views</p>
          </div>
        )}
      </>}
    </>
  );
}
