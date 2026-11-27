import { StyleSheet, Dimensions } from 'react-native';

const MAP_HEIGHT = Math.round(Dimensions.get('window').height * 0.28);

export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },

  backButton: {
    padding: 6,
  },

  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0047FF',
  },

  headerRightPlaceholder: {
    width: 36,
  },

  // Bản đồ cố định phía trên
  mapContainer: {
    height: MAP_HEIGHT,
    width: '100%',
  },

  map: {
    width: '100%',
    height: '100%',
  },

  // Nhãn thời gian • quãng đường nổi trên bản đồ
  routeChip: {
    position: 'absolute',
    left: 16,
    bottom: 12,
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

  routeChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0047FF',
  },

  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },

  scrollContent: {
    padding: 16,
    paddingBottom: 30,
  },

  // Airport Selector Card
  airportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },

  airportLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },

  airportIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0047FF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  airportTextGroup: {
    flex: 1,
  },

  airportSubTitle: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 2,
  },

  airportName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },

  changeAirportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },

  changeAirportText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0047FF',
  },

  // Direction
  directionRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },

  directionCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },

  directionCardActive: {
    borderColor: '#0047FF',
    backgroundColor: '#EFF6FF',
  },

  directionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },

  directionRadio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },

  directionRadioActive: {
    borderColor: '#0047FF',
    backgroundColor: '#FFFFFF',
  },

  radioInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0047FF',
  },

  directionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },

  directionSub: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 8,
  },

  // Locations
  locationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },

  inputSection: {
    marginBottom: 8,
  },

  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 6,
  },

  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },

  inputField: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '500',
  },

  dashedDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 10,
    marginLeft: 26,
  },

  // Field Groups
  fieldGroup: {
    marginBottom: 12,
  },

  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },

  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },

  pickerBtnText: {
    fontSize: 14,
    color: '#1E293B',
    fontWeight: '500',
  },

  flightInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },

  // Car Selector
  carTypeRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },

  carTypeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },

  carTypeBtnActive: {
    borderColor: '#0047FF',
    backgroundColor: '#EFF6FF',
  },

  carTypeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  carTypeName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },

  // Switch options
  toggleList: {
    gap: 10,
    marginTop: 4,
    marginBottom: 10,
  },

  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },

  toggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },

  toggleIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },

  toggleTextGroup: {
    flex: 1,
  },

  toggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },

  toggleSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },

  // Footer
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },

  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0047FF',
    borderRadius: 12,
    paddingVertical: 14,
    gap: 8,
  },

  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // Modal Chọn Sân Bay
  airportModalContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  airportModalHeader: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  airportModalBackBtn: {
    padding: 6,
    marginRight: 12,
  },
  airportModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  searchBoxContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#1E293B',
  },
  modalScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 30,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
    marginTop: 8,
    marginBottom: 10,
  },

  // Nearest Airport Card
  nearestCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  nearestLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  airportIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  nearestTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  nearestSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  locationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 4,
  },
  locationBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1D4ED8',
  },

  // Other Airports List Card
  otherCardList: {
    gap: 10,
  },
  otherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  otherCityName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  otherAirportDetail: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },

  // Date / Time Modal
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },

  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 24,
  },

  modalPickerHeader: {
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

  modalPickerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },

  modalDoneText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0047FF',
  },
});