import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { followingFeed, latestVideos, search, trendingVideos } from '../data';
import { useSession } from '../auth';
import { CATEGORIES } from '../types';
import { Avatar, followersLabel, Grid, State, useAsync } from '../ui';

export function Home() {
  const [category, setCategory] = useState('');
  const { data, loading, error } = useAsync(() => latestVideos(category || undefined), [category]);
  return (
    <>
      <div className="chips">
        {['', ...CATEGORIES].map((c) => (
          <button key={c} className={c === category ? 'on' : ''} onClick={() => setCategory(c)}>{c || 'All'}</button>
        ))}
      </div>
      <State loading={loading} error={error} empty={data?.length === 0 && 'No videos here yet. Be the first to upload one.'}>
        <Grid videos={data ?? []} />
      </State>
    </>
  );
}

export function Trending() {
  const { data, loading, error } = useAsync(trendingVideos, []);
  return (
    <>
      <h1>Trending</h1>
      <State loading={loading} error={error} empty={data?.length === 0 && 'Nothing is trending yet.'}>
        <Grid videos={data ?? []} />
      </State>
    </>
  );
}

export function Following() {
  const { user } = useSession();
  const { data, loading, error } = useAsync(() => followingFeed(user!.uid), [user?.uid]);
  return (
    <>
      <h1>Following</h1>
      <State loading={loading} error={error} empty={data?.length === 0 && 'Follow some channels and their new videos show up here.'}>
        <Grid videos={data ?? []} />
      </State>
    </>
  );
}

export function Search() {
  const [params] = useSearchParams();
  const term = params.get('q') ?? '';
  const { blocked } = useSession();
  const { data, loading, error } = useAsync(() => search(term), [term]);
  return (
    <>
      <h1>Results for “{term}”</h1>
      <State loading={loading} error={error} empty={data && !data.videos.length && !data.channels.length && 'No matches. Try another word.'}>
        {data?.channels.filter((c) => !blocked.has(c.id)).map((c) => (
          <Link key={c.id} to={`/@${c.handle}`} className="person">
            <Avatar profile={c} size={56} />
            <span><strong>{c.name}</strong><span className="muted">@{c.handle} · {followersLabel(c.subscriberCount)}</span></span>
          </Link>
        ))}
        <Grid videos={data?.videos ?? []} />
      </State>
    </>
  );
}
