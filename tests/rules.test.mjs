// Run with `npm run test:rules` (needs Java 21). Checks the security rules against the Firebase emulator.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, writeBatch, increment, serverTimestamp, deleteDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-git-rop',
  firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  storage: { rules: readFileSync('storage.rules', 'utf8') },
});
await env.clearFirestore();
const ann = env.authenticatedContext('ann').firestore();
const bob = env.authenticatedContext('bob').firestore();
const guest = env.unauthenticatedContext().firestore();

const profile = (db, uid, handle) => {
  const b = writeBatch(db);
  b.set(doc(db, 'handles', handle), { uid });
  b.set(doc(db, 'users', uid), { handle, name: uid, nameLower: uid, bio: '', photoURL: '', bannerURL: '',
    subscriberCount: 0, createdAt: serverTimestamp() });
  return b.commit();
};
const video = (ownerId, visibility) => ({ ownerId, title: 'T', description: '', category: 'General', tags: [],
  keywords: [], visibility, isClip: false, duration: 30, videoURL: 'u', thumbURL: 't', videoPath: 'p',
  thumbPath: 'q', hasCaptions: false, views: 0, likes: 0, dislikes: 0, pinnedCommentId: '',
  createdAt: serverTimestamp() });

let n = 0;
const check = async (name, promise) => { await promise; console.log(`ok ${++n} - ${name}`); };

await check('create a profile with a username', assertSucceeds(profile(ann, 'ann', 'ann')));
await check('usernames are unique', assertFails(profile(bob, 'bob', 'ann')));
await check('second person gets their own', assertSucceeds(profile(bob, 'bob', 'bob')));
await check('publish a video', assertSucceeds(setDoc(doc(ann, 'videos', 'v1'), video('ann', 'public'))));
await check('cannot publish as someone else', assertFails(setDoc(doc(bob, 'videos', 'x'), video('ann', 'public'))));
await setDoc(doc(ann, 'videos', 'secret'), video('ann', 'private'));
await check('guest sees public video', assertSucceeds(getDoc(doc(guest, 'videos', 'v1'))));
await check('private video stays private', assertFails(getDoc(doc(bob, 'videos', 'secret'))));
await check('cannot inflate likes', assertFails(updateDoc(doc(bob, 'videos', 'v1'), { likes: 100 })));
await check('cannot like without counting it', assertFails(setDoc(doc(bob, 'videos', 'v1', 'reactions', 'bob'), { value: 1 })));

const like = writeBatch(bob);
like.set(doc(bob, 'videos', 'v1', 'reactions', 'bob'), { value: 1 });
like.update(doc(bob, 'videos', 'v1'), { likes: increment(1), dislikes: increment(0) });
await check('like counts once', assertSucceeds(like.commit()));
await check('cannot bump likes again', assertFails(updateDoc(doc(bob, 'videos', 'v1'), { likes: increment(1) })));

const view = () => {
  const b = writeBatch(bob);
  b.set(doc(bob, 'videos', 'v1', 'viewers', 'bob'), { at: serverTimestamp() });
  b.update(doc(bob, 'videos', 'v1'), { views: increment(1) });
  return b.commit();
};
await check('a view counts', assertSucceeds(view()));
await check('not twice within an hour', assertFails(view()));

const follow = writeBatch(bob);
follow.set(doc(bob, 'users', 'ann', 'followers', 'bob'), { at: serverTimestamp() });
follow.set(doc(bob, 'users', 'bob', 'following', 'ann'), { at: serverTimestamp() });
follow.update(doc(bob, 'users', 'ann'), { subscriberCount: increment(1) });
await check('follow a channel', assertSucceeds(follow.commit()));
await check('cannot inflate followers', assertFails(updateDoc(doc(bob, 'users', 'ann'), { subscriberCount: increment(1) })));

const comment = { authorId: 'bob', text: 'hi', parentId: '', likedBy: [], edited: false, createdAt: serverTimestamp() };
await check('comment', assertSucceeds(setDoc(doc(bob, 'videos', 'v1', 'comments', 'c1'), comment)));
await check('channel owner can remove it', assertSucceeds(deleteDoc(doc(ann, 'videos', 'v1', 'comments', 'c1'))));
await check("cannot read someone's history", assertFails(getDoc(doc(bob, 'users', 'ann', 'history', 'v1'))));
await check('cannot make yourself a moderator', assertFails(setDoc(doc(bob, 'admins', 'bob'), {})));

await env.cleanup();
console.log(`All ${n} checks passed.`);
