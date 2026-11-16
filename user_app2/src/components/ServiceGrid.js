import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import NavigationName from '../constants/NavigationName';

const services = [
  {
    id: '1',
    title: 'Đặt xe',
    icon: 'car-sport',
    type: 'Ionicons',
    color: '#2563EB',
    screen: NavigationName.BookingCar,
  },
  {
    id: '2',
    title: 'Thuê tài xế',
    icon: 'account-tie',
    type: 'MaterialCommunityIcons',
    color: '#2563EB',
    screen: NavigationName.HireDriver,
  },
  {
    id: '3',
    title: 'Xe sân bay',
    icon: 'airplane',
    type: 'Ionicons',
    color: '#2563EB',
    screen: NavigationName.AirportRide,
  },
  {
    id: '4',
    title: 'Bảo dưỡng',
    icon: 'construct',
    type: 'Ionicons',
    color: '#F59E0B',
    screen: NavigationName.Maintenance,
  },
];

const ServiceGrid = () => {
  const navigation = useNavigation();

  const handlePress = (screen) => {
    navigation.navigate(screen);
  };

  return (
    <View style={styles.gridContainer}>
      {services.map((item) => (
        <TouchableOpacity
          key={item.id}
          style={styles.serviceCard}
          activeOpacity={0.7}
          onPress={() => handlePress(item.screen)}
        >
          <View style={styles.iconWrapper}>
            {item.type === 'Ionicons' ? (
              <Ionicons
                name={item.icon}
                size={28}
                color={item.color}
              />
            ) : (
              <MaterialCommunityIcons
                name={item.icon}
                size={28}
                color={item.color}
              />
            )}
          </View>

          <Text style={styles.serviceTitle}>
            {item.title}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 20,
  },

  serviceCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 20,
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },

  iconWrapper: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#F0F4FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },

  serviceTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
});

export default ServiceGrid;