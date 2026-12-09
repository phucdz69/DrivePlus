import { StyleSheet, Dimensions } from 'react-native';

const MAP_HEIGHT = Math.round(Dimensions.get('window').height * 0.38);
export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    padding: 6,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#2563EB',
  },
  headerRightPlaceholder: {
    width: 36,
  },
  // Phần dưới: bảng cuộn được, bo góc trên, chồng nhẹ lên bản đồ
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    marginTop: -20,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  // Phần trên: bản đồ cố định
  mapContainer: {
    height: MAP_HEIGHT,
    width: '100%',
  },
  map: {
    width: '100%',
    height: '100%',
  },
  locationCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 0,
    borderRadius: 16,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  indicatorCol: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    paddingVertical: 12,
  },
  blueDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: '#2563EB',
    backgroundColor: '#FFFFFF',
  },
  dashedLine: {
    width: 2,
    height: 30,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  orangeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#F97316',
  },
  inputCol: {
    flex: 1,
  },
  inputGroup: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  inputLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  textInput: {
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '500',
    paddingVertical: 2,
  },
  divider: {
    height: 8,
  },

  greenDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#16A34A',
  },

  // Danh sách điểm đón kiểu Xanh SM
  pickListContainer: {
    gap: 8,
  },
  pickupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  pickupBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  pickupBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  // Danh sách điểm đến kiểu Xanh SM
  destListContainer: {
    marginTop: 8,
    gap: 8,
  },
  destRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  destBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#EA580C',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  destBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  destTextBtn: {
    flex: 1,
    paddingVertical: 4,
  },
  destAddressText: {
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '500',
  },
  destActionBtn: {
    padding: 6,
    marginLeft: 2,
  },

  // Chọn ngày đón & giờ đón
  dateTimeRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    gap: 10,
  },
  dateTimeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dateTimeBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateTimeBtnText: {
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '600',
  },

  noteContainer: {
    marginHorizontal: 16,
    marginTop: 10,
  },
  noteInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#1E293B',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginHorizontal: 16,
    marginTop: 18,
    marginBottom: 10,
  },
  carList: {
    marginHorizontal: 16,
    gap: 10,
  },
  carCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  carCardSelected: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  carImage: {
    width: 60,
    height: 40,
    marginRight: 12,
    borderRadius: 6,
  },
  carInfo: {
    flex: 1,
  },
  carName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  carMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  metaText: {
    fontSize: 11,
    color: '#64748B',
  },
  metaDot: {
    fontSize: 10,
    color: '#94A3B8',
  },
  carPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  bottomRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  submitButton: {
    backgroundColor: '#0047FF',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // Modal Date/Time Picker
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  modalContent: {
    position: 'relative',
    zIndex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalCancelText: {
    fontSize: 16,
    color: '#64748B',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalDoneText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2563EB',
  },
    // Nhãn thời gian • quãng đường nổi trên bản đồ
  routeChip: {
    position: 'absolute',
    left: 16,
    bottom: 32,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  routeChipText: { fontSize: 13, fontWeight: '700', color: '#2563EB' },
});