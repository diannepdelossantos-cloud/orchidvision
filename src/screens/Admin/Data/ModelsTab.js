import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import Badge from '../../../components/Badge';
import { ACTIVE_MODEL } from '../../../utils/modelInfo';
import { MODEL_LABELS } from '../../../utils/modelLabels';
import { formatShortDate, toDate } from '../../../utils/adminStats';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../../utils/theme';

// The model bundled in this build. There is only ever one: the classifier
// and detector ship inside the app as .tflite files, so switching models
// means retraining and releasing a new build, not pressing a button here.
// Values come from utils/modelInfo.js (update it with each new build) and
// the dataset record in modelOps/current (Monitor tab → Dataset & Retraining).
export default function ModelsTab({ modelOps }) {
  const { colors } = useTheme();

  const accuracyText =
    typeof ACTIVE_MODEL.accuracy === 'number' ? `${ACTIVE_MODEL.accuracy}%` : 'Pending — not recorded yet';
  const trainedText =
    ACTIVE_MODEL.trainedOn || formatShortDate(toDate(modelOps?.lastTrainedAt)) || 'Not recorded';

  const rows = [
    { label: 'Classifier', value: ACTIVE_MODEL.classifierArchitecture, icon: 'git-network-outline' },
    { label: 'Detector', value: ACTIVE_MODEL.detectorArchitecture, icon: 'scan-outline' },
    { label: 'Test accuracy', value: accuracyText, icon: 'trending-up-outline' },
    { label: 'Trained on', value: trainedText, icon: 'calendar-outline' },
    { label: 'Dataset version', value: modelOps?.datasetVersion || 'Not recorded', icon: 'albums-outline' },
    {
      label: 'Training images',
      value: modelOps?.totalImages != null ? String(modelOps.totalImages) : 'Not recorded',
      icon: 'images-outline',
    },
  ];

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
        <View style={styles.topRow}>
          <Text style={[styles.version, { color: colors.textPrimary }]}>{ACTIVE_MODEL.version}</Text>
          <Badge label="Active" tone="active" />
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Bundled in this app build · runs on-device
        </Text>

        {rows.map((row, index) => (
          <View
            key={row.label}
            style={[
              styles.row,
              index < rows.length - 1 && [styles.rowDivider, { borderColor: colors.border }],
            ]}
          >
            <Ionicons name={row.icon} size={16} color={colors.primary} />
            <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{row.label}</Text>
            <Text style={[styles.rowValue, { color: colors.textPrimary }]}>{row.value}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: 'transparent' }]}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Classes ({MODEL_LABELS.length})
        </Text>
        <View style={styles.chipWrap}>
          {MODEL_LABELS.map((label) => (
            <View key={label} style={[styles.chip, { backgroundColor: colors.background }]}>
              <Text style={[styles.chipText, { color: colors.textPrimary }]}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.notice, { backgroundColor: colors.primary + '0D' }]}>
        <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
        <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
          To change the model, retrain it (Colab / Roboflow), replace the .tflite files, update
          modelInfo.js and release a new app build.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.xl },
  card: { borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md, borderWidth: 1.5 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  version: { ...TYPOGRAPHY.h2 },
  subtitle: { ...TYPOGRAPHY.caption, marginTop: 2, marginBottom: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { ...TYPOGRAPHY.caption, flex: 1 },
  rowValue: { ...TYPOGRAPHY.caption, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  sectionTitle: { ...TYPOGRAPHY.body, fontWeight: '700', marginBottom: SPACING.sm },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: { borderRadius: RADIUS.pill, paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  chipText: { ...TYPOGRAPHY.caption, fontWeight: '600' },
  notice: { flexDirection: 'row', gap: SPACING.sm, borderRadius: RADIUS.md, padding: SPACING.md },
  noticeText: { ...TYPOGRAPHY.caption, flex: 1, lineHeight: 17 },
});