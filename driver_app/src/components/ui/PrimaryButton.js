import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { styles } from './PrimaryButton.styles';

// Nút CTA giống nút "Đặt xe ngay" của user_app, đổi màu theo variant.
const PrimaryButton = ({ title, onPress, variant = 'primary', loading = false, disabled = false, icon, style }) => {
  const isDisabled = disabled || loading;
  const textStyle = variant === 'outline' ? styles.textOutline : styles.text;

  return (
    <TouchableOpacity
      style={[styles.base, styles[variant], isDisabled && styles.disabled, style]}
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'outline' ? '#475569' : '#FFFFFF'} />
      ) : (
        <View style={styles.row}>
          <Text style={textStyle}>{title}</Text>
          {icon}
        </View>
      )}
    </TouchableOpacity>
  );
};

export default PrimaryButton;
