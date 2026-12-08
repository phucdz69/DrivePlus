import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
} from '../services/notificationService';
import { showAlert } from '../utils/notify';
import NotificationsModal from './NotificationsModal';
import SideMenu from './SideMenu';

const Header = () => {
  const { profile } = useAuth();
  const [menuVisible, setMenuVisible] = useState(false);
  const [notifVisible, setNotifVisible] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [missingTable, setMissingTable] = useState(false);
  const initial = (profile?.full_name || 'U').charAt(0).toUpperCase();
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const loadNotifications = useCallback(async () => {
    const res = await getMyNotifications();
    setMissingTable(Boolean(res.missingTable));
    if (!res.error) setNotifications(res.data ?? []);
  }, []);

  useEffect(() => {
    if (!profile?.id) return undefined;
    loadNotifications();
    return subscribeToNotifications(profile.id, (inserted) => {
      if (!inserted) return;
      setNotifications((prev) => [inserted, ...prev]);
      showAlert(inserted.title, inserted.body);
    });
  }, [loadNotifications, profile?.id]);

  const handleMarkRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await markNotificationRead(id);
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsRead();
  };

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
      <TouchableOpacity
        style={styles.notificationBtn}
        onPress={() => {
          loadNotifications();
          setNotifVisible(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Thông báo"
      >
        <Ionicons name="notifications-outline" size={24} color="#1F2937" />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>

      <SideMenu visible={menuVisible} onClose={() => setMenuVisible(false)} />
      <NotificationsModal
        visible={notifVisible}
        onClose={() => setNotifVisible(false)}
        notifications={notifications}
        missingTable={missingTable}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
      />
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
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
});

export default Header;