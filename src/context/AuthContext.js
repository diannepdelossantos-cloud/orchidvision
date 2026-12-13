import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../services/firebase/firebaseConfig';
import * as authService from '../services/firebase/authService';
import * as twoFactorService from '../services/supabase/twoFactorService';
import { showAlert } from '../utils/showAlert';

const AuthContext = createContext(null);

const DEACTIVATED_TITLE = 'Account deactivated';
const DEACTIVATED_MESSAGE =
  'Your account has been deactivated by an administrator. Contact support if you think this is a mistake.';

// Reads the profile doc once to see whether an admin has deactivated the
// account. Used right after sign-in, before the 2FA step, so a deactivated
// user is never sent a verification code.
async function isAccountDisabled(uid) {
  const snapshot = await getDoc(doc(db, 'users', uid));
  return snapshot.exists() && snapshot.data()?.disabled === true;
}

// Single source of truth for "who is signed in" plus the auth actions
// screens need. Screens call these methods and handle their own loading/
// error UI; this context only owns the shared user/initializing state.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [role, setRole] = useState(null);
  const [twoFactorEnabled, setTwoFactorEnabledState] = useState(false);
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  // Stops the "Account deactivated" alert from showing twice when the
  // sign-in wrapper has already rejected the account itself.
  const deactivationHandledRef = useRef(false);

  useEffect(() => {
    const unsubscribe = authService.subscribeToAuthChanges((firebaseUser) => {
      setUser(firebaseUser);
      setInitializing(false);
      if (!firebaseUser) setNeedsTwoFactor(false);
    });
    return unsubscribe;
  }, []);

  // Track the signed-in user's Firestore profile doc live. This does two
  // jobs:
  //  1. Role — so navigation can route admins to the Admin stack. Missing
  //     role (or any value other than 'admin') is treated as a regular
  //     user. This is a routing convenience only; admin-only writes are
  //     enforced by Firestore rules.
  //  2. Deactivation — if an admin sets `disabled: true` on this profile,
  //     the user is signed out immediately, even mid-session. This also
  //     covers restoring a saved session on app launch.
  useEffect(() => {
    if (!user) {
      setRole(null);
      setTwoFactorEnabledState(false);
      return undefined;
    }

    const unsubscribe = authService.subscribeToUserDocument(user.uid, (data) => {
      if (data?.disabled) {
        if (!deactivationHandledRef.current) {
          deactivationHandledRef.current = true;
          showAlert(DEACTIVATED_TITLE, DEACTIVATED_MESSAGE);
        }
        authService.signOutUser();
        return;
      }
      deactivationHandledRef.current = false;
      setRole(data?.role || 'user');
      setTwoFactorEnabledState(!!data?.twoFactorEnabled);
    });
    return unsubscribe;
  }, [user]);

  const isAdmin = role === 'admin';

  // Shared post-sign-in checks for both sign-in paths:
  //  - A deactivated account is signed straight back out and the sign-in
  //    call throws, so the screen shows the message as a normal error.
  //  - A 2FA-enrolled account can't reach the app (AppNavigator gates on
  //    needsTwoFactor) until the emailed code is verified.
  // Restoring an already-signed-in session on app launch doesn't go
  // through here, so it doesn't re-prompt for 2FA every time the app
  // opens — the profile listener above still catches deactivation there.
  const finishSignIn = async (signedInUser) => {
    if (await isAccountDisabled(signedInUser.uid)) {
      deactivationHandledRef.current = true;
      await authService.signOutUser();
      const error = new Error(DEACTIVATED_MESSAGE);
      error.code = 'auth/user-disabled';
      throw error;
    }
    if (await authService.getTwoFactorEnabled(signedInUser.uid)) setNeedsTwoFactor(true);
    return signedInUser;
  };

  const signIn = async (email, password) => {
    const signedInUser = await authService.signIn(email, password);
    return finishSignIn(signedInUser);
  };

  const signInWithGoogleIdToken = async (idToken) => {
    const signedInUser = await authService.signInWithGoogleIdToken(idToken);
    return finishSignIn(signedInUser);
  };

  const sendTwoFactorCode = () => twoFactorService.sendTwoFactorCode(user.email);
  const verifyTwoFactorCode = (code) => twoFactorService.verifyTwoFactorCode(user.email, code);
  const confirmTwoFactorLogin = () => setNeedsTwoFactor(false);
  const updateTwoFactorEnabled = (enabled) => authService.setTwoFactorEnabled(user.uid, enabled);

  const value = useMemo(
    () => ({
      user,
      initializing,
      role,
      isAdmin,
      needsTwoFactor,
      twoFactorEnabled,
      signIn,
      signUp: authService.signUp,
      signInWithGoogleIdToken,
      requestPasswordReset: authService.requestPasswordReset,
      verifyResetCode: authService.verifyResetCode,
      confirmReset: authService.confirmReset,
      changePassword: authService.changePassword,
      signOutUser: authService.signOutUser,
      sendTwoFactorCode,
      verifyTwoFactorCode,
      confirmTwoFactorLogin,
      updateTwoFactorEnabled,
    }),
    [user, initializing, role, isAdmin, needsTwoFactor, twoFactorEnabled],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}