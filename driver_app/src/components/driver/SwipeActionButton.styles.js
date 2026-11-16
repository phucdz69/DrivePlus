import { StyleSheet } from 'react-native';
import { colors, radius, typography } from '../../theme';

export const THUMB_SIZE = 48;
export const THUMB_INSET = 5;

export const styles = StyleSheet.create({
  track: {
    height: 58,
    borderRadius: radius.lg,
    backgroundColor: colors.velocityBlue,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  label: { ...typography.cta, color: colors.white },
  thumb: {
    position: 'absolute',
    left: THUMB_INSET,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  disabled: { opacity: 0.65 },
});
