import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

<<<<<<< HEAD
// User-reported issues and flagged content.
//
// Every report lives in a top-level reports/{reportId} collection:
//   type          'wrong_result' (a scan the user thinks was misclassified)
//                 or 'app_problem' (a general bug / account / content issue)
//   reason        one of the preset reasons picked in ReportIssueModal
//   details       optional free text from the user
//   status        'open' -> 'reviewing' -> 'resolved' | 'dismissed'
//   reporter*     who sent it
//   scan*         snapshot of the flagged scan (only for wrong_result), copied
//                 in at report time so the report still makes sense even if
//                 the scan is later deleted
//   adminNote     what the admin did about it
//
// Users can only create reports for themselves; only admins can read all
// reports and change their status (see firestore.rules).

export const REPORT_TYPES = {
  wrong_result: 'Wrong result',
  app_problem: 'App problem',
};

export const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'dismissed'];

export const REPORT_STATUS_LABELS = {
  open: 'Open',
  reviewing: 'Reviewing',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

export const REPORT_REASONS = {
  wrong_result: [
    'Wrong disease detected',
    'Healthy plant marked as diseased',
    'Diseased plant marked as healthy',
    'Not a Waling-Waling / not an orchid',
    'Other',
  ],
  app_problem: [
    'App crashed or froze',
    'Camera or scan not working',
    'Wrong or missing care information',
    'Account or sign-in problem',
    'Other',
  ],
=======
// User-reported issues / flagged content, in the top-level reports/{id}
// collection. The Firestore rules require a new report to be filed by the
// caller for themselves (reporterId == auth.uid), start as 'open' and carry
// an empty adminNote; only admins can read every report, change its status
// or delete it.

export const REPORT_STATUSES = ['open', 'in_review', 'resolved', 'dismissed'];

export const REPORT_STATUS_META = {
  open: { label: 'Open', tone: 'severe' },
  in_review: { label: 'In review', tone: 'moderate' },
  resolved: { label: 'Resolved', tone: 'active' },
  dismissed: { label: 'Dismissed', tone: 'inactive' },
};

export const REPORT_TYPES = {
  wrong_diagnosis: 'Wrong diagnosis',
  inappropriate_image: 'Inappropriate image',
  app_problem: 'App problem',
  other: 'Other',
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
};

function reportsCollection() {
  return collection(db, 'reports');
}

<<<<<<< HEAD
// `user` is the Firebase Auth user from useAuth(). `scan` is optional and
// only used for wrong_result reports:
//   { id, label, confidence, imageUrl, ownerId }
export async function createReport(user, { type, reason, details, scan }) {
  if (!user) throw new Error('You need to be signed in to send a report.');
  if (!REPORT_TYPES[type]) throw new Error('Unknown report type.');
  if (!reason) throw new Error('Pick a reason for the report.');

  const ref = await addDoc(reportsCollection(), {
    type,
    reason,
    details: (details || '').trim(),
    status: 'open',
    reporterId: user.uid,
    reporterEmail: user.email || '',
    reporterName: user.displayName || '',
=======
// Called by a signed-in user. `scan` is optional: when the report is about
// a scan result, a snapshot of it is stored so the admin sees what the user
// saw even if the scan is later deleted.
export async function createReport(
  reporter,
  { type, message, scan = null, reportedUserId = null },
) {
  const ref = await addDoc(reportsCollection(), {
    reporterId: reporter.uid,
    reporterName: reporter.displayName || reporter.email || '',
    reporterEmail: reporter.email || '',
    type,
    message: message || '',
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
    scanId: scan?.id || null,
    scanLabel: scan?.label || null,
    scanConfidence: typeof scan?.confidence === 'number' ? scan.confidence : null,
    scanImageUrl: scan?.imageUrl || null,
<<<<<<< HEAD
    scanOwnerId: scan?.ownerId || (scan ? user.uid : null),
    adminNote: '',
    reviewedBy: null,
=======
    // Whose content is being flagged (the scan owner). For a user reporting
    // their own scan result this is the reporter.
    reportedUserId: reportedUserId || reporter.uid,
    status: 'open',
    adminNote: '',
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

<<<<<<< HEAD
// Admin: live list of every report, newest first.
export function subscribeToAllReports(callback, onError) {
  const reportsQuery = query(reportsCollection(), orderBy('createdAt', 'desc'));
  return onSnapshot(
    reportsQuery,
    (snapshot) => {
      callback(snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })));
    },
=======
// Admin only (rules enforce it). Newest first.
export function subscribeToAllReports(callback, onError) {
  return onSnapshot(
    query(reportsCollection(), orderBy('createdAt', 'desc')),
    (snapshot) => callback(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
    (error) => {
      console.error('[reportService] subscribeToAllReports failed', { code: error?.code, message: error?.message });
      onError?.(error);
    },
  );
}

<<<<<<< HEAD
// Admin: live count of reports still waiting on someone (open + reviewing).
// Drives the red number on the Reports tab.
export function subscribeToOpenReportCount(callback, onError) {
  return subscribeToAllReports(
    (reports) => callback(reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length),
    onError,
  );
}

// Admin: move a report through its workflow and record what was done.
export async function updateReportStatus(reportId, { status, adminNote, adminUid }) {
  if (!REPORT_STATUSES.includes(status)) throw new Error('Unknown report status.');
  await updateDoc(doc(db, 'reports', reportId), {
    status,
    adminNote: (adminNote || '').trim(),
    reviewedBy: adminUid || null,
    updatedAt: serverTimestamp(),
  });
}

// Admin: remove a report entirely (e.g. spam or a test entry).
export async function deleteReport(reportId) {
  await deleteDoc(doc(db, 'reports', reportId));
}
=======
export async function updateReport(reportId, { status, adminNote }) {
  const patch = { updatedAt: serverTimestamp() };
  if (status) {
    patch.status = status;
    patch.resolvedAt = status === 'resolved' || status === 'dismissed' ? serverTimestamp() : null;
  }
  if (typeof adminNote === 'string') patch.adminNote = adminNote;
  await updateDoc(doc(db, 'reports', reportId), patch);
}

export async function deleteReport(reportId) {
  await deleteDoc(doc(db, 'reports', reportId));
}
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
