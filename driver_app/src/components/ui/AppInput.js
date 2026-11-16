import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { styles } from './AppInput.styles';

// Ô nhập giống inputContainer ở LoginScreen của user_app.
const AppInput = ({ label, icon, style, inputStyle, rightElement, ...inputProps }) => (
  <View>
    {label ? <Text style={styles.label}>{label}</Text> : null}
    <View style={[styles.container, style]}>
      {icon ? <Ionicons name={icon} size={20} color={colors.gray400} style={styles.icon} /> : null}
      <TextInput
        style={[styles.input, inputStyle]}
        placeholderTextColor={colors.gray400}
        accessibilityLabel={label}
        {...inputProps}
      />
      {rightElement}
    </View>
  </View>
);

export default AppInput;
