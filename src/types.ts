import type { Timestamp } from 'firebase/firestore';

export type Visibility = 'public' | 'unlisted' | 'private';
export const CATEGORIES = ['General', 'Music', 'Gaming', 'Education', 'Tech', 'Sports', 'News', 'Comedy', 'Travel', 'Food'];

export interface Profile {
  id: string; handle: string; name: string; nameLower: string; bio: string;
  photoURL: string; bannerURL: string; subscriberCount: number; createdAt: Timestamp;
}
export interface Video {
  id: string; ownerId: string; title: string; description: string; category: string;
  tags: string[]; keywords: string[]; visibility: Visibility; isClip: boolean; duration: number;
  videoURL: string; thumbURL: string; videoPath: string; thumbPath: string; hasCaptions: boolean;
  views: number; likes: number; dislikes: number; pinnedCommentId: string; createdAt: Timestamp;
}
export interface Comment {
  id: string; authorId: string; text: string; parentId: string; likedBy: string[];
  edited: boolean; createdAt: Timestamp | null;
}
export interface Playlist {
  id: string; ownerId: string; title: string; visibility: Visibility; videoIds: string[]; createdAt: Timestamp;
}
export interface Post { id: string; authorId: string; text: string; likedBy: string[]; createdAt: Timestamp | null; }
export interface Note {
  id: string; fromUid: string; videoId: string; type: 'comment' | 'follow';
  text: string; createdAt: Timestamp | null;
}
export interface Report { id: string; reporterId: string; videoId: string; reason: string; createdAt: Timestamp | null; }
