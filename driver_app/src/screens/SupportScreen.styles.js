import { StyleSheet } from 'react-native';
import { driverColors as DriverColors } from '../theme';

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: DriverColors.background },
  content: { paddingHorizontal: 18, paddingBottom: 30 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingBottom: 10 },
  backButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: DriverColors.surface, borderWidth: 1, borderColor: DriverColors.border, alignItems: 'center', justifyContent: 'center' },
  backButtonSpacer: { width: 38 },
  topBarTitle: { color: DriverColors.text, fontSize: 15, fontWeight: '800' },
  intro: { alignItems: 'center', paddingTop: 12, paddingBottom: 20 },
  introIcon: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: DriverColors.primaryLight, marginBottom: 11 },
  pageTitle: { color: DriverColors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  pageSubtitle: { color: DriverColors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6, maxWidth: 300 },
  guideHeading: { marginTop: 24, marginBottom: 10 },
  sectionTitle: { color: DriverColors.text, fontSize: 16, fontWeight: '800' },
  sectionCaption: { color: DriverColors.muted, fontSize: 11, marginTop: 4 },
  guideList: { gap: 9 },
  guideCard: { borderRadius: 16, backgroundColor: DriverColors.surface, borderWidth: 1, borderColor: DriverColors.border, overflow: 'hidden' },
  guideButton: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 12, paddingVertical: 10 },
  guideIcon: { width: 37, height: 37, borderRadius: 12, backgroundColor: DriverColors.primaryLight, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  guideTitle: { flex: 1, color: DriverColors.text, fontSize: 12, fontWeight: '700', lineHeight: 17, paddingRight: 8 },
  steps: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: DriverColors.border, paddingHorizontal: 13, paddingVertical: 11, gap: 11 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start' },
  stepNumber: { width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 9, marginTop: 1 },
  stepNumberText: { fontSize: 10, fontWeight: '800' },
  stepText: { flex: 1, color: DriverColors.textSecondary, fontSize: 11.5, lineHeight: 17 },
  footerNote: { color: DriverColors.muted, fontSize: 10.5, lineHeight: 16, textAlign: 'center', marginTop: 16, paddingHorizontal: 8 },
});
