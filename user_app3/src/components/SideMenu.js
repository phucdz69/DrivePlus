import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Animated,
  StyleSheet,
  Dimensions,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { confirmAction, showAlert } from '../utils/notify';

const MENU_WIDTH = Math.min(Dimensions.get('window').width * 0.78, 320);

const MenuItem = ({ icon, label, onPress, color = '#1F2937' }) => (
  <TouchableOpacity style={styles.item} onPress={onPress} activeOpacity={0.7}>
    <Ionicons name={icon} size={22} color={color} />
    <Text style={[styles.itemText, { color }]}>{label}</Text>
  </TouchableOpacity>
);

const SideMenu = ({ visible, onClose }) => {
const { profile, logout } = useAuth();
const navigation = useNavigation();
const [rendered, setRendered] = useState(false);
const translateX = useRef(new Animated.Value(-MENU_WIDTH)).current;
const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      Animated.parallel([
        Animated.timing(translateX, { toValue: 0, duration: 250, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateX, { toValue: -MENU_WIDTH, duration: 200, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(() => setRendered(false));
    }
  }, [visible]);

  const handleLogout = () => {
    confirmAction({
      title: 'Đăng xuất',
      message: 'Bạn có chắc muốn đăng xuất?',
      confirmText: 'Đăng xuất',
      cancelText: 'Hủy',
      destructive: true,
      onConfirm: async () => {
        onClose();
        await logout();
      },
    });
  };

  const comingSoon = () => showAlert('Thông báo', 'Tính năng đang được phát triển.');
  const initial = (profile?.full_name || 'U').charAt(0).toUpperCase();

  return (
    <Modal visible={rendered} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: fade }]} />
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />
        <Animated.View style={[styles.panel, { width: MENU_WIDTH, transform: [{ translateX }] }]}>
          <SafeAreaView style={{ flex: 1 }}>
            <View style={styles.profileBox}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <Text style={styles.name} numberOfLines={1}>
                {profile?.full_name || 'Người dùng'}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {profile?.email || ''}
              </Text>
            </View>

            <View style={styles.list}>
                <MenuItem
                icon="time-outline"
                label="Lịch sử hoạt động"
                onPress={() => {
                  onClose();
                  navigation.navigate(NavigationName.Activity);
                }}
              />
                <MenuItem
                icon="person-outline"
                label="Hồ sơ"
                onPress={() => {
                  onClose();
                  navigation.navigate(NavigationName.Profile);
                }}
              />
              <MenuItem icon="settings-outline" label="Cài đặt" onPress={comingSoon} />
              <MenuItem icon="moon-outline" label="Giao diện sáng/tối" onPress={comingSoon} />
            </View>

            <View style={styles.footer}>
              <MenuItem icon="log-out-outline" label="Đăng xuất" color="#DC2626" onPress={handleLogout} />
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
  },
    profileBox: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: { color: '#FFFFFF', fontSize: 22, fontWeight: 'bold' },
  name: { fontSize: 17, fontWeight: 'bold', color: '#1F2937' },
  email: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  list: { flex: 1, paddingTop: 8 },
  footer: { borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingVertical: 8 },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  itemText: { fontSize: 15, marginLeft: 14, fontWeight: '500' },
});

export default SideMenu;