import { StyleSheet } from 'react-native';
import { colors, radius, typography } from '../../theme';

export const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primary: { backgroundColor: colors.velocityBlue },
  success: { backgroundColor: colors.success },
  danger: { backgroundColor: colors.danger },
  outline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate200 },
  disabled: { opacity: 0.65 },
  text: { ...typography.cta, color: colors.white },
  textOutline: { ...typography.cta, color: colors.slate600 },
});
