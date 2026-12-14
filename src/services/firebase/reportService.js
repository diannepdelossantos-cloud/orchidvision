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

// User-reported issues and flagged content.
//
// Every report lives in a top-level reports/{reportId} collection:
//   type            see REPORT_TYPES
//   reason          one of the preset reasons picked in ReportIssueModal
//   details         optional free text from the user (`message` mirrors it
//                   for screens that read that field)
//   status          'open' -> 'in_review' -> 'resolved' | 'dismissed'
//   reporter*       who sent it
//   reportedUserId  whose content is being flagged (the scan owner; the
//                   reporter themselves for their own scan or an app problem)
//   scan*           snapshot of the flagged scan, copied in at report time so
//                   the report still makes sense even if the scan is deleted
//   adminNote       what the admin did about it
//
// The Firestore rules require a new report to be filed by the caller for
// themselves (reporterId == auth.uid), start as 'open' and carry an empty
// adminNote; only admins can read every report, change its status or
// delete it.

// Both branches' type keys are kept so every existing caller still works.
export const REPORT_TYPES = {
  wrong_result: 'Wrong result',
  wrong_diagnosis: 'Wrong diagnosis',
  inappropriate_image: 'Inappropriate image',
  app_problem: 'App problem',
  other: 'Other',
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
};
REPORT_REASONS.wrong_diagnosis = REPORT_REASONS.wrong_result;

export const REPORT_STATUSES = ['open', 'in_review', 'resolved', 'dismissed'];

export const REPORT_STATUS_META = {
  open: { label: 'Open', tone: 'severe' },
  in_review: { label: 'In review', tone: 'moderate' },
  resolved: { label: 'Resolved', tone: 'active' },
  dismissed: { label: 'Dismissed', tone: 'inactive' },
};

// Plain label map for screens that only need the text.
export const REPORT_STATUS_LABELS = Object.fromEntries(
  Object.entries(REPORT_STATUS_META).map(([key, meta]) => [key, meta.label]),
);

// The other branch called the middle status 'reviewing'. Map it so any
// caller or old document using that name still works.
function normalizeStatus(status) {
  return status === 'reviewing' ? 'in_review' : status;
}

function reportsCollection() {
  return collection(db, 'reports');
}

// Called by a signed-in user. `reporter` is the Firebase Auth user from
// useAuth(). `scan` is optional: { id, label, confidence, imageUrl, ownerId }.
// Accepts either { reason, details } or { message } so both versions of
// ReportIssueModal work.
export async function createReport(
  reporter,
  { type, reason = '', details, message, scan = null, reportedUserId = null },
) {
  if (!reporter) throw new Error('You need to be signed in to send a report.');
  if (!REPORT_TYPES[type]) throw new Error('Unknown report type.');
  if (REPORT_REASONS[type] && !reason) throw new Error('Pick a reason for the report.');

  const text = (details ?? message ?? '').trim();

  const ref = await addDoc(reportsCollection(), {
    type,
    reason,
    details: text,
    message: text,
    status: 'open',
    reporterId: reporter.uid,
    reporterName: reporter.displayName || reporter.email || '',
    reporterEmail: reporter.email || '',
    reportedUserId: reportedUserId || scan?.ownerId || reporter.uid,
    scanId: scan?.id || null,
    scanLabel: scan?.label || null,
    scanConfidence: typeof scan?.confidence === 'number' ? scan.confidence : null,
    scanImageUrl: scan?.imageUrl || null,
    scanOwnerId: scan ? scan.ownerId || reporter.uid : null,
    adminNote: '',
    reviewedBy: null,
    resolvedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

// Admin only (rules enforce it). Live list of every report, newest first.
// Old documents with status 'reviewing' come back as 'in_review'.
export function subscribeToAllReports(callback, onError) {
  return onSnapshot(
    query(reportsCollection(), orderBy('createdAt', 'desc')),
    (snapshot) => {
      callback(
        snapshot.docs.map((d) => {
          const data = d.data();
          return { id: d.id, ...data, status: normalizeStatus(data.status) };
        }),
      );
    },
    (error) => {
      console.error('[reportService] subscribeToAllReports failed', { code: error?.code, message: error?.message });
      onError?.(error);
    },
  );
}

// Admin: live count of reports still waiting on someone (open + in review).
// Drives the red number on the Reports tab.
export function subscribeToOpenReportCount(callback, onError) {
  return subscribeToAllReports(
    (reports) => callback(reports.filter((r) => r.status === 'open' || r.status === 'in_review').length),
    onError,
  );
}

// Admin: change status and/or note. Only the fields passed are written.
export async function updateReport(reportId, { status, adminNote, adminUid } = {}) {
  const patch = { updatedAt: serverTimestamp() };

  if (status) {
    const next = normalizeStatus(status);
    if (!REPORT_STATUSES.includes(next)) throw new Error('Unknown report status.');
    patch.status = next;
    patch.resolvedAt = next === 'resolved' || next === 'dismissed' ? serverTimestamp() : null;
  }
  if (typeof adminNote === 'string') patch.adminNote = adminNote.trim();
  if (adminUid) patch.reviewedBy = adminUid;

  await updateDoc(doc(db, 'reports', reportId), patch);
}

// Older name used by the other branch's admin screen.
export async function updateReportStatus(reportId, { status, adminNote, adminUid }) {
  await updateReport(reportId, { status, adminNote, adminUid });
}

// Admin: remove a report entirely (e.g. spam or a test entry).
export async function deleteReport(reportId) {
  await deleteDoc(doc(db, 'reports', reportId));
}