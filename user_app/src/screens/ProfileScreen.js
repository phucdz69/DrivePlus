import React, { useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { updateMyProfile } from '../services/authService';
import { confirmAction, showAlert } from '../utils/notify';
import { styles } from './ProfileScreen.styles';

const isVnPhone = (v) => /^0\d{9}$/.test(v.trim());

export default function ProfileScreen() {
  const { profile, refreshProfile, logout } = useAuth();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ fullName: '', phone: '' });

  const initial = (profile?.full_name || 'U').charAt(0).toUpperCase();
  const isDirty =
    fullName.trim() !== (profile?.full_name ?? '') ||
    phone.trim() !== (profile?.phone ?? '');

  const handleSave = async () => {
    const errors = {};
    if (!fullName.trim()) errors.fullName = 'Vui lòng nhập họ và tên.';
    if (!isVnPhone(phone)) errors.phone = 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.';
    if (errors.fullName || errors.phone) {
      setFieldErrors({ fullName: errors.fullName || '', phone: errors.phone || '' });
      return;
    }
    setFieldErrors({ fullName: '', phone: '' });

    setIsSaving(true);
    const { error } = await updateMyProfile(profile.id, { fullName, phone });
    if (error) {
      setIsSaving(false);
      showAlert('Không lưu được', error.message);
      return;
    }
    await refreshProfile();
    setIsSaving(false);
    showAlert('Thành công', 'Đã cập nhật thông tin của bạn.');
  };

  const handleLogout = () => {
    confirmAction({
      title: 'Đăng xuất',
      message: 'Bạn có chắc muốn đăng xuất?',
      confirmText: 'Đăng xuất',
      cancelText: 'Hủy',
      destructive: true,
      onConfirm: async () => {
        setSigningOut(true);
        try {
          await logout();
        } catch (error) {
          showAlert('Không thể đăng xuất', error?.message || 'Vui lòng thử lại.');
        } finally {
          setSigningOut(false);
        }
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Hồ sơ của tôi</Text>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.avatarWrap}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
          </View>

          <Text style={styles.label}>Họ và tên</Text>
          <TextInput
            style={[styles.input, fieldErrors.fullName && styles.inputError]}
            value={fullName}
            onChangeText={(v) => {
              setFullName(v);
              if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: '' }));
            }}
            placeholder="Nhập họ và tên"
            placeholderTextColor="#94A3B8"
            autoCapitalize="words"
          />
          {fieldErrors.fullName ? <Text style={styles.fieldError}>{fieldErrors.fullName}</Text> : null}

          <Text style={styles.label}>Số điện thoại</Text>
          <TextInput
            style={[styles.input, fieldErrors.phone && styles.inputError]}
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: '' }));
            }}
            placeholder="Nhập số điện thoại"
            placeholderTextColor="#94A3B8"
            keyboardType="phone-pad"
          />
          {fieldErrors.phone ? <Text style={styles.fieldError}>{fieldErrors.phone}</Text> : null}

          <Text style={styles.label}>Email</Text>
          <View style={[styles.input, styles.inputDisabled]}>
            <Text style={styles.disabledText} numberOfLines={1}>
              {profile?.email ?? ''}
            </Text>
          </View>
          <Text style={styles.hint}>Email dùng để đăng nhập nên chưa thể thay đổi.</Text>

          <TouchableOpacity
            style={[styles.saveBtn, (!isDirty || isSaving) && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!isDirty || isSaving}
            activeOpacity={0.85}
          >
            <Text style={styles.saveBtnText}>{isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleLogout}
            disabled={signingOut}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            {signingOut ? (
              <ActivityIndicator color="#DC2626" />
            ) : (
              <Ionicons name="log-out-outline" size={20} color="#DC2626" />
            )}
            <Text style={styles.logoutBtnText}>{signingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}