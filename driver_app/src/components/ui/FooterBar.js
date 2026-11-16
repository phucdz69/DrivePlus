import React from 'react';
import { View } from 'react-native';
import { styles } from './FooterBar.styles';

// Thanh chứa nút CTA ở đáy màn, giống `footer` của các màn đặt xe.
const FooterBar = ({ children, style }) => <View style={[styles.footer, style]}>{children}</View>;

export default FooterBar;
