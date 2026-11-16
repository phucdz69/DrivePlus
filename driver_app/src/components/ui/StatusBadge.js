import React from 'react';
import { Text, View } from 'react-native';
import { STATUS_UI } from '../../constants/bookingStatus';
import { styles } from './StatusBadge.styles';

const StatusBadge = ({ status }) => {
  const ui = STATUS_UI[status] ?? STATUS_UI.pending;
  return (
    <View style={[styles.badge, { backgroundColor: ui.bg }]}>
      <Text style={[styles.text, { color: ui.color }]}>{ui.label}</Text>
    </View>
  );
};

export default StatusBadge;
