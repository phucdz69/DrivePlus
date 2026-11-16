import { StyleSheet } from 'react-native';
import { colors, radius, screenPadding, typography } from '../theme';

export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },
  // Sheet đè lên bản đồ 20px, giống BookingCarScreen của user_app.
  sheet: {
    flex: 1,
    marginTop: -20,
    backgroundColor: colors.slate50,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  sheetContent: { padding: screenPadding, paddingBottom: 24 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  service: { ...typography.section, color: colors.slate900 },
  routeChip: { ...typography.caption, color: colors.slate500, marginBottom: 12 },
  card: { marginBottom: 12 },
  label: { ...typography.micro, color: colors.slate500 },
  address: { ...typography.body, fontWeight: '600', color: colors.slate800, marginTop: 4 },
  price: { ...typography.price, color: colors.slate900, marginTop: 10 },
  contactRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  contactButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.blue50,
  },
  contactText: { ...typography.body, fontWeight: '600', color: colors.blue600 },
  cancelLink: { alignSelf: 'center', padding: 12 },
  cancelText: { ...typography.body, fontWeight: '600', color: colors.danger },
});
