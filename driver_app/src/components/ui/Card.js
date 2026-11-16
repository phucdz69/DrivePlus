import React from 'react';
import { View } from 'react-native';
import { styles } from './Card.styles';

// Thẻ giống card ở ActivityScreen của user_app.
const Card = ({ children, style }) => <View style={[styles.card, style]}>{children}</View>;

export default Card;
