import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { updateMyProfile } from '../services/authService';
import { styles } from './ProfileScreen.styles';

const isVnPhone = (v) => /^0\d{9}$/.test(v.trim());

export default function ProfileScreen() {
  const { profile, refreshProfile } = useAuth();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const initial = (profile?.full_name || 'U').charAt(0).toUpperCase();
  const isDirty =
    fullName.trim() !== (profile?.full_name ?? '') ||
    phone.trim() !== (profile?.phone ?? '');

  const handleSave = async () => {
    if (!fullName.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập họ và tên.');
      return;
    }
    if (!isVnPhone(phone)) {
      Alert.alert('Thông báo', 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.');
      return;
    }

    setIsSaving(true);
    const { error } = await updateMyProfile(profile.id, { fullName, phone });
    if (error) {
      setIsSaving(false);
      Alert.alert('Không lưu được', error.message);
      return;
    }
    await refreshProfile();
    setIsSaving(false);
    Alert.alert('Thành công', 'Đã cập nhật thông tin của bạn.');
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
            style={styles.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Nhập họ và tên"
            placeholderTextColor="#94A3B8"
            autoCapitalize="words"
          />

          <Text style={styles.label}>Số điện thoại</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="Nhập số điện thoại"
            placeholderTextColor="#94A3B8"
            keyboardType="phone-pad"
          />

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
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}