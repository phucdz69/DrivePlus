import { StyleSheet } from 'react-native';
import { colors, radius, typography } from '../../theme';

export const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { ...typography.cta, color: colors.slate900 },
  close: { ...typography.cta, color: colors.slate500 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate100,
  },
  rowText: { flex: 1, paddingRight: 8 },
  rowLabel: { ...typography.body, color: colors.slate800 },
  rowHint: { ...typography.caption, color: colors.slate500, marginTop: 2 },
});
