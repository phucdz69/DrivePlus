import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const PromoBanner = () => {
  return (
    <View style={styles.bannerContainer}>
      <View style={styles.textContainer}>
        <Text style={styles.discountText}>Giảm 20%</Text>
        <Text style={styles.subText}>cho chuyến đi sân bay đầu tiên của bạn</Text>
      </View>
      <Ionicons name="airplane" size={50} color="rgba(255, 255, 255, 0.2)" style={styles.bannerIcon} />
    </View>
  );
};

const styles = StyleSheet.create({
  bannerContainer: {
    backgroundColor: '#1D4ED8', // Màu xanh dương đậm chủ đạo
    borderRadius: 16,
    padding: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    overflow: 'hidden',
  },
  textContainer: {
    flex: 1,
    zIndex: 1,
  },
  discountText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  subText: {
    fontSize: 13,
    color: '#E0E7FF',
    lineHeight: 18,
  },
  bannerIcon: {
    position: 'absolute',
    right: -10,
    bottom: -10,
  },
});

export default PromoBanner;