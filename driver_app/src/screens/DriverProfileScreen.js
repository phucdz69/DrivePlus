import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAuth } from '../context/AuthContext';
import NavigationName from '../constants/NavigationName';
import { getDriverCode, getDriverProfile, getMyAverageRating, getMyProfile } from '../services/driverApi';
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
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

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

  const handleShareCode = async () => {
    if (!driverCode) return;
    const result = await shareText(
      `Mã tài xế DrivePlus của tôi: ${driverCode}. Nhập mã này ở mục “Tài xế quen” trong ứng dụng DrivePlus để đặt xe riêng với tôi.`,
    );
    if (result === 'copied') notify('Đã sao chép', 'Đã sao chép mã tài xế. Gửi cho khách quen của bạn.');
    else if (result === 'failed') notify('Chưa chia sẻ được', `Bạn có thể đọc mã cho khách: ${driverCode}`);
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
              <Text style={styles.codeValue} selectable accessibilityLabel={`Mã tài xế ${driverCode}`}>
                {driverCode}
              </Text>
              <Text style={styles.codeHint}>
                Khách quen nhập mã này ở mục “Tài xế quen” để đặt xe riêng, đi dài ngày hoặc đi sân bay với bạn.
              </Text>
              <TouchableOpacity style={styles.codeButton} onPress={handleShareCode} accessibilityRole="button">
                <Ionicons name="share-social" size={18} color={colors.white} />
                <Text style={styles.codeButtonText}>Chia sẻ mã</Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.codeHint}>
              Chưa có mã tài xế. Hãy chạy file 015_favorite_drivers.sql trong Supabase để cấp mã cho bạn.
            </Text>
          )}
        </View>

        <Text style={styles.sectionTitle}>Thông tin tài xế</Text>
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
    </SafeAreaView>
  );
}
