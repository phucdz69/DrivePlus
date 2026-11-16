import { StyleSheet } from 'react-native';
import { colors, radius, typography } from '../../theme';

export const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 24,
    paddingBottom: 32,
  },
  title: { ...typography.section, color: colors.slate900, marginTop: 8 },
  service: { ...typography.caption, color: colors.slate500, marginTop: 2 },
  total: { ...typography.price, fontSize: 32, color: colors.slate900, marginVertical: 16 },
  row: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.slate100,
  },
  rowLabel: { ...typography.body, color: colors.slate500 },
  rowValue: { ...typography.body, fontWeight: '600', color: colors.slate800 },
  button: { alignSelf: 'stretch', marginTop: 16 },
});
