import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';

const FavoriteDriverForm = () => {
  const navigation = useNavigation();
  const [driverCode, setDriverCode] = useState('');

  // Tìm tài xế theo mã (nếu đã nhập) hoặc mở danh sách tài xế quen
  const handleBooking = () => {
    const code = driverCode.trim();
    navigation.navigate(NavigationName.FavoriteDrivers, code ? { code } : undefined);
    setDriverCode('');
  };

  return (
    <View style={styles.cardContainer}>
      {/* Tiêu đề có icon */}
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <Ionicons name="person-outline" size={18} color="#2563EB" />
        </View>
        <Text style={styles.title}>Tài xế quen</Text>
      </View>

      <Text style={styles.description}>
        Nhập mã tài xế yêu thích để đặt chuyến nhanh chóng.
      </Text>

      {/* Khung nhập mã và nút Đặt */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Ví dụ: DP7K3F9A"
          placeholderTextColor="#9CA3AF"
          value={driverCode}
          onChangeText={setDriverCode}
          autoCapitalize="characters"
          autoCorrect={false}
          onSubmitEditing={handleBooking}
        />
        <TouchableOpacity style={styles.button} onPress={handleBooking} activeOpacity={0.8}>
          <Text style={styles.buttonText}>{driverCode.trim() ? 'Tìm' : 'Mở'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#F0F4FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  description: {
    fontSize: 13,
    color: '#6B7280',
    marginBottom: 14,
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    height: 44,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#1F2937',
    marginRight: 10,
  },
  button: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});

export default FavoriteDriverForm;