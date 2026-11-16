import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

const ServiceItem = ({ name, icon, path }) => {
  const navigation = useNavigation();
  return (
    <TouchableOpacity style={styles.button} onPress={() => navigation.navigate(path)}>
      <Ionicons name={icon} size={28} color="#2563EB" />
      <Text style={styles.text}>{name}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: { alignItems: 'center', margin: 10, width: 80 },
  text: { fontSize: 12, marginTop: 5, color: '#374151' }
});

export default ServiceItem;