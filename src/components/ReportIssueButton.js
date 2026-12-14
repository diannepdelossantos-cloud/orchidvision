import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import FormModal from './FormModal';
import PrimaryButton from './PrimaryButton';
import * as reportService from '../services/firebase/reportService';
import { showAlert } from '../utils/showAlert';
import { humanizeLabel } from '../utils/diseaseInfo';
import { RADIUS, SPACING, TYPOGRAPHY } from '../utils/theme';

const MAX_DETAILS = 500;

// A self-contained "Report" button + form, so a screen only needs one line
// to let users flag something:
//
//   Scan result (misclassification):
//     <ReportIssueButton
//       type="wrong_result"
//       result={result}
//       getScanRecord={() => scanRecordPromiseRef.current}
//     />
//
//   Settings (general problem):
//     <ReportIssueButton type="app_problem" variant="row" />
//
// Variants: 'link' (red text button), 'row' (card row for Settings) and
// 'subtle' (grey underlined "Report this result" under a scan result).
//
// `getScanRecord` returns the { id, imageUrl } promise for the saved scan,
// if there is one, so the admin sees the exact photo that was flagged
// without uploading it a second time. When the scan hasn't been saved, the
// report still goes through with the label and confidence only (the admin
// Reports panel says so).
export default function ReportIssueButton({
  type = 'app_problem',
  result = null,
  getScanRecord = null,
  variant = 'link',
  label,
  style,
}) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const [visible, setVisible] = useState(false);
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  const reasons = reportService.REPORT_REASONS[type] || reportService.REPORT_REASONS.app_problem;
  const isWrongResult = type === 'wrong_result';
  const buttonLabel = label || (isWrongResult ? 'Report incorrect result' : 'Report a problem');
  const title = isWrongResult ? 'Report incorrect result' : 'Report a problem';

  const close = () => {
    setVisible(false);
    setReason(null);
    setDetails('');
    setError(null);
  };

  const handleSubmit = async () => {
    if (!reason) {
      setError('Pick a reason.');
      return;
    }
    if (reason === 'Other' && !details.trim()) {
      setError('Tell us a little about the problem.');
      return;
    }
    setError(null);
    setSending(true);
    try {
      let scan = null;
      if (isWrongResult && result?.top) {
        // The scan record may still be uploading or may have failed; the
        // report is still useful without it, so don't block on errors.
        let record = null;
        try {
          record = getScanRecord ? await getScanRecord() : null;
        } catch (e) {
          console.warn('[ReportIssueButton] scan record unavailable', { message: e?.message });
        }
        scan = {
          id: record?.id || null,
          imageUrl: record?.imageUrl || null,
          label: result.top.label,
          confidence: result.top.score,
          ownerId: user?.uid,
        };
      }

      await reportService.createReport(user, { type, reason, details, scan });
      close();
      showAlert('Report sent', 'Thanks — an administrator will review it.');
    } catch (e) {
      setError(e?.message || 'Could not send the report. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {variant === 'row' ? (
        <TouchableOpacity
          onPress={() => setVisible(true)}
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
        >
          <Ionicons name="flag-outline" size={18} color={colors.textPrimary} />
          <Text style={[styles.rowText, { color: colors.textPrimary }]}>{buttonLabel}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : variant === 'subtle' ? (
        <TouchableOpacity onPress={() => setVisible(true)} style={[styles.link, style]}>
          <Ionicons name="flag-outline" size={15} color={colors.textSecondary} />
          <Text style={[styles.subtleText, { color: colors.textSecondary }]}>{buttonLabel}</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity onPress={() => setVisible(true)} style={[styles.link, style]}>
          <Ionicons name="flag-outline" size={15} color={colors.danger} />
          <Text style={[styles.linkText, { color: colors.danger }]}>{buttonLabel}</Text>
        </TouchableOpacity>
      )}

      <FormModal visible={visible} title={title} onClose={close}>
        {isWrongResult && result?.top && (
          <View style={[styles.scanSummary, { backgroundColor: colors.background }]}>
            <Text style={[styles.scanSummaryLabel, { color: colors.textSecondary }]}>Result you're reporting</Text>
            <Text style={[styles.scanSummaryValue, { color: colors.textPrimary }]}>
              {humanizeLabel(result.top.label) || 'Unknown'} · {(result.top.score * 100).toFixed(1)}%
            </Text>
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>What's wrong?</Text>
        <View style={styles.reasonList}>
          {reasons.map((option) => {
            const selected = reason === option;
            return (
              <TouchableOpacity
                key={option}
                onPress={() => setReason(option)}
                style={[
                  styles.reasonOption,
                  { borderColor: selected ? colors.primary : colors.border },
                  selected && { backgroundColor: colors.primary + '1A' },
                ]}
              >
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={selected ? colors.primary : colors.textSecondary}
                />
                <Text style={[styles.reasonText, { color: colors.textPrimary }]}>{option}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>
          Details {reason === 'Other' ? '' : '(optional)'}
        </Text>
        <TextInput
          style={[
            styles.detailsInput,
            { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background },
          ]}
          placeholder={
            isWrongResult
              ? 'e.g. The leaf has brown spots but it said healthy.'
              : 'What happened, and what were you trying to do?'
          }
          placeholderTextColor={colors.textSecondary}
          value={details}
          onChangeText={(text) => setDetails(text.slice(0, MAX_DETAILS))}
          multiline
          textAlignVertical="top"
        />
        <Text style={[styles.counter, { color: colors.textSecondary }]}>
          {details.length}/{MAX_DETAILS}
        </Text>

        {!!error && <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>}

        <PrimaryButton
          title="Send report"
          onPress={handleSubmit}
          loading={sending}
          colors={colors}
          style={styles.submit}
        />
      </FormModal>
    </>
  );
}

const styles = StyleSheet.create({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  linkText: { ...TYPOGRAPHY.caption, fontWeight: '700' },
  subtleText: { ...TYPOGRAPHY.caption, fontWeight: '600', textDecorationLine: 'underline' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
  },
  rowText: { ...TYPOGRAPHY.body, fontWeight: '600', flex: 1 },
  scanSummary: { borderRadius: RADIUS.md, padding: SPACING.md, marginBottom: SPACING.md },
  scanSummaryLabel: { ...TYPOGRAPHY.caption },
  scanSummaryValue: { ...TYPOGRAPHY.body, fontWeight: '700', marginTop: 2 },
  sectionLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: SPACING.xs,
  },
  reasonList: { gap: SPACING.xs, marginBottom: SPACING.md },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  reasonText: { ...TYPOGRAPHY.body, flex: 1 },
  detailsInput: {
    ...TYPOGRAPHY.body,
    minHeight: 96,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  counter: { ...TYPOGRAPHY.caption, textAlign: 'right', marginTop: 4, marginBottom: SPACING.sm },
  error: { ...TYPOGRAPHY.caption, textAlign: 'center', marginBottom: SPACING.sm },
  submit: { marginBottom: SPACING.lg },
});