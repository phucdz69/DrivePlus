import React, { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { styles, THUMB_SIZE, THUMB_INSET } from './SwipeActionButton.styles';

const COMPLETE_RATIO = 0.68;

// Nút trượt để xác nhận. Vẫn bấm thẳng được (accessibility) nên có fallback onPress.
export default function SwipeActionButton({ label, onComplete, disabled = false, loading = false }) {
  const [width, setWidth] = useState(0);
  const translateX = useSharedValue(0);
  const maxX = Math.max(0, width - THUMB_SIZE - THUMB_INSET * 2);
  const inactive = disabled || loading;

  const pan = Gesture.Pan()
    .enabled(!inactive)
    .activeOffsetX(8)
    .onUpdate((event) => {
      translateX.value = Math.min(Math.max(0, event.translationX), maxX);
    })
    .onEnd(() => {
      if (maxX > 0 && translateX.value >= maxX * COMPLETE_RATIO) {
        translateX.value = withTiming(maxX, { duration: 100 }, (finished) => {
          if (finished) runOnJS(onComplete)();
          translateX.value = withSpring(0);
        });
      } else {
        translateX.value = withSpring(0);
      }
    });

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. Trượt sang phải hoặc nhấn để tiếp tục`}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={() => {
        if (!inactive) onComplete();
      }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.track, inactive && styles.disabled]}
    >
      <Text style={styles.label}>{loading ? 'Đang xử lý…' : label}</Text>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.thumb, thumbStyle]}>
          <Ionicons name="chevron-forward" size={23} color={colors.velocityBlue} />
        </Animated.View>
      </GestureDetector>
    </Pressable>
  );
}
