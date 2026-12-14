import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import * as adminService from '../../services/firebase/adminService';
import * as reportService from '../../services/firebase/reportService';
import AdminHeader from '../../components/AdminHeader';
import Badge from '../../components/Badge';
import FormModal from '../../components/FormModal';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../utils/theme';
import { showAlert } from '../../utils/showAlert';
import { humanizeLabel } from '../../utils/diseaseInfo';
import { formatConfidence, toDate } from '../../utils/adminStats';

// Status keys match reportService.REPORT_STATUSES. The middle status is
// 'in_review' (reportService maps any old 'reviewing' documents to it).
const STATUS_TONES = {
  open: 'error',
  in_review: 'warn',
  resolved: 'active',
  dismissed: 'inactive',
};

const TYPE_TONES = {
  wrong_result: 'warn',
  wrong_diagnosis: 'warn',
  inappropriate_image: 'error',
  app_problem: 'info',
  other: 'info',
};

const FILTERS = [
  { key: 'open', label: 'Open' },
  { key: 'in_review', label: 'Reviewing' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'dismissed', label: 'Dismissed' },
  { key: 'all', label: 'All' },
];

const TYPE_FILTERS = [
  { key: 'all', label: 'All types' },
  { key: 'wrong_result', label: 'Wrong results' },
  { key: 'app_problem', label: 'App problems' },
];

// Both "wrong result" type keys (one per report form that has existed)
// count as misclassification reports.
const isWrongResult = (report) => report.type === 'wrong_result' || report.type === 'wrong_diagnosis';

// Reports from the preset-reason form have `reason` + `details`; older ones
// only have `message`. reportService now writes both text fields.
const reportTitle = (report) => report.reason || reportService.REPORT_TYPES[report.type] || 'Report';
const reportText = (report) => report.details || report.message || '';

function modelResultText(report) {
  const confidence = formatConfidence(report.scanConfidence);
  return `${humanizeLabel(report.scanLabel) || 'Unknown'}${confidence ? ` · ${confidence}` : ''}`;
}

function formatDateTime(value) {
  const date = toDate(value);
  if (!date) return 'Just now';
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

// Reports tab of the Admin Control Center: user-reported issues and flagged
// scans. Admins review each report, leave a note, and move it to Reviewing,
// Resolved, or Dismissed. For a flagged scan they can also delete the scan
// itself. Wrong-result reports double as the model's misclassification log.
export default function AdminReportsScreen() {
  const { colors } = useTheme();
  const { user: currentUser } = useAuth();
  const [reports, setReports] = useState([]);
  const [users, setUsers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('open');
  const [typeFilter, setTypeFilter] = useState('all');
  const [loadError, setLoadError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [adminNote, setAdminNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsubscribeReports = reportService.subscribeToAllReports(setReports, setLoadError);
    const unsubscribeUsers = adminService.subscribeToAllUsers(setUsers, () => {});
    return () => {
      unsubscribeReports();
      unsubscribeUsers();
    };
  }, []);

  // Look up reporter names from the users collection, so renamed users show
  // their current name. Falls back to whatever was stored on the report.
  const userNames = useMemo(() => {
    const map = {};
    users.forEach((u) => {
      map[u.uid || u.id] = u.fullName || u.email;
    });
    return map;
  }, [users]);

  const reporterLabel = (report) =>
    userNames[report.reporterId] || report.reporterName || report.reporterEmail || 'Unknown user';

  const counts = useMemo(() => {
    const result = { open: 0, in_review: 0, resolved: 0, dismissed: 0, all: reports.length };
    reports.forEach((r) => {
      if (result[r.status] != null) result[r.status] += 1;
    });
    return result;
  }, [reports]);

  const filtered = useMemo(
    () =>
      reports.filter(
        (r) =>
          (statusFilter === 'all' || r.status === statusFilter) &&
          (typeFilter === 'all' ||
            (typeFilter === 'wrong_result' ? isWrongResult(r) : r.type === typeFilter)),
      ),
    [reports, statusFilter, typeFilter],
  );

  // Keep the open modal in sync with live updates (e.g. another admin
  // changed the status while this one had it open).
  const selectedLive = selected ? reports.find((r) => r.id === selected.id) || selected : null;

  const openReport = (report) => {
    setSelected(report);
    setAdminNote(report.adminNote || '');
  };

  const closeReport = () => {
    setSelected(null);
    setAdminNote('');
  };

  const changeStatus = async (status) => {
    if (!selectedLive) return;
    setBusy(true);
    try {
      await reportService.updateReportStatus(selectedLive.id, {
        status,
        adminNote,
        adminUid: currentUser?.uid,
      });
      closeReport();
    } catch (error) {
      showAlert('Could not update report', error.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteScan = () => {
    if (!selectedLive?.scanId) return;
    showAlert(
      'Delete the flagged scan?',
      "This permanently removes the scan and its photo from the user's history. The report is kept and marked resolved.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete scan',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await adminService.deleteScan(selectedLive.scanId, selectedLive.scanOwnerId);
              const note = adminNote.trim()
                ? `${adminNote.trim()}\n(Flagged scan deleted.)`
                : 'Flagged scan deleted.';
              await reportService.updateReportStatus(selectedLive.id, {
                status: 'resolved',
                adminNote: note,
                adminUid: currentUser?.uid,
              });
              closeReport();
            } catch (error) {
              showAlert('Could not delete scan', error.message || 'Please try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const handleDeleteReport = () => {
    if (!selectedLive) return;
    showAlert('Delete this report?', "Use this for spam or test reports. This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await reportService.deleteReport(selectedLive.id);
            closeReport();
          } catch (error) {
            showAlert('Could not delete report', error.message || 'Please try again.');
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }) => (
    <TouchableOpacity
      onPress={() => openReport(item)}
      style={[styles.card, { backgroundColor: colors.surface }]}
      activeOpacity={0.8}
    >
      <View style={styles.cardTop}>
        <Badge label={reportService.REPORT_TYPES[item.type] || 'Report'} tone={TYPE_TONES[item.type] || 'info'} />
        <Badge
          label={reportService.REPORT_STATUS_LABELS[item.status] || item.status}
          tone={STATUS_TONES[item.status] || 'info'}
        />
      </View>

      <View style={styles.cardBody}>
        {item.scanImageUrl ? (
          <Image source={{ uri: item.scanImageUrl }} style={styles.thumb} />
        ) : isWrongResult(item) ? (
          <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: colors.background }]}>
            <Ionicons name="image-outline" size={18} color={colors.textSecondary} />
          </View>
        ) : null}
        <View style={styles.cardText}>
          <Text style={[styles.reason, { color: colors.textPrimary }]}>{reportTitle(item)}</Text>
          {isWrongResult(item) && !!item.scanLabel && (
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Model said {modelResultText(item)}
            </Text>
          )}
          {!!reportText(item) && (
            <Text style={[styles.details, { color: colors.textPrimary }]} numberOfLines={2}>
              {reportText(item)}
            </Text>
          )}
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {reporterLabel(item)} · {formatDateTime(item.createdAt)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <AdminHeader title="Reports" subtitle="User-reported issues & flagged scans" />

      {!!loadError && (
        <Text style={[styles.loadError, { color: colors.danger }]}>
          Couldn't load reports. Check your connection and admin permissions.
        </Text>
      )}

      <View style={styles.summaryRow}>
        {[
          { key: 'open', label: 'Open', icon: 'alert-circle-outline' },
          { key: 'in_review', label: 'Reviewing', icon: 'time-outline' },
          { key: 'resolved', label: 'Resolved', icon: 'checkmark-circle-outline' },
        ].map((card) => (
          <View key={card.key} style={[styles.summaryCard, { backgroundColor: colors.surface }]}>
            <Ionicons name={card.icon} size={16} color={colors.textSecondary} />
            <Text style={[styles.summaryValue, { color: colors.textPrimary }]}>{counts[card.key]}</Text>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>{card.label}</Text>
          </View>
        ))}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
        style={styles.chipScroll}
      >
        {FILTERS.map((chip) => {
          const active = statusFilter === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              onPress={() => setStatusFilter(chip.key)}
              style={[
                styles.chip,
                { borderColor: active ? colors.primary : colors.border },
                active && { backgroundColor: colors.primary + '1A' },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? colors.primary : colors.textSecondary }]}>
                {chip.label} ({counts[chip.key]})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.typeRow}>
        {TYPE_FILTERS.map((chip) => {
          const active = typeFilter === chip.key;
          return (
            <TouchableOpacity key={chip.key} onPress={() => setTypeFilter(chip.key)}>
              <Text
                style={[
                  styles.typeText,
                  { color: active ? colors.textPrimary : colors.textSecondary },
                  active && styles.typeTextActive,
                ]}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="checkmark-done-outline" size={28} color={colors.textSecondary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {statusFilter === 'open' ? 'No open reports. All caught up.' : 'No reports here.'}
            </Text>
          </View>
        }
      />

      <FormModal visible={!!selectedLive} title="Review report" onClose={closeReport}>
        {selectedLive && (
          <View>
            <View style={styles.modalBadges}>
              <Badge
                label={reportService.REPORT_TYPES[selectedLive.type] || 'Report'}
                tone={TYPE_TONES[selectedLive.type] || 'info'}
              />
              <Badge
                label={reportService.REPORT_STATUS_LABELS[selectedLive.status] || selectedLive.status}
                tone={STATUS_TONES[selectedLive.status] || 'info'}
              />
            </View>

            {!!selectedLive.scanImageUrl && (
              <Image source={{ uri: selectedLive.scanImageUrl }} style={styles.modalImage} resizeMode="cover" />
            )}

            <DetailRow label="Reason" value={reportTitle(selectedLive)} colors={colors} />
            {isWrongResult(selectedLive) && (
              <DetailRow label="Model result" value={modelResultText(selectedLive)} colors={colors} />
            )}
            <DetailRow label="Details" value={reportText(selectedLive) || 'No details given.'} colors={colors} />
            <DetailRow
              label="Reported by"
              value={`${reporterLabel(selectedLive)}${
                selectedLive.reporterEmail ? `\n${selectedLive.reporterEmail}` : ''
              }`}
              colors={colors}
            />
            <DetailRow label="Sent" value={formatDateTime(selectedLive.createdAt)} colors={colors} />
            {isWrongResult(selectedLive) && !selectedLive.scanId && (
              <Text style={[styles.note, { color: colors.textSecondary }]}>
                The scan wasn't saved to history, so there's no scan record to act on.
              </Text>
            )}

            <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>Admin note</Text>
            <TextInput
              style={[
                styles.noteInput,
                { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background },
              ]}
              placeholder="What did you do about it? (visible to admins only)"
              placeholderTextColor={colors.textSecondary}
              value={adminNote}
              onChangeText={setAdminNote}
              multiline
              textAlignVertical="top"
            />

            <View style={styles.actionGrid}>
              {selectedLive.status !== 'in_review' && (
                <ActionButton
                  label="Mark reviewing"
                  icon="time-outline"
                  onPress={() => changeStatus('in_review')}
                  disabled={busy}
                  color={colors.warning}
                />
              )}
              {selectedLive.status !== 'resolved' && (
                <ActionButton
                  label="Resolve"
                  icon="checkmark-circle-outline"
                  onPress={() => changeStatus('resolved')}
                  disabled={busy}
                  color={colors.primary}
                />
              )}
              {selectedLive.status !== 'dismissed' && (
                <ActionButton
                  label="Dismiss"
                  icon="close-circle-outline"
                  onPress={() => changeStatus('dismissed')}
                  disabled={busy}
                  color={colors.textSecondary}
                />
              )}
              {selectedLive.status !== 'open' && (
                <ActionButton
                  label="Reopen"
                  icon="refresh-outline"
                  onPress={() => changeStatus('open')}
                  disabled={busy}
                  color={colors.info}
                />
              )}
            </View>

            {!!selectedLive.scanId && (
              <TouchableOpacity
                onPress={handleDeleteScan}
                disabled={busy}
                style={[styles.dangerButton, { borderColor: colors.danger }]}
              >
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
                <Text style={[styles.dangerText, { color: colors.danger }]}>Delete flagged scan</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity onPress={handleDeleteReport} disabled={busy} style={styles.deleteReport}>
              <Text style={[styles.deleteReportText, { color: colors.textSecondary }]}>Delete report</Text>
            </TouchableOpacity>
          </View>
        )}
      </FormModal>
    </SafeAreaView>
  );
}

function DetailRow({ label, value, colors }) {
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

function ActionButton({ label, icon, onPress, disabled, color }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionButton, { borderColor: color, opacity: disabled ? 0.5 : 1 }]}
    >
      <Ionicons name={icon} size={16} color={color} />
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadError: { ...TYPOGRAPHY.caption, paddingHorizontal: SPACING.xl, marginBottom: SPACING.sm },
  summaryRow: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.xl, marginBottom: SPACING.md },
  summaryCard: { flex: 1, borderRadius: RADIUS.lg, padding: SPACING.md },
  summaryValue: { ...TYPOGRAPHY.h2, marginTop: SPACING.xs },
  summaryLabel: { ...TYPOGRAPHY.caption },
  chipScroll: { flexGrow: 0 },
  chipRow: { gap: SPACING.sm, paddingHorizontal: SPACING.xl, marginBottom: SPACING.sm },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: RADIUS.pill, borderWidth: 1 },
  chipText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  typeRow: { flexDirection: 'row', gap: SPACING.md, paddingHorizontal: SPACING.xl, marginBottom: SPACING.md },
  typeText: { ...TYPOGRAPHY.caption },
  typeTextActive: { fontWeight: '700', textDecorationLine: 'underline' },
  list: { paddingHorizontal: SPACING.xl, paddingBottom: SPACING.xl },
  card: { borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: SPACING.sm },
  cardBody: { flexDirection: 'row', gap: SPACING.sm },
  thumb: { width: 56, height: 56, borderRadius: RADIUS.sm },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, gap: 2 },
  reason: { ...TYPOGRAPHY.body, fontWeight: '700' },
  details: { ...TYPOGRAPHY.caption },
  meta: { ...TYPOGRAPHY.caption },
  empty: { alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xl },
  emptyText: { ...TYPOGRAPHY.body, textAlign: 'center' },
  modalBadges: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  modalImage: { width: '100%', height: 200, borderRadius: RADIUS.md, marginBottom: SPACING.md },
  detailRow: { marginBottom: SPACING.sm },
  detailLabel: { ...TYPOGRAPHY.caption },
  detailValue: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.caption, fontStyle: 'italic', marginBottom: SPACING.sm },
  sectionLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  noteInput: {
    ...TYPOGRAPHY.body,
    minHeight: 80,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.md },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  actionText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  dangerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  dangerText: { ...TYPOGRAPHY.body, fontWeight: '700' },
  deleteReport: { alignItems: 'center', paddingVertical: SPACING.sm, marginBottom: SPACING.lg },
  deleteReportText: { ...TYPOGRAPHY.caption, textDecorationLine: 'underline' },
});