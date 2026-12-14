import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import BarChart from '../../../components/charts/BarChart';
import { ACTIVE_MODEL } from '../../../utils/modelInfo';
import { buildDatasetGrowth, formatShortDate, niceCeiling, toDate } from '../../../utils/adminStats';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../../utils/theme';

// Dataset metrics, all from real sources:
//   modelOps/current     total images + retraining date (admin-recorded in
//                        Monitor → Dataset & Retraining after each Roboflow run)
//   datasetVersions      one point per recorded dataset version
//   modelInfo.js         test accuracy of the bundled model
//   scans.reviewStatus   review queue counts (Images tab)
export default function MetricsTab({ modelOps, datasetVersions, pendingCount, approvedCount }) {
  const { colors } = useTheme();

  const growth = useMemo(() => buildDatasetGrowth(datasetVersions), [datasetVersions]);
  const growthMax = useMemo(() => niceCeiling(growth.map((g) => g.value)), [growth]);

  const rows = [
    {
      icon: 'server-outline',
      label: 'Total Labeled Images',
      value: modelOps?.totalImages != null ? modelOps.totalImages.toLocaleString() : 'Not recorded',
    },
    { icon: 'time-outline', label: 'Pending Review', value: String(pendingCount) },
    { icon: 'checkmark-done-outline', label: 'Approved for Next Dataset', value: String(approvedCount) },
    {
      icon: 'trending-up-outline',
      label: 'Current Accuracy',
      value: typeof ACTIVE_MODEL.accuracy === 'number' ? `${ACTIVE_MODEL.accuracy}%` : 'Pending',
    },
    {
      icon: 'refresh-outline',
      label: 'Next Retrain',
      value: formatShortDate(toDate(modelOps?.nextRetrainAt)) || 'Not scheduled',
    },
  ];

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Dataset Size by Version</Text>
        {growth.length > 0 ? (
          <BarChart data={growth} yMin={0} yMax={growthMax} color={colors.primary} textColor={colors.textSecondary} />
        ) : (
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            No dataset versions recorded yet. Add one in Monitor → Dataset & Retraining.
          </Text>
        )}
      </View>

      {rows.map((row) => (
        <View key={row.label} style={[styles.statCard, { backgroundColor: colors.surface }]}>
          <View style={[styles.statIcon, { backgroundColor: colors.background }]}>
            <Ionicons name={row.icon} size={18} color={colors.primary} />
          </View>
          <View style={styles.statText}>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{row.label}</Text>
            <Text style={[styles.statValue, { color: colors.textPrimary }]}>{row.value}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.xl },
  card: { borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md },
  cardTitle: { ...TYPOGRAPHY.body, fontWeight: '700', marginBottom: SPACING.md },
  emptyText: { ...TYPOGRAPHY.caption, paddingVertical: SPACING.sm },
  statCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  statIcon: { width: 36, height: 36, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center' },
  statText: { flex: 1 },
  statLabel: { ...TYPOGRAPHY.caption },
  statValue: { ...TYPOGRAPHY.h2, marginTop: 2 },
});