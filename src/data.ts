import {
  addDoc, arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, doc, getCountFromServer,
  getDoc, getDocs, increment, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where,
  writeBatch, type QueryConstraint,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { db, storage } from './firebase';
import type { Comment, Note, Playlist, Post, Profile, Report, Video, Visibility } from './types';

const rows = async <T>(path: string, ...c: QueryConstraint[]): Promise<T[]> =>
  (await getDocs(query(collection(db, path), ...c))).docs.map((d) => ({ id: d.id, ...d.data() }) as T);

const one = async <T>(path: string, id: string): Promise<T | null> => {
  try {
    const s = await getDoc(doc(db, path, id));
    return s.exists() ? ({ id: s.id, ...s.data() } as T) : null;
  } catch (e) {
    // Private and deleted items are refused by the security rules: treat both as missing.
    if ((e as { code?: string }).code === 'permission-denied') return null;
    throw e;
  }
};

/* ---------- profiles and @usernames ---------- */
export const HANDLE_RE = /^[a-z0-9][a-z0-9_.]{2,19}$/;
export const getProfile = (uid: string) => one<Profile>('users', uid);
export const getVideo = (id: string) => one<Video>('videos', id);
export const getPlaylist = (id: string) => one<Playlist>('playlists', id);

export async function profileByHandle(handle: string) {
  const h = await one<{ id: string; uid: string }>('handles', handle.toLowerCase());
  return h ? getProfile(h.uid) : null;
}

export async function saveProfile(
  uid: string,
  next: { handle: string; name: string; bio: string; photoURL: string; bannerURL: string },
) {
  await runTransaction(db, async (tx) => {
    const userRef = doc(db, 'users', uid);
    const current = await tx.get(userRef);
    const oldHandle: string | undefined = current.exists() ? current.data().handle : undefined;
    const handleRef = doc(db, 'handles', next.handle);
    if (oldHandle !== next.handle) {
      if ((await tx.get(handleRef)).exists()) throw new Error(`@${next.handle} is already taken.`);
      tx.set(handleRef, { uid });
      if (oldHandle) tx.delete(doc(db, 'handles', oldHandle));
    }
    const data = { ...next, nameLower: next.name.toLowerCase() };
    if (current.exists()) tx.update(userRef, data);
    else tx.set(userRef, { ...data, subscriberCount: 0, createdAt: serverTimestamp() });
  });
}

/* ---------- video lists ---------- */
const published = where('visibility', '==', 'public');
const newest = orderBy('createdAt', 'desc');

export const latestVideos = (category?: string, n = 60) =>
  rows<Video>('videos', published, ...(category ? [where('category', '==', category)] : []), newest, limit(n));
export const trendingVideos = async () => {
  const top = await rows<Video>('videos', published, orderBy('views', 'desc'), limit(100));
  const recent = top.filter((v) => v.createdAt.toMillis() > Date.now() - 30 * 864e5);
  return recent.length >= 8 ? recent : top;
};
export const clips = () => rows<Video>('videos', published, where('isClip', '==', true), newest, limit(30));
export const channelVideos = (uid: string, own: boolean) =>
  rows<Video>('videos', where('ownerId', '==', uid), ...(own ? [] : [published]), newest, limit(200));

export async function videosByIds(ids: string[]) {
  return (await Promise.all(ids.map(getVideo))).filter((v): v is Video => v !== null);
}

export function keywordsFor(...texts: string[]) {
  const out = new Set<string>();
  for (const word of texts.join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    for (let i = 2; i <= Math.min(word.length, 15); i++) out.add(word.slice(0, i));
  }
  return [...out].slice(0, 300);
}

export async function search(term: string) {
  const words = term.toLowerCase().replace(/^@/, '').split(/[^\p{L}\p{N}_.]+/u).filter((w) => w.length > 1);
  if (!words.length) return { videos: [] as Video[], channels: [] as Profile[] };
  const first = words[0];
  const videoWords = words.flatMap((w) => w.split(/[_.]/)).filter((w) => w.length > 1).map((w) => w.slice(0, 15));
  const prefix = (field: string) =>
    rows<Profile>('users', where(field, '>=', first), where(field, '<=', first + '\uf8ff'), limit(10));
  const [found, byHandle, byName] = await Promise.all([
    videoWords.length
      ? rows<Video>('videos', published, where('keywords', 'array-contains', videoWords[0]), newest, limit(100))
      : Promise.resolve([] as Video[]),
    prefix('handle'),
    prefix('nameLower'),
  ]);
  return {
    videos: found.filter((v) => videoWords.every((w) => v.keywords.includes(w))),
    channels: [...new Map([...byHandle, ...byName].map((p) => [p.id, p])).values()],
  };
}

/* ---------- upload and manage ---------- */
export interface NewVideo {
  file: File; thumb: Blob; captions: string; title: string; description: string; category: string;
  tags: string[]; visibility: Visibility; isClip: boolean; duration: number;
}

export async function uploadFile(path: string, data: Blob, onProgress?: (p: number) => void) {
  const task = uploadBytesResumable(ref(storage, path), data, { contentType: data.type });
  await new Promise<void>((done, fail) =>
    task.on('state_changed', (s) => onProgress?.(s.bytesTransferred / s.totalBytes), fail, done));
  return getDownloadURL(ref(storage, path));
}

export async function publishVideo(uid: string, handle: string, v: NewVideo, onProgress: (p: number) => void) {
  const videoRef = doc(collection(db, 'videos'));
  const videoPath = `videos/${uid}/${videoRef.id}/video`;
  const thumbPath = `videos/${uid}/${videoRef.id}/thumb`;
  const videoURL = await uploadFile(videoPath, v.file, onProgress);
  const thumbURL = await uploadFile(thumbPath, v.thumb);
  await setDoc(videoRef, {
    ownerId: uid, title: v.title, description: v.description, category: v.category, tags: v.tags,
    keywords: keywordsFor(v.title, v.tags.join(' '), handle), visibility: v.visibility, isClip: v.isClip,
    duration: v.duration, videoURL, thumbURL, videoPath, thumbPath, hasCaptions: Boolean(v.captions),
    views: 0, likes: 0, dislikes: 0, pinnedCommentId: '', createdAt: serverTimestamp(),
  });
  if (v.captions) await setDoc(doc(db, 'videos', videoRef.id, 'extra', 'captions'), { vtt: v.captions });
  return videoRef.id;
}

export const getCaptions = async (videoId: string) =>
  (await getDoc(doc(db, 'videos', videoId, 'extra', 'captions'))).data()?.vtt as string | undefined;

export const updateVideo = (id: string, data: Partial<Video>) => updateDoc(doc(db, 'videos', id), data);

export async function deleteVideo(v: Video) {
  // Children first: the rules look up the parent video to decide who may delete them.
  for (const sub of ['comments', 'extra']) {
    const snap = await getDocs(collection(db, 'videos', v.id, sub));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  }
  await deleteDoc(doc(db, 'videos', v.id));
  await Promise.all([v.videoPath, v.thumbPath].map((p) => deleteObject(ref(storage, p)).catch(() => {})));
}

/* ---------- views, reactions, history ---------- */
export async function countView(videoId: string, uid: string) {
  const viewer = doc(db, 'videos', videoId, 'viewers', uid);
  await runTransaction(db, async (tx) => {
    const last = (await tx.get(viewer)).data()?.at;
    if (last && Date.now() - last.toMillis() < 3_600_000) return;
    tx.set(viewer, { at: serverTimestamp() });
    tx.update(doc(db, 'videos', videoId), { views: increment(1) });
  }).catch(() => {});
}

export const getReaction = async (videoId: string, uid: string): Promise<number> =>
  (await getDoc(doc(db, 'videos', videoId, 'reactions', uid))).data()?.value ?? 0;

export async function react(videoId: string, uid: string, value: 1 | -1 | 0) {
  await runTransaction(db, async (tx) => {
    const r = doc(db, 'videos', videoId, 'reactions', uid);
    const before: number = (await tx.get(r)).data()?.value ?? 0;
    if (before === value) return;
    if (value) tx.set(r, { value });
    else tx.delete(r);
    tx.update(doc(db, 'videos', videoId), {
      likes: increment(Number(value === 1) - Number(before === 1)),
      dislikes: increment(Number(value === -1) - Number(before === -1)),
    });
    const liked = doc(db, 'users', uid, 'liked', videoId);
    if (value === 1) tx.set(liked, { at: serverTimestamp() });
    else tx.delete(liked);
  });
}

export type ListName = 'history' | 'later' | 'liked';
export const listIds = async (uid: string, name: ListName) =>
  (await rows<{ id: string }>(`users/${uid}/${name}`, orderBy('at', 'desc'), limit(100))).map((r) => r.id);
export const removeFromList = (uid: string, name: ListName, id: string) =>
  deleteDoc(doc(db, 'users', uid, name, id));
export const addLater = (uid: string, id: string) =>
  setDoc(doc(db, 'users', uid, 'later', id), { at: serverTimestamp() });
export const saveProgress = (uid: string, id: string, position: number) =>
  setDoc(doc(db, 'users', uid, 'history', id), { at: serverTimestamp(), position });
export const getProgress = async (uid: string, id: string): Promise<number> =>
  (await getDoc(doc(db, 'users', uid, 'history', id))).data()?.position ?? 0;
export async function clearList(uid: string, name: string) {
  const snap = await getDocs(collection(db, 'users', uid, name));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

export const getSettings = async (uid: string) =>
  ((await getDoc(doc(db, 'users', uid, 'private', 'settings'))).data() ?? {}) as {
    historyPaused?: boolean; seenAt?: number;
  };
export const saveSettings = (uid: string, data: { historyPaused?: boolean; seenAt?: number }) =>
  setDoc(doc(db, 'users', uid, 'private', 'settings'), data, { merge: true });

/* ---------- follow ---------- */
export const followingIds = async (uid: string) =>
  (await rows<{ id: string }>(`users/${uid}/following`)).map((r) => r.id);

export async function setFollow(channelId: string, uid: string, on: boolean) {
  await runTransaction(db, async (tx) => {
    const follower = doc(db, 'users', channelId, 'followers', uid);
    if ((await tx.get(follower)).exists() === on) return;
    const mine = doc(db, 'users', uid, 'following', channelId);
    if (on) {
      tx.set(follower, { at: serverTimestamp() });
      tx.set(mine, { at: serverTimestamp() });
    } else {
      tx.delete(follower);
      tx.delete(mine);
    }
    tx.update(doc(db, 'users', channelId), { subscriberCount: increment(on ? 1 : -1) });
  });
  if (on) {
    // Fails harmlessly if this person was already notified once.
    await setDoc(doc(db, 'users', channelId, 'notifications', `follow_${uid}`), {
      fromUid: uid, videoId: '', type: 'follow', text: '', createdAt: serverTimestamp(),
    }).catch(() => {});
  }
}

export async function followingFeed(uid: string) {
  const ids = await followingIds(uid);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const found = await Promise.all(
    chunks.map((c) => rows<Video>('videos', published, where('ownerId', 'in', c), newest, limit(40))));
  return found.flat().sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()).slice(0, 80);
}

export const notifications = (uid: string) => rows<Note>(`users/${uid}/notifications`, newest, limit(50));

/* ---------- comments ---------- */
export const comments = (videoId: string) => rows<Comment>(`videos/${videoId}/comments`, newest, limit(300));
export const commentCount = async (videoId: string) =>
  (await getCountFromServer(collection(db, 'videos', videoId, 'comments'))).data().count;

export async function addComment(video: Video, uid: string, text: string, parentId = '') {
  await addDoc(collection(db, 'videos', video.id, 'comments'), {
    authorId: uid, text, parentId, likedBy: [], edited: false, createdAt: serverTimestamp(),
  });
  if (video.ownerId !== uid) {
    await addDoc(collection(db, 'users', video.ownerId, 'notifications'), {
      fromUid: uid, videoId: video.id, type: 'comment', text: text.slice(0, 120), createdAt: serverTimestamp(),
    }).catch(() => {});
  }
}
export const editComment = (videoId: string, id: string, text: string) =>
  updateDoc(doc(db, 'videos', videoId, 'comments', id), { text, edited: true });
export const deleteComment = (videoId: string, id: string) => deleteDoc(doc(db, 'videos', videoId, 'comments', id));
export const likeComment = (videoId: string, id: string, uid: string, on: boolean) =>
  updateDoc(doc(db, 'videos', videoId, 'comments', id), { likedBy: on ? arrayUnion(uid) : arrayRemove(uid) });

/* ---------- playlists and posts ---------- */
export const playlistsOf = async (uid: string, own: boolean) =>
  (await rows<Playlist>('playlists', where('ownerId', '==', uid), ...(own ? [] : [published])))
    .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
export const createPlaylist = (uid: string, title: string, visibility: Visibility, videoIds: string[] = []) =>
  addDoc(collection(db, 'playlists'), { ownerId: uid, title, visibility, videoIds, createdAt: serverTimestamp() });
export const setInPlaylist = (id: string, videoId: string, on: boolean) =>
  updateDoc(doc(db, 'playlists', id), { videoIds: on ? arrayUnion(videoId) : arrayRemove(videoId) });
export const updatePlaylist = (id: string, visibility: Visibility) => updateDoc(doc(db, 'playlists', id), { visibility });
export const deletePlaylist = (id: string) => deleteDoc(doc(db, 'playlists', id));

export const postsOf = (uid: string) => rows<Post>('posts', where('authorId', '==', uid), newest, limit(50));
export const addPost = (uid: string, text: string) =>
  addDoc(collection(db, 'posts'), { authorId: uid, text, likedBy: [], createdAt: serverTimestamp() });
export const likePost = (id: string, uid: string, on: boolean) =>
  updateDoc(doc(db, 'posts', id), { likedBy: on ? arrayUnion(uid) : arrayRemove(uid) });
export const deletePost = (id: string) => deleteDoc(doc(db, 'posts', id));

/* ---------- safety ---------- */
export const report = (uid: string, videoId: string, reason: string) =>
  addDoc(collection(db, 'reports'), { reporterId: uid, videoId, reason, createdAt: serverTimestamp() });
export const reports = () => rows<Report>('reports', newest, limit(100));
export const dismissReport = (id: string) => deleteDoc(doc(db, 'reports', id));
export const isAdmin = async (uid: string) => (await getDoc(doc(db, 'admins', uid))).exists();
export const blockedIds = async (uid: string) => (await rows<{ id: string }>(`users/${uid}/blocked`)).map((r) => r.id);
export const setBlocked = (uid: string, other: string, on: boolean) =>
  on ? setDoc(doc(db, 'users', uid, 'blocked', other), { at: serverTimestamp() })
     : deleteDoc(doc(db, 'users', uid, 'blocked', other));

/* ---------- account deletion ---------- */
export async function deleteAccountData(uid: string) {
  for (const v of await channelVideos(uid, true)) await deleteVideo(v);

  const reacted = await listIds(uid, 'liked');
  for (const id of reacted) await react(id, uid, 0).catch(() => {});
  for (const channel of await followingIds(uid)) await setFollow(channel, uid, false).catch(() => {});

  const mine = await getDocs(query(collectionGroup(db, 'comments'), where('authorId', '==', uid)));
  await Promise.all(mine.docs.map((d) => deleteDoc(d.ref)));
  for (const p of await playlistsOf(uid, true)) await deletePlaylist(p.id);
  for (const p of await postsOf(uid)) await deletePost(p.id);
  for (const name of ['history', 'later', 'liked', 'following', 'blocked', 'notifications', 'private']) await clearList(uid, name);
  await Promise.all(['avatar', 'banner'].map((f) => deleteObject(ref(storage, `users/${uid}/${f}`)).catch(() => {})));

  const profile = await getProfile(uid);
  if (profile) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'handles', profile.handle));
    batch.delete(doc(db, 'users', uid));
    await batch.commit();
  }
}
