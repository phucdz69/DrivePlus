import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import SideMenu from './SideMenu';

const Header = () => {
  const { profile } = useAuth();
  const [menuVisible, setMenuVisible] = useState(false);
  const initial = (profile?.full_name || 'U').charAt(0).toUpperCase();

  return (
    <View style={styles.headerContainer}>
      {/* Bên trái: Avatar (bấm để mở menu) + Tên DrivePlus */}
      <View style={styles.leftSection}>
        <TouchableOpacity style={styles.avatar} onPress={() => setMenuVisible(true)} activeOpacity={0.8}>
          <Text style={styles.avatarText}>{initial}</Text>
        </TouchableOpacity>
        <Text style={styles.appName}>DrivePlus</Text>
      </View>

      {/* Bên phải: Icon thông báo */}
      <TouchableOpacity style={styles.notificationBtn}>
        <Ionicons name="notifications-outline" size={24} color="#1F2937" />
      </TouchableOpacity>

      <SideMenu visible={menuVisible} onClose={() => setMenuVisible(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 10,
    backgroundColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
  appName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  notificationBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default Header;