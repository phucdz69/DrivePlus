import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAuth } from '../context/AuthContext';
import NavigationName from '../constants/NavigationName';
import {
  getDriverCode,
  getDriverProfile,
  getMyAverageRating,
  getMyProfile,
  updateMyDriverVehicle,
  updateMyProfile,
} from '../services/driverApi';
import { getErrorMessage } from '../utils/errors';
import { shareText } from '../utils/shareText';
import Card from '../components/ui/Card';
import { colors } from '../theme';
import { notify } from '../utils/notify';
import { styles } from './DriverProfileScreen.styles';

function InfoRow({ label, value }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value || 'Chưa cập nhật'}</Text>
    </View>
  );
}

function MenuRow({ icon, label, detail, onPress, right }) {
  return (
    <TouchableOpacity accessibilityRole="button" activeOpacity={0.75} onPress={onPress} style={styles.menuRow}>
      <View style={styles.menuIcon}>
        <Ionicons name={icon} size={19} color={colors.blue600} />
      </View>
      <View style={styles.menuCopy}>
        <Text style={styles.menuTitle}>{label}</Text>
        {detail ? <Text style={styles.menuDetail}>{detail}</Text> : null}
      </View>
      {right || <Ionicons name="chevron-forward" size={18} color={colors.slate400} />}
    </TouchableOpacity>
  );
}

export default function DriverProfileScreen({ navigation }) {
  const { user, signOut, enableBiometrics, disableBiometrics } = useAuth();
  const [profile, setProfile] = useState(null);
  const [driver, setDriver] = useState(null);
  const [rating, setRating] = useState(null);
  const [driverCode, setDriverCode] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const copyTimerRef = useRef(null);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    licenseClass: '',
    vehiclePlate: '',
    vehicleMake: '',
    vehicleModel: '',
    vehicleSeats: '',
  });

  const loadProfile = useCallback(async () => {
    setLoading(true);
    const [profileRes, driverRes, ratingRes, codeRes, preference] = await Promise.all([
      getMyProfile(),
      getDriverProfile(),
      getMyAverageRating(),
      getDriverCode(),
      AsyncStorage.getItem('driver_biometrics_enabled'),
    ]);
    if (profileRes.error || driverRes.error) {
      notify('Không tải được hồ sơ', 'Vui lòng kiểm tra kết nối và thử lại.');
    }
    setProfile(profileRes.data);
    setDriver(driverRes.data);
    setRating(ratingRes.data);
    setDriverCode(codeRes.data?.driver_code ?? null);
    setBiometricsEnabled(preference === 'true');
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile]),
  );

  const toggleBiometrics = async (enabled) => {
    try {
      if (enabled) {
        const [hasHardware, isEnrolled] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (!hasHardware || !isEnrolled) {
          throw new Error('Thiết bị chưa cài đặt vân tay hoặc Face ID.');
        }
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Xác nhận đăng nhập sinh trắc học',
          cancelLabel: 'Hủy',
        });
        if (!result.success) throw new Error('Xác thực sinh trắc học không thành công.');
        await enableBiometrics();
      } else {
        await disableBiometrics();
      }
      setBiometricsEnabled(enabled);
    } catch (error) {
      notify('Không đổi được cài đặt', error.message || 'Vui lòng thử lại.');
    }
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleShareCode = async () => {
    const cleanCode = String(driverCode || '').trim();
    if (!cleanCode) return;
    const result = await shareText(cleanCode);
    if (result === 'copied' || result === 'shared') {
      setCopiedCode(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCode(false), 2200);
      return;
    }
    notify('Chưa sao chép được', `Bạn có thể nhập thủ công mã: ${cleanCode}`);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      notify('Không thể đăng xuất', error.message || 'Vui lòng thử lại.');
    } finally {
      setSigningOut(false);
    }
  };

  const openEditModal = () => {
    setEditError('');
    setEditForm({
      fullName: profile?.full_name || user?.user_metadata?.full_name || '',
      phone: profile?.phone || '',
      licenseClass: driver?.license_class || '',
      vehiclePlate: driver?.vehicle_plate || '',
      vehicleMake: driver?.vehicle_make || '',
      vehicleModel: driver?.vehicle_model || '',
      vehicleSeats: driver?.vehicle_seats ? String(driver.vehicle_seats) : '',
    });
    setEditVisible(true);
  };

  const handleSaveProfile = async () => {
    setEditError('');
    const fullName = editForm.fullName.trim();
    const phone = editForm.phone.trim();
    if (!fullName) {
      const msg = 'Vui lòng nhập họ và tên.';
      setEditError(msg);
      notify('Thiếu thông tin', msg);
      return;
    }
    if (!/^0\d{9}$/.test(phone)) {
      const msg = 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.';
      setEditError(msg);
      notify('Số điện thoại không hợp lệ', msg);
      return;
    }
    if (editForm.vehicleSeats.trim()) {
      const seats = Number(editForm.vehicleSeats.trim());
      if (![4, 7, 16].includes(seats)) {
        const msg = 'Số chỗ ngồi hợp lệ là 4, 7 hoặc 16 chỗ (hoặc để trống).';
        setEditError(msg);
        notify('Thông tin xe không hợp lệ', msg);
        return;
      }
    }

    setSavingEdit(true);
    const [profRes, drvRes] = await Promise.all([
      updateMyProfile({ fullName, phone }),
      updateMyDriverVehicle({
        vehiclePlate: editForm.vehiclePlate,
        vehicleMake: editForm.vehicleMake,
        vehicleModel: editForm.vehicleModel,
        vehicleSeats: editForm.vehicleSeats,
        licenseClass: editForm.licenseClass,
      }),
    ]);
    setSavingEdit(false);

    if (profRes.error) {
      const msg = getErrorMessage(profRes.error, 'Không thể cập nhật thông tin cá nhân.');
      setEditError(msg);
      notify('Cập nhật thất bại', msg);
      return;
    }
    if (drvRes.error) {
      const msg = getErrorMessage(drvRes.error, 'Đã lưu họ tên/SĐT nhưng chưa lưu được thông tin xe.');
      setEditError(msg);
      notify('Lưu thông tin xe chưa thành công', msg);
      await loadProfile();
      return;
    }

    setEditVisible(false);
    await loadProfile();
    notify('Thành công', 'Đã cập nhật hồ sơ tài xế và thông tin phương tiện.');
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <ActivityIndicator size="large" color={colors.blue600} />
        <Text style={styles.loadingText}>Đang tải hồ sơ tài xế...</Text>
      </SafeAreaView>
    );
  }

  const name = profile?.full_name || user?.user_metadata?.full_name || 'Tài xế DrivePlus';
  const vehicleName = [driver?.vehicle_make, driver?.vehicle_model].filter(Boolean).join(' ');

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>Hồ sơ của tôi</Text>

        <Card style={styles.profileCard}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={34} color={colors.blue600} />
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.driverName}>{name}</Text>
            <Text style={styles.plateText}>{driver?.vehicle_plate || 'Chưa cập nhật biển số'}</Text>
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={15} color={colors.amber} />
              <Text style={styles.ratingText}>{rating != null ? Number(rating).toFixed(1) : '--'}</Text>
              <Text style={styles.ratingCaption}>Đánh giá trung bình 10 chuyến gần nhất</Text>
            </View>
          </View>
        </Card>

        <View style={styles.codeCard}>
          <Text style={styles.codeLabel}>MÃ TÀI XẾ CỦA BẠN</Text>
          {driverCode ? (
            <>
              <TouchableOpacity
                onPress={handleShareCode}
                activeOpacity={0.8}
                style={styles.codeCopyRow}
                accessibilityRole="button"
                accessibilityLabel={`Sao chép mã tài xế ${driverCode}`}
              >
                <Text style={styles.codeValue} selectable>
                  {driverCode}
                </Text>
              </TouchableOpacity>
              <Text style={styles.codeHint}>
                Khách quen nhập mã này ở mục “Tài xế quen” để đặt xe riêng, đi dài ngày hoặc đi sân bay với bạn.
              </Text>
              <TouchableOpacity
                style={[styles.codeButton, copiedCode && styles.codeButtonCopied]}
                onPress={handleShareCode}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Ionicons
                  name={copiedCode ? 'checkmark-circle' : 'copy-outline'}
                  size={18}
                  color={colors.white}
                />
                <Text style={styles.codeButtonText}>
                  {copiedCode ? `Đã sao chép: ${driverCode}` : 'Sao chép mã'}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.codeHint}>
              Chưa có mã tài xế. Hãy chạy file 015_favorite_drivers.sql trong Supabase để cấp mã cho bạn.
            </Text>
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Thông tin tài xế</Text>
          <TouchableOpacity onPress={openEditModal} style={styles.editButton} accessibilityRole="button">
            <Ionicons name="create-outline" size={16} color={colors.velocityBlue} />
            <Text style={styles.editButtonText}>Chỉnh sửa</Text>
          </TouchableOpacity>
        </View>
        <Card>
          <InfoRow label="Số điện thoại" value={profile?.phone} />
          <InfoRow label="Hạng GPLX" value={driver?.license_class} />
          <InfoRow label="Phương tiện" value={vehicleName} />
          <InfoRow label="Số chỗ" value={driver?.vehicle_seats ? `${driver.vehicle_seats} chỗ` : null} />
          <InfoRow
            label="Trạng thái hồ sơ"
            value={{ approved: 'Đã duyệt', pending: 'Chờ duyệt', suspended: 'Tạm khóa' }[driver?.status]}
          />
        </Card>

        <Text style={styles.sectionTitle}>Tài khoản & hỗ trợ</Text>
        <Card style={styles.menuCard}>
          <MenuRow
            icon="finger-print-outline"
            label="Xác thực sinh trắc học"
            detail="Ghi nhớ đăng nhập bằng Face ID / vân tay"
            right={
              <Switch
                value={biometricsEnabled}
                onValueChange={toggleBiometrics}
                trackColor={{ false: colors.gray300, true: colors.blue200 }}
                thumbColor={biometricsEnabled ? colors.velocityBlue : colors.gray50}
              />
            }
          />
          <View style={styles.separator} />
          <MenuRow
            icon="help-buoy-outline"
            label="Trung tâm trợ giúp"
            detail="Hướng dẫn quy trình công việc"
            onPress={() => navigation.getParent()?.navigate(NavigationName.DriverSupport)}
          />
        </Card>

        <TouchableOpacity
          activeOpacity={0.8}
          disabled={signingOut}
          onPress={handleSignOut}
          style={styles.signOutButton}
          accessibilityRole="button"
        >
          {signingOut ? (
            <ActivityIndicator color={colors.danger} />
          ) : (
            <Ionicons name="log-out-outline" size={20} color={colors.danger} />
          )}
          <Text style={styles.signOutText}>{signingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={editVisible} animationType="slide" transparent onRequestClose={() => setEditVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Cập nhật hồ sơ tài xế</Text>
              <TouchableOpacity onPress={() => setEditVisible(false)} disabled={savingEdit}>
                <Ionicons name="close" size={24} color={colors.slate600} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Họ và tên *</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.fullName}
                onChangeText={(v) => setEditForm((p) => ({ ...p, fullName: v }))}
                placeholder="Nguyễn Văn Tài"
                editable={!savingEdit}
              />
              <Text style={styles.inputLabel}>Số điện thoại *</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.phone}
                onChangeText={(v) => setEditForm((p) => ({ ...p, phone: v }))}
                placeholder="0912345678"
                keyboardType="phone-pad"
                editable={!savingEdit}
              />
              <Text style={styles.inputLabel}>Hạng GPLX</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.licenseClass}
                onChangeText={(v) => setEditForm((p) => ({ ...p, licenseClass: v }))}
                placeholder="VD: B2, C, A1"
                autoCapitalize="characters"
                editable={!savingEdit}
              />
              <Text style={styles.inputLabel}>Biển số xe</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.vehiclePlate}
                onChangeText={(v) => setEditForm((p) => ({ ...p, vehiclePlate: v }))}
                placeholder="VD: 29A-123.45"
                autoCapitalize="characters"
                editable={!savingEdit}
              />
              <Text style={styles.inputLabel}>Hãng xe</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.vehicleMake}
                onChangeText={(v) => setEditForm((p) => ({ ...p, vehicleMake: v }))}
                placeholder="VD: Toyota, VinFast"
                editable={!savingEdit}
              />
              <Text style={styles.inputLabel}>Dòng xe</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.vehicleModel}
                onChangeText={(v) => setEditForm((p) => ({ ...p, vehicleModel: v }))}
                placeholder="VD: Vios, VF5"
                editable={!savingEdit}
              />
              <Text style={styles.inputLabel}>Số chỗ ngồi</Text>
              <TextInput
                style={styles.textInput}
                value={editForm.vehicleSeats}
                onChangeText={(v) => setEditForm((p) => ({ ...p, vehicleSeats: v }))}
                placeholder="VD: 4, 7, 16"
                keyboardType="number-pad"
                editable={!savingEdit}
              />
              {editError ? <Text style={styles.modalError}>{editError}</Text> : null}
            </ScrollView>
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setEditVisible(false)}
                disabled={savingEdit}
              >
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, savingEdit && { opacity: 0.6 }]}
                onPress={handleSaveProfile}
                disabled={savingEdit}
              >
                {savingEdit ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>Lưu thay đổi</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
