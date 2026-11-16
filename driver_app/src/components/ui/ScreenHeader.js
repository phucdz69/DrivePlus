import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { styles } from './ScreenHeader.styles';

// Header giống màn đặt xe: nút back, tiêu đề ở giữa, ô trống 36px bên phải.
const ScreenHeader = ({ title, onBack, right }) => (
  <View style={styles.header}>
    {onBack ? (
      <TouchableOpacity onPress={onBack} style={styles.side} accessibilityRole="button" accessibilityLabel="Quay lại">
        <Ionicons name="arrow-back" size={24} color={colors.slate800} />
      </TouchableOpacity>
    ) : (
      <View style={styles.side} />
    )}
    <Text style={styles.title} numberOfLines={1}>
      {title}
    </Text>
    <View style={styles.side}>{right}</View>
  </View>
);

export default ScreenHeader;
