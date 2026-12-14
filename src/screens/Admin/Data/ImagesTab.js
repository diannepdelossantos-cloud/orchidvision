import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { LOW_CONFIDENCE_THRESHOLD, formatConfidence, formatShortDate } from '../../../utils/adminStats';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../../utils/theme';

const FILTERS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

// Review queue of real user scans the classifier was unsure about. Approve =
// worth labeling and adding to the next Roboflow dataset version; Reject =
// not useful (blurry, not an orchid, duplicate). Decisions are saved on the
// scan document, so they survive reloads and are shared between admins.
// Training images themselves are uploaded and labeled in Roboflow, not here.
export default function ImagesTab({ candidates, onApprove, onReject, onReset }) {
  const { colors } = useTheme();
  const [filter, setFilter] = useState('pending');

  const counts = {
    pending: candidates.filter((c) => c.reviewStatus === 'pending').length,
    approved: candidates.filter((c) => c.reviewStatus === 'approved').length,
    rejected: candidates.filter((c) => c.reviewStatus === 'rejected').length,
  };
  const visible = candidates.filter((c) => c.reviewStatus === filter);

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={[styles.notice, { backgroundColor: colors.primary + '0D' }]}>
        <Ionicons name="flask-outline" size={16} color={colors.primary} />
        <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
          User scans below {Math.round(LOW_CONFIDENCE_THRESHOLD * 100)}% confidence. Approve the
          ones worth labeling in Roboflow for the next dataset version.
        </Text>
      </View>

      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              onPress={() => setFilter(f.key)}
              style={[
                styles.filterChip,
                { borderColor: active ? colors.primary : colors.border },
                active && { backgroundColor: colors.primary + '1A' },
              ]}
            >
              <Text style={[styles.filterText, { color: active ? colors.primary : colors.textSecondary }]}>
                {f.label} ({counts[f.key]})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {visible.map((item) => {
        const confidence = formatConfidence(item.confidence);
        const date = formatShortDate(item.date);
        return (
          <View key={item.id} style={[styles.reviewCard, { backgroundColor: colors.surface }]}>
            <View style={styles.reviewTopRow}>
              <Image source={{ uri: item.imageUrl }} style={styles.thumb} resizeMode="cover" />
              <View style={styles.reviewInfo}>
                <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.reviewMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                  Predicted{' '}
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>{item.labelName}</Text>
                  {confidence ? ` · ${confidence}` : ''}
                </Text>
                <Text style={[styles.reviewMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.userName}
                  {date ? ` · ${date}` : ''}
                  {item.rawLabel ? ` · ${item.rawLabel}` : ''}
                </Text>
              </View>
            </View>

            {item.reviewStatus === 'pending' ? (
              <View style={styles.reviewActions}>
                <TouchableOpacity
                  style={[styles.approveButton, { backgroundColor: colors.primary }]}
                  onPress={() => onApprove(item.id)}
                >
                  <Ionicons name="checkmark-circle-outline" size={16} color={colors.textInverse} />
                  <Text style={[styles.approveText, { color: colors.textInverse }]}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.rejectButton, { borderColor: colors.danger }]}
                  onPress={() => onReject(item.id)}
                >
                  <Ionicons name="close" size={16} color={colors.danger} />
                  <Text style={[styles.rejectText, { color: colors.danger }]}>Reject</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity onPress={() => onReset(item.id)} style={styles.undoButton}>
                <Ionicons name="arrow-undo-outline" size={14} color={colors.textSecondary} />
                <Text style={[styles.undoText, { color: colors.textSecondary }]}>Move back to pending</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {visible.length === 0 && (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          {filter === 'pending'
            ? 'Nothing pending review. Low-confidence scans will appear here.'
            : `No ${filter} scans yet.`}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.xl },
  notice: {
    flexDirection: 'row',
    gap: SPACING.sm,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  noticeText: { ...TYPOGRAPHY.caption, flex: 1, lineHeight: 17 },
  filterRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  filterChip: { borderWidth: 1, borderRadius: RADIUS.pill, paddingHorizontal: SPACING.md, paddingVertical: 4 },
  filterText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  reviewCard: { borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.sm },
  reviewTopRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.sm },
  thumb: { width: 56, height: 56, borderRadius: RADIUS.sm },
  reviewInfo: { flex: 1 },
  title: { ...TYPOGRAPHY.body, fontWeight: '700' },
  reviewMeta: { ...TYPOGRAPHY.caption },
  reviewActions: { flexDirection: 'row', gap: SPACING.sm },
  approveButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.pill,
  },
  approveText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  rejectButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  rejectText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  undoButton: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  undoText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  emptyText: { ...TYPOGRAPHY.body, textAlign: 'center', marginTop: SPACING.lg },
});