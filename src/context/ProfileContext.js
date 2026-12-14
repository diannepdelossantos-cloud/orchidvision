import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import * as authService from '../services/firebase/authService';

const ProfileContext = createContext(null);

// Keeps the signed-in user's Firestore profile document (fullName, email,
// location, stationId, photoURL) in sync via a real-time listener, and
// exposes the update actions the Profile/Edit Profile screen needs.
//
// `error` is set when the listener fails (e.g. permission-denied from the
// rules). Without it, a failed listener never calls back and `loading`
// stays true forever — the Profile tab just spins.
//
// A missing profile document never reaches the screens: authService only
// lets registered accounts sign in, and if the doc disappears mid-session
// the user is signed out here.
export function ProfileProvider({ children }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setError(null);
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError(null);
    const unsubscribe = authService.subscribeToUserDocument(
      user.uid,
      (data) => {
        if (!data) {
          // Mid-registration: the Auth account exists but signUp hasn't
          // written the profile doc yet. Keep waiting — this listener fires
          // again the moment the doc is created.
          if (authService.isProfileBeingCreated()) return;

          // Otherwise the profile doc was deleted while signed in (e.g. from
          // the admin Users screen). Unregistered accounts can't use the
          // app, so sign out; the auth gate keeps them out from then on.
          authService.signOutUser();
          return;
        }
        setProfile(data);
        setLoading(false);
      },
      (err) => {
        console.error('[ProfileContext] profile listener failed', { code: err?.code, message: err?.message });
        setError(err);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [user]);

  const updateProfile = useCallback(
    (fields) => authService.updateUserProfile(user.uid, fields),
    [user],
  );

  const uploadAvatar = useCallback(
    (localUri) => authService.uploadAvatar(user.uid, localUri),
    [user],
  );

  const value = useMemo(
    () => ({ profile, loading, error, updateProfile, uploadAvatar }),
    [profile, loading, error, updateProfile, uploadAvatar],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile() {
  const context = useContext(ProfileContext);
  if (!context) {
    throw new Error('useProfile must be used within a ProfileProvider');
  }
  return context;
}