import { Platform } from 'react-native';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCredential,
  GoogleAuthProvider,
  EmailAuthProvider,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebaseConfig';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from '../supabase/supabaseClient';

// Thin wrappers around the Firebase calls used by the Auth screens.
// Screens/context call these instead of touching the SDK directly, so the
// UI layer never has to know about Firebase-specific error shapes or paths.

// ---------------------------------------------------------------------------
// Registered-account gate
//
// Only accounts with a users/{uid} profile document may use the app. A
// Firebase Auth account without one (deleted from the admin Users screen,
// created by hand in the console, etc.) is signed straight back out.
//
// signUp and Google sign-in create the Auth account BEFORE they write the
// profile doc, and Firebase fires onAuthStateChanged in between. While one
// of those is running, `profileBeingCreated` tells the gate to wait instead
// of signing the brand-new user out.
// ---------------------------------------------------------------------------

let profileBeingCreated = false;

// Lets ProfileContext tell "profile not written yet" (mid-registration)
// apart from "profile deleted".
export function isProfileBeingCreated() {
  return profileBeingCreated;
}

// An unregistered account gets the exact same error as a wrong password,
// so the sign-in screen can't be used to find out which emails have
// accounts (or had them before being deleted).
export const NOT_REGISTERED_CODE = 'auth/invalid-credential';

function notRegisteredError() {
  const error = new Error('Incorrect email or password.');
  error.code = NOT_REGISTERED_CODE;
  return error;
}

async function hasProfileDocument(uid) {
  const snapshot = await getDoc(doc(db, 'users', uid));
  return snapshot.exists();
}

// Signs the user out and throws if they have no profile document.
export async function assertRegisteredAccount(user) {
  if (await hasProfileDocument(user.uid)) return;
  // The screen shows a generic message on purpose; log the real reason so
  // it can still be debugged from the console.
  console.warn('[authService] sign-in blocked: no users/{uid} profile document', { uid: user.uid });
  await signOut(auth);
  throw notRegisteredError();
}

// Wraps onAuthStateChanged so a restored session (app reopened while still
// signed in) goes through the same gate as a fresh sign-in. The callback
// only ever receives a user who has a profile document, or null.
export function subscribeToAuthChanges(callback) {
  let latestCheck = 0;

  return onAuthStateChanged(auth, async (user) => {
    const check = ++latestCheck;

    if (!user || profileBeingCreated) {
      callback(user);
      return;
    }

    try {
      const registered = await hasProfileDocument(user.uid);
      if (check !== latestCheck) return; // a newer auth change superseded this one
      if (!registered) {
        console.warn('[authService] session ended: no users/{uid} profile document', { uid: user.uid });
        await signOut(auth); // fires this listener again with null
        return;
      }
    } catch (error) {
      // Offline or rules error: don't lock the user out over a failed read.
      // ProfileContext surfaces the error on the Profile screen instead.
      console.warn('[authService] registration check failed', { code: error?.code, message: error?.message });
      if (check !== latestCheck) return;
    }

    callback(user);
  });
}

export async function signIn(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  await assertRegisteredAccount(credential.user);
  return credential.user;
}

// Creates the Firebase Auth account, sets the display name, and writes the
// matching Firestore profile document (users/{uid}) per the storyboard's
// Create Account fields: Full Name, Email, Station/Location.
// An account deleted from the admin Users screen only loses its Firestore
// profile: the Firebase Auth account stays, because deleting another user's
// Auth account needs the Admin SDK (not available on the Spark plan). So
// registering again with that email hits auth/email-already-in-use.
//
// If the person proves they own it (the password matches) and it has no
// profile document, let them take it back and write a fresh profile.
// Otherwise rethrow the original error: a wrong password, or an account
// that is still registered, stays "already exists". Someone who forgot the
// old password can use Forgot Password first, then register again.
async function reclaimUnregisteredAccount(email, password, originalError) {
  let user;
  try {
    ({ user } = await signInWithEmailAndPassword(auth, email, password));
  } catch {
    throw originalError;
  }

  if (await hasProfileDocument(user.uid)) {
    await signOut(auth);
    throw originalError;
  }
  return user;
}

export async function signUp({ fullName, email, location, password }) {
  profileBeingCreated = true;
  try {
    let user;
    try {
      ({ user } = await createUserWithEmailAndPassword(auth, email, password));
    } catch (error) {
      if (error?.code !== 'auth/email-already-in-use') throw error;
      user = await reclaimUnregisteredAccount(email, password, error);
    }

    await updateProfile(user, { displayName: fullName });
    await setDoc(doc(db, 'users', user.uid), {
      uid: user.uid,
      fullName,
      email,
      location,
      createdAt: serverTimestamp(),
    });

    return user;
  } finally {
    profileBeingCreated = false;
  }
}

// Google sign-in can create a first-time user, so make sure their
// Firestore profile document exists without overwriting it on repeat logins.
export async function ensureUserDocument(user) {
  const ref = doc(db, 'users', user.uid);
  const snapshot = await getDoc(ref);
  if (snapshot.exists()) return;

  await setDoc(ref, {
    uid: user.uid,
    fullName: user.displayName || '',
    email: user.email || '',
    location: '',
    createdAt: serverTimestamp(),
  });
}

// A first Google sign-in counts as registering: it creates the profile
// document, so the account passes the registered-account gate.
export async function signInWithGoogleIdToken(idToken) {
  profileBeingCreated = true;
  try {
    const credential = GoogleAuthProvider.credential(idToken);
    const result = await signInWithCredential(auth, credential);
    await ensureUserDocument(result.user);
    return result.user;
  } finally {
    profileBeingCreated = false;
  }
}

export async function requestPasswordReset(email, actionCodeSettings) {
  await sendPasswordResetEmail(auth, email, actionCodeSettings);
}

// Used by the Reset Password screen when the user opens the link from
// their email: confirms the link is still valid and returns the email
// it belongs to (shown to the user for confirmation).
export async function verifyResetCode(oobCode) {
  return verifyPasswordResetCode(auth, oobCode);
}

export async function confirmReset(oobCode, newPassword) {
  await confirmPasswordReset(auth, oobCode, newPassword);
}

export function signOutUser() {
  return signOut(auth);
}

// Two-Factor Authentication is opt-in per user (Settings toggle) and checked
// once, right after sign-in, via AuthContext — not on every profile read.
export async function getTwoFactorEnabled(uid) {
  const snapshot = await getDoc(doc(db, 'users', uid));
  return !!snapshot.data()?.twoFactorEnabled;
}

export async function setTwoFactorEnabled(uid, enabled) {
  await updateDoc(doc(db, 'users', uid), { twoFactorEnabled: enabled });
}

// Real-time subscription to the signed-in user's Firestore profile document,
// used by ProfileContext so edits (from any device/tab) reflect immediately.
// `callback` gets null if the document doesn't exist; `onError` gets
// listener failures (permission-denied, etc.) so the UI doesn't hang.
export function subscribeToUserDocument(uid, callback, onError) {
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      callback(snapshot.exists() ? snapshot.data() : null);
    },
    (error) => {
      console.error('[authService] subscribeToUserDocument failed', { code: error?.code, message: error?.message });
      onError?.(error);
    },
  );
}

// Updates the editable Profile fields. `stationId` wasn't collected at
// sign-up (Create Account only has Station/Location as one field), so it
// starts unset and is only ever written here.
export async function updateUserProfile(uid, { fullName, location, stationId }) {
  await updateDoc(doc(db, 'users', uid), { fullName, location, stationId });
  if (auth.currentUser) {
    await updateProfile(auth.currentUser, { displayName: fullName });
  }
}

// Uploads the avatar to Supabase Storage (Firebase Storage requires the
// paid Blaze plan, so file hosting lives in Supabase instead) and saves
// the resulting public URL to both the Firestore doc and the Firebase
// Auth profile, same as the rest of this file does for other fields.
// expo-file-system's readAsStringAsync is native-only, so on web we read
// the file as a blob directly instead.
export async function uploadAvatar(uid, localUri) {
  const filePath = `avatars/${uid}.jpg`;
  let fileData;

  if (Platform.OS === 'web') {
    const response = await fetch(localUri);
    fileData = await response.blob();
  } else {
    const base64 = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    fileData = decode(base64);
  }

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, fileData, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const photoURL = data.publicUrl;

  await updateDoc(doc(db, 'users', uid), { photoURL });
  if (auth.currentUser) {
    await updateProfile(auth.currentUser, { photoURL });
  }

  return photoURL;
}

// Firebase requires re-proving the current password before allowing a
// password change, hence the reauthenticate step.
export async function changePassword(currentPassword, newPassword) {
  const { currentUser } = auth;
  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, credential);
  await updatePassword(currentUser, newPassword);
}