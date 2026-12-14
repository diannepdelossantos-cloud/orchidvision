import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

// Saved OrchAi conversations, one document per chat:
//
//   orchaiChats/{chatId}
//     userId      owner (Firebase uid) — only the owner can read or change it
//     title       first question, shortened, shown in Recent chats
//     messages    [{ id, role: 'user' | 'model', text }] (greeting, errors and
//                 notices are UI-only and never stored)
//     createdAt / updatedAt
//
// Admins can't read these (see firestore.rules): chats are private to the user.

const MAX_STORED_MESSAGES = 200; // keeps each document far below Firestore's 1 MB limit
const MAX_TITLE_LENGTH = 60;
const RECENT_LIMIT = 50;

function chatsCollection() {
  return collection(db, 'orchaiChats');
}

// Only real conversation turns are stored; trims to the newest messages.
export function toStoredMessages(messages = []) {
  return messages
    .filter((m) => (m.role === 'user' || m.role === 'model') && !m.isError && !m.isNotice && m.id !== 'greeting')
    .map(({ id, role, text }) => ({ id, role, text }))
    .slice(-MAX_STORED_MESSAGES);
}

export function makeChatTitle(messages = []) {
  const first = messages.find((m) => m.role === 'user')?.text || 'New chat';
  const oneLine = first.replace(/\s+/g, ' ').trim();
  return oneLine.length > MAX_TITLE_LENGTH ? `${oneLine.slice(0, MAX_TITLE_LENGTH - 1)}…` : oneLine;
}

// Live list of the user's chats, most recently updated first.
// where(userId) + orderBy(updatedAt) needs a composite index; the first
// failure logs a link that creates it.
export function subscribeToChats(uid, callback, onError) {
  const q = query(
    chatsCollection(),
    where('userId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(RECENT_LIMIT),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      callback(snapshot.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })));
    },
    (error) => {
      console.error('[orchAiChatService] subscribeToChats failed', { code: error?.code, message: error?.message });
      onError?.(error);
    },
  );
}

export async function createChat(uid, messages) {
  const stored = toStoredMessages(messages);
  const ref = await addDoc(chatsCollection(), {
    userId: uid,
    title: makeChatTitle(stored),
    messages: stored,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function saveChatMessages(chatId, messages) {
  await updateDoc(doc(db, 'orchaiChats', chatId), {
    messages: toStoredMessages(messages),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteChat(chatId) {
  await deleteDoc(doc(db, 'orchaiChats', chatId));
}