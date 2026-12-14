import { auth } from '../firebase/firebaseConfig';
import { supabase } from './supabaseClient';

// OrchAi replies come from the `orchai-chat` Supabase Edge Function
// (supabase/functions/orchai-chat), which holds the Gemini API key and the
// Waling-waling-only system prompt. The Firebase ID token is passed so the
// function only serves signed-in OrchidVision users.
// Pass an AbortSignal to let the user stop a reply mid-generation.
//
// Resolves to { reply, remaining, limit }: remaining is how many messages
// this account has left today (null if the server isn't tracking usage).
// Errors carry the same remaining/limit fields when the server sent them.
export async function sendOrchAiMessage(messages, { signal } = {}) {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) throw new Error('Please sign in to use OrchAi.');
  const token = await firebaseUser.getIdToken();

  const { data, error } = await supabase.functions.invoke('orchai-chat', {
    body: { messages: messages.map(({ role, text }) => ({ role, text })) },
    headers: { 'x-firebase-token': token },
    signal,
  });

  if (error) {
    // FunctionsHttpError carries the function's JSON error message in context.
    let body = null;
    try {
      body = await error.context?.json?.();
    } catch {
      // Keep the generic message (network failure, non-JSON body, etc.).
    }
    const failure = new Error(body?.error || 'OrchAi could not answer right now. Please try again.');
    failure.remaining = body?.remaining ?? null;
    failure.limit = body?.limit ?? null;
    throw failure;
  }

  return { reply: data.reply, remaining: data.remaining ?? null, limit: data.limit ?? null };
}
