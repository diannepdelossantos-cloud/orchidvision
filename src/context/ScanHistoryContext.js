import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import * as scanRecordService from '../services/firebase/scanRecordService';

const ScanHistoryContext = createContext(null);

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Keeps the signed-in user's scan history in sync via a real-time listener,
// split into active vs. soft-deleted records, and exposes the actions the
// Profile History/Restore UI needs. Records live in the top-level
// scans/{scanId} collection, tagged with userId (see scanRecordService) —
// the same records the admin side reads. Mirrors ProfileContext's shape.
//
// `error` is set when the listener fails (missing index, rules, offline),
// so History can say so instead of showing an empty list.
export function ScanHistoryProvider({ children }) {
  const { user } = useAuth();
  const [allRecords, setAllRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Scan ids already being purged, so overlapping snapshots don't fire the
  // same permanent delete twice.
  const purgingRef = useRef(new Set());

  useEffect(() => {
    if (!user) {
      setAllRecords([]);
      setError(null);
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError(null);
    const unsubscribe = scanRecordService.subscribeToScanRecords(
      user.uid,
      (records) => {
        setAllRecords(records);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(err);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [user]);

  // No server cron purges expired soft-deletes, so sweep them opportunistically
  // whenever the list changes. Fire-and-forget: a failed purge is released
  // and retried on the next snapshot.
  useEffect(() => {
    if (!user) return;
    const now = Date.now();
    const expiredIds = allRecords
      .filter(
        (r) =>
          r.deletedAt?.toDate &&
          now - r.deletedAt.toDate().getTime() > RETENTION_MS &&
          !purgingRef.current.has(r.id),
      )
      .map((r) => r.id);
    if (expiredIds.length === 0) return;

    expiredIds.forEach((id) => purgingRef.current.add(id));
    scanRecordService
      .permanentlyDeleteScanRecords(user.uid, expiredIds)
      .catch(() => {})
      .finally(() => expiredIds.forEach((id) => purgingRef.current.delete(id)));
  }, [allRecords, user]);

  const records = useMemo(() => allRecords.filter((r) => !r.deletedAt), [allRecords]);
  const deletedRecords = useMemo(() => allRecords.filter((r) => !!r.deletedAt), [allRecords]);

  const addScanRecord = useCallback(
    (data) => scanRecordService.createScanRecord(user.uid, data),
    [user],
  );
  const deleteRecord = useCallback(
    (id) => scanRecordService.softDeleteScanRecord(user.uid, id),
    [user],
  );
  const restoreRecord = useCallback(
    (id) => scanRecordService.restoreScanRecord(user.uid, id),
    [user],
  );
  const permanentlyDelete = useCallback(
    (id) => scanRecordService.permanentlyDeleteScanRecord(user.uid, id),
    [user],
  );
  const permanentlyDeleteAll = useCallback(
    (ids) => scanRecordService.permanentlyDeleteScanRecords(user.uid, ids),
    [user],
  );

  const value = useMemo(
    () => ({
      records,
      deletedRecords,
      loading,
      error,
      addScanRecord,
      deleteRecord,
      restoreRecord,
      permanentlyDelete,
      permanentlyDeleteAll,
    }),
    [records, deletedRecords, loading, error, addScanRecord, deleteRecord, restoreRecord, permanentlyDelete, permanentlyDeleteAll],
  );

  return <ScanHistoryContext.Provider value={value}>{children}</ScanHistoryContext.Provider>;
}

export function useScanHistory() {
  const context = useContext(ScanHistoryContext);
  if (!context) {
    throw new Error('useScanHistory must be used within a ScanHistoryProvider');
  }
  return context;
}