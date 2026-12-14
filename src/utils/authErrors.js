// Translates Firebase Auth error codes into copy a user can act on.
// Falls back to the raw message for anything not explicitly mapped.
//
// Every "who are you" failure shares one message, so the sign-in screen
// never reveals whether an email has an account, had one that was deleted,
// or just got the password wrong.
const BAD_CREDENTIALS = 'Incorrect email or password.';

const MESSAGES = {
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/user-not-found': BAD_CREDENTIALS,
  'auth/wrong-password': BAD_CREDENTIALS,
  'auth/invalid-credential': BAD_CREDENTIALS,
  'auth/email-already-in-use': 'An account with that email already exists.',
  'auth/weak-password': 'Password must be at least 8 characters.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/expired-action-code': 'This reset link has expired. Please request a new one.',
  'auth/invalid-action-code': 'This reset link is invalid or has already been used.',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.',
};

export function getAuthErrorMessage(error) {
  // The screen shows friendly copy; the console keeps the real code so
  // problems can still be told apart while debugging.
  if (__DEV__) console.warn('[authErrors]', error?.code, error?.message);
  return MESSAGES[error?.code] || error?.message || 'Something went wrong. Please try again.';
}