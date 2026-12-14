import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import AdminHeader from '../../../components/AdminHeader';
import ModelsTab from './ModelsTab';
import ImagesTab from './ImagesTab';
import MetricsTab from './MetricsTab';
import * as adminService from '../../../services/firebase/adminService';
import * as diseasesService from '../../../services/firebase/diseasesService';
import * as monitorService from '../../../services/firebase/monitorService';
import { showAlert } from '../../../utils/showAlert';
import { SPACING, TYPOGRAPHY } from '../../../utils/theme';
import {
  LOW_CONFIDENCE_THRESHOLD,
  activeScans,
  buildLabelNameMap,
  buildUserNameMap,
  isValidConfidence,
  resolveLabelName,
  toDate,
} from '../../../utils/adminStats';

const TABS = ['Models', 'Images', 'Metrics'];

// Dataset & Model screen. Everything here is real data:
//   Models  — the model bundled in the app (utils/modelInfo.js) plus the
//             dataset record admins keep in modelOps/current.
//   Images  — a review queue of real user scans the classifier was unsure
//             about (confidence below LOW_CONFIDENCE_THRESHOLD). Approving
//             marks a scan as a candidate for the next Roboflow dataset
//             version; the decision is saved on the scan (reviewStatus).
//   Metrics — dataset size per version (datasetVersions), totals and the
//             retraining schedule (modelOps), accuracy from modelInfo.js.
//
// The model ships inside the app as .tflite files, so there is no
// "deploy" here: a new model means retraining and releasing a new build.
export default function AdminDataScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('Models');

  const [scans, setScans] = useState([]);
  const [users, setUsers] = useState([]);
  const [diseases, setDiseases] = useState([]);
  const [modelOps, setModelOps] = useState(null);
  const [datasetVersions, setDatasetVersions] = useState([]);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    const unsubscribeScans = adminService.subscribeToAllScans(setScans, setLoadError);
    const unsubscribeUsers = adminService.subscribeToAllUsers(setUsers, setLoadError);
    const unsubscribeDiseases = diseasesService.subscribeToAllDiseases(setDiseases);
    const unsubscribeOps = monitorService.subscribeToModelOps(setModelOps, setLoadError);
    const unsubscribeVersions = monitorService.subscribeToDatasetVersions(setDatasetVersions, setLoadError);
    return () => {
      unsubscribeScans();
      unsubscribeUsers();
      unsubscribeDiseases();
      unsubscribeOps();
      unsubscribeVersions();
    };
  }, []);

  // Low-confidence, non-deleted scans with a photo, newest first, each
  // tagged with its review status ('pending' when an admin hasn't decided).
  const candidates = useMemo(() => {
    const labelNames = buildLabelNameMap(diseases);
    const userNames = buildUserNameMap(users);
    return activeScans(scans)
      .filter(
        (scan) =>
          !!scan.imageUrl &&
          isValidConfidence(scan.confidence) &&
          scan.confidence < LOW_CONFIDENCE_THRESHOLD,
      )
      .map((scan) => ({
        id: scan.id,
        imageUrl: scan.imageUrl,
        title: scan.plantName || scan.name || 'Untitled scan',
        rawLabel: scan.label,
        labelName: resolveLabelName(scan.label, labelNames),
        confidence: scan.confidence,
        userName: userNames.get(scan.userId) || 'Unknown user',
        date: toDate(scan.createdAt),
        reviewStatus: scan.reviewStatus || 'pending',
      }))
      .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
  }, [scans, users, diseases]);

  const pendingCount = candidates.filter((c) => c.reviewStatus === 'pending').length;
  const approvedCount = candidates.filter((c) => c.reviewStatus === 'approved').length;

  const setReview = async (scanId, status) => {
    try {
      await adminService.setScanReviewStatus(scanId, status, user?.uid);
    } catch (error) {
      showAlert('Could not update', error?.message || 'Please try again.');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <AdminHeader title="Dataset & Model" subtitle="Bundled model, review queue and dataset metrics" />

      {!!loadError && (
        <Text style={[styles.loadError, { color: colors.danger }]}>
          Couldn't load dataset data. Check your connection and admin permissions.
        </Text>
      )}

      <View style={[styles.tabRow, { borderColor: colors.border }]}>
        {TABS.map((tab) => {
          const active = activeTab === tab;
          return (
            <TouchableOpacity key={tab} style={styles.tabButton} onPress={() => setActiveTab(tab)}>
              <Text style={[styles.tabText, { color: active ? colors.primary : colors.textSecondary }]}>
                {tab}
                {tab === 'Images' && pendingCount > 0 ? ` (${pendingCount})` : ''}
              </Text>
              {active && <View style={[styles.tabIndicator, { backgroundColor: colors.primary }]} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {activeTab === 'Models' && <ModelsTab modelOps={modelOps} />}
      {activeTab === 'Images' && (
        <ImagesTab
          candidates={candidates}
          onApprove={(id) => setReview(id, 'approved')}
          onReject={(id) => setReview(id, 'rejected')}
          onReset={(id) => setReview(id, null)}
        />
      )}
      {activeTab === 'Metrics' && (
        <MetricsTab
          modelOps={modelOps}
          datasetVersions={datasetVersions}
          pendingCount={pendingCount}
          approvedCount={approvedCount}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadError: { ...TYPOGRAPHY.caption, paddingHorizontal: SPACING.xl, marginBottom: SPACING.sm },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabButton: { marginRight: SPACING.lg, paddingBottom: SPACING.sm, alignItems: 'center' },
  tabText: { ...TYPOGRAPHY.body, fontWeight: '700' },
  tabIndicator: { height: 2, width: '100%', borderRadius: 1, marginTop: SPACING.sm },
});