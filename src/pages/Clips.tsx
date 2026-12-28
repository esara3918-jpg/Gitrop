import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { clips, commentCount, countView, getReaction, react } from '../data';
import { useSession } from '../auth';
import type { Video } from '../types';
import { Avatar, compact, FollowButton, share, State, useAsync, useGate, useProfile } from '../ui';

/** Full-height vertical feed for short portrait videos. */
export default function Clips() {
  const { blocked } = useSession();
  const { data, loading, error } = useAsync(clips, []);
  const [muted, setMuted] = useState(true);
  return (
    <State loading={loading} error={error} empty={data?.length === 0 && 'No clips yet. Upload a vertical video under 3 minutes.'}>
      <div className="clips">
        {data?.filter((v) => !blocked.has(v.ownerId)).map((v) =>
          <Clip key={v.id} video={v} muted={muted} toggleMute={() => setMuted(!muted)} />)}
      </div>
    </State>
  );
}

function Clip({ video, muted, toggleMute }: { video: Video; muted: boolean; toggleMute: () => void }) {
  const { user } = useSession();
  const gate = useGate();
  const owner = useProfile(video.ownerId);
  const el = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(video.likes);
  const [count, setCount] = useState<number>();
  const counted = useRef(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setActive(entry.isIntersecting);
      if (entry.isIntersecting) void el.current?.play().catch(() => {});
      else el.current?.pause();
    }, { threshold: 0.6 });
    observer.observe(el.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!active) return;
    commentCount(video.id).then(setCount).catch(() => {});
    if (user) getReaction(video.id, user.uid).then((v) => setLiked(v === 1));
  }, [active, user, video.id]);

  const like = async () => {
    if (!gate()) return;
    await react(video.id, user!.uid, liked ? 0 : 1);
    setLikes((n) => n + (liked ? -1 : 1));
    setLiked(!liked);
  };

  return (
    <section className="clip">
      <video ref={el} src={video.videoURL} poster={video.thumbURL} loop playsInline muted={muted} preload="metadata"
        onClick={(e) => (e.currentTarget.paused ? void e.currentTarget.play() : e.currentTarget.pause())}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (user && !counted.current && v.currentTime > Math.min(5, v.duration / 2)) {
            counted.current = true;
            void countView(video.id, user.uid);
          }
        }} />
      <div className="clip-info">
        <div className="person">
          <Avatar profile={owner} />
          <Link to={`/@${owner?.handle ?? ''}`}>@{owner?.handle}</Link>
          <FollowButton channelId={video.ownerId} />
        </div>
        <div>{video.title}</div>
      </div>
      <div className="clip-actions">
        <button className={liked ? 'on' : ''} aria-pressed={liked} aria-label="Like" onClick={() => void like()}>👍<small>{compact(likes)}</small></button>
        <Link className="button" to={`/watch/${video.id}`} aria-label="Comments">💬<small>{count ?? ''}</small></Link>
        <button aria-label="Share" onClick={() => void share(`/watch/${video.id}`, video.title)}>↗<small>Share</small></button>
        <button aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>{muted ? '🔇' : '🔊'}</button>
      </div>
    </section>
  );
}
