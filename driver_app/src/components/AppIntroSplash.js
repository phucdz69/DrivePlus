import React, { useCallback, useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';

const USE_NATIVE = Platform.OS !== 'web';
const INTRO_DURATION_MS = 2700;

const PARTNER_PILLS = [
  { icon: 'flash-outline', label: 'Nhận cuốc 15s' },
  { icon: 'build-outline', label: 'Bảo dưỡng hộ' },
  { icon: 'wallet-outline', label: 'Thu nhập minh bạch' },
];

const SKY_SEGMENT_WIDTH = 400;
const ROAD_DASH_PITCH = 64;
const ROAD_DASHES = Array.from({ length: 14 }, (_, i) => i);

function SpinningWheel({ spinAnim, style }) {
  const rotate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={[style, { transform: [{ rotate }] }]}>
      <Svg width={28} height={28} viewBox="0 0 28 28">
        <Circle cx="14" cy="14" r="13.5" fill="#0F172A" />
        <Circle cx="14" cy="14" r="10.2" fill="#1E293B" />
        <Circle cx="14" cy="14" r="8.2" fill="#E2E8F0" />
        <Circle cx="14" cy="14" r="6.8" fill="#0F172A" />
        <Line x1="14" y1="7" x2="14" y2="21" stroke="#E2E8F0" strokeWidth="1.9" strokeLinecap="round" />
        <Line x1="7.3" y1="11.8" x2="20.7" y2="16.2" stroke="#E2E8F0" strokeWidth="1.9" strokeLinecap="round" />
        <Line x1="20.7" y1="11.8" x2="7.3" y2="16.2" stroke="#E2E8F0" strokeWidth="1.9" strokeLinecap="round" />
        <Circle cx="14" cy="14" r="2.7" fill="#2563EB" />
        <Circle cx="14" cy="14" r="1.1" fill="#FFFFFF" />
      </Svg>
    </Animated.View>
  );
}

function SkylineTile({ offsetX }) {
  return (
    <>
      <Path
        d={`M${offsetX + 36} 34 Q${offsetX + 46} 22 ${offsetX + 60} 26 Q${offsetX + 74} 18 ${offsetX + 86} 28 Q${offsetX + 98} 28 ${offsetX + 98} 38 L${offsetX + 36} 38 Z`}
        fill="#FFFFFF"
        opacity="0.95"
      />
      <Path
        d={`M${offsetX + 230} 26 Q${offsetX + 240} 16 ${offsetX + 252} 20 Q${offsetX + 266} 12 ${offsetX + 276} 22 Q${offsetX + 288} 22 ${offsetX + 288} 31 L${offsetX + 230} 31 Z`}
        fill="#FFFFFF"
        opacity="0.9"
      />
      <Rect x={offsetX + 14} y="66" width="24" height="66" rx="2" fill="#DBEAFE" />
      <Rect x={offsetX + 42} y="46" width="30" height="86" rx="2" fill="#BFDBFE" />
      <Rect x={offsetX + 78} y="74" width="22" height="58" rx="2" fill="#DBEAFE" />
      <Rect x={offsetX + 106} y="54" width="34" height="78" rx="3" fill="#93C5FD" opacity="0.45" />
      <Rect x={offsetX + 146} y="78" width="26" height="54" rx="2" fill="#DBEAFE" />
      <Rect x={offsetX + 180} y="40" width="32" height="92" rx="3" fill="#BFDBFE" />
      <Rect x={offsetX + 218} y="68" width="28" height="64" rx="2" fill="#DBEAFE" />
      <Rect x={offsetX + 252} y="50" width="36" height="82" rx="3" fill="#93C5FD" opacity="0.45" />
      <Rect x={offsetX + 294} y="72" width="24" height="60" rx="2" fill="#DBEAFE" />
      <Rect x={offsetX + 324} y="56" width="32" height="76" rx="2" fill="#BFDBFE" />
      <Rect x={offsetX + 362} y="76" width="28" height="56" rx="2" fill="#DBEAFE" />
    </>
  );
}

export default function AppIntroSplash({ onFinish }) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const headerOpacity = useRef(new Animated.Value(0)).current;
  const headerY = useRef(new Animated.Value(14)).current;
  const underlineWidth = useRef(new Animated.Value(0)).current;
  const pillsOpacity = useRef(new Animated.Value(0)).current;
  const pillsY = useRef(new Animated.Value(12)).current;

  const carX = useRef(new Animated.Value(-240)).current;
  const suspensionY = useRef(new Animated.Value(0)).current;
  const wheelSpin = useRef(new Animated.Value(0)).current;
  const roadScroll = useRef(new Animated.Value(0)).current;
  const skyScroll = useRef(new Animated.Value(0)).current;
  const windPulse = useRef(new Animated.Value(0)).current;
  const beaconPulse = useRef(new Animated.Value(0.4)).current;
  const loadProgress = useRef(new Animated.Value(0)).current;

  const exitingRef = useRef(false);

  const dismiss = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    Animated.parallel([
      Animated.timing(carX, {
        toValue: 300,
        duration: 420,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE,
      }),
      Animated.sequence([
        Animated.delay(90),
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE,
        }),
      ]),
    ]).start(() => {
      onFinish?.();
    });
  }, [carX, containerOpacity, onFinish]);

  useEffect(() => {
    const wheelLoop = Animated.loop(
      Animated.timing(wheelSpin, {
        toValue: 1,
        duration: 360,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE,
      }),
    );

    const roadLoop = Animated.loop(
      Animated.timing(roadScroll, {
        toValue: -ROAD_DASH_PITCH,
        duration: 340,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE,
      }),
    );

    const skyLoop = Animated.loop(
      Animated.timing(skyScroll, {
        toValue: -SKY_SEGMENT_WIDTH,
        duration: 5400,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE,
      }),
    );

    const bounceLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(suspensionY, {
          toValue: -2.2,
          duration: 180,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE,
        }),
        Animated.timing(suspensionY, {
          toValue: 0,
          duration: 180,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE,
        }),
      ]),
    );

    const windLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(windPulse, {
          toValue: 1,
          duration: 520,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
        Animated.timing(windPulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: USE_NATIVE,
        }),
      ]),
    );

    const beaconLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(beaconPulse, {
          toValue: 1,
          duration: 450,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
        Animated.timing(beaconPulse, {
          toValue: 0.4,
          duration: 450,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
      ]),
    );

    wheelLoop.start();
    roadLoop.start();
    skyLoop.start();
    bounceLoop.start();
    windLoop.start();
    beaconLoop.start();

    Animated.parallel([
      Animated.spring(carX, {
        toValue: 0,
        tension: 42,
        friction: 8,
        useNativeDriver: USE_NATIVE,
      }),
      Animated.sequence([
        Animated.delay(140),
        Animated.parallel([
          Animated.timing(headerOpacity, {
            toValue: 1,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE,
          }),
          Animated.timing(headerY, {
            toValue: 0,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE,
          }),
          Animated.timing(underlineWidth, {
            toValue: 1,
            duration: 540,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
        ]),
        Animated.parallel([
          Animated.timing(pillsOpacity, {
            toValue: 1,
            duration: 360,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE,
          }),
          Animated.timing(pillsY, {
            toValue: 0,
            duration: 360,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE,
          }),
        ]),
      ]),
    ]).start();

    Animated.timing(loadProgress, {
      toValue: 1,
      duration: INTRO_DURATION_MS - 180,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: false,
    }).start();

    const timer = setTimeout(dismiss, INTRO_DURATION_MS);
    return () => {
      clearTimeout(timer);
      wheelLoop.stop();
      roadLoop.stop();
      skyLoop.stop();
      bounceLoop.stop();
      windLoop.stop();
      beaconLoop.stop();
    };
  }, [
    beaconPulse,
    carX,
    dismiss,
    headerOpacity,
    headerY,
    loadProgress,
    pillsOpacity,
    pillsY,
    roadScroll,
    skyScroll,
    suspensionY,
    underlineWidth,
    wheelSpin,
    windPulse,
  ]);

  const barWidth = loadProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const streakWidth = underlineWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const windShift = windPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [8, -26],
  });

  const windOpacity = windPulse.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0, 0.85, 0],
  });

  return (
    <Animated.View style={[styles.overlay, { opacity: containerOpacity }]}>
      <Pressable style={styles.touchLayer} onPress={dismiss} accessibilityLabel="Bỏ qua màn hình giới thiệu">
        <View style={styles.orbTopRight} />
        <View style={styles.orbBottomLeft} />

        <View style={styles.center}>
          <Animated.View
            style={[
              styles.brandWrap,
              { opacity: headerOpacity, transform: [{ translateY: headerY }] },
            ]}
          >
            <View style={styles.topBadge}>
              <View style={styles.topBadgeDot} />
              <Text style={styles.topBadgeText}>DRIVEPLUS PARTNER</Text>
            </View>

            <View style={styles.wordmarkRow}>
              <Text style={styles.brandPrimary}>Drive</Text>
              <Text style={styles.brandAccent}>Plus</Text>
              <Text style={styles.brandSuffix}> Driver</Text>
            </View>
            <View style={styles.streakTrack}>
              <Animated.View style={[styles.streakFill, { width: streakWidth }]} />
            </View>
            <Text style={styles.tagline}>Đối tác tài xế • Kết nối chuyến đi tức thì</Text>
          </Animated.View>

          <View style={styles.roadStage}>
            <Animated.View style={[styles.skyStrip, { transform: [{ translateX: skyScroll }] }]}>
              <Svg width={SKY_SEGMENT_WIDTH * 2} height={132} viewBox={`0 0 ${SKY_SEGMENT_WIDTH * 2} 132`}>
                <SkylineTile offsetX={0} />
                <SkylineTile offsetX={SKY_SEGMENT_WIDTH} />
              </Svg>
            </Animated.View>

            <View style={styles.asphalt}>
              <View style={styles.curbTop} />
              <Animated.View style={[styles.laneStrip, { transform: [{ translateX: roadScroll }] }]}>
                {ROAD_DASHES.map((idx) => (
                  <View key={idx} style={styles.laneDash} />
                ))}
              </Animated.View>
            </View>

            <Animated.View
              style={[
                styles.windWrap,
                { opacity: windOpacity, transform: [{ translateX: windShift }] },
              ]}
            >
              <View style={[styles.windBar, { width: 32 }]} />
              <View style={[styles.windBar, { width: 46, marginLeft: -10, backgroundColor: '#93C5FD' }]} />
              <View style={[styles.windBar, { width: 24, marginLeft: 8 }]} />
            </Animated.View>

            <Animated.View
              style={[
                styles.carContainer,
                { transform: [{ translateX: carX }, { translateY: suspensionY }] },
              ]}
            >
              <View style={styles.carShadow} />

              {/* Tín hiệu định vị phát sáng trên nóc xe đối tác */}
              <Animated.View style={[styles.roofBeacon, { opacity: beaconPulse }]} />

              <Svg width={210} height={84} viewBox="0 0 210 84">
                <Defs>
                  <LinearGradient id="headlightBeamDriver" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#38BDF8" stopOpacity="0.45" />
                    <Stop offset="1" stopColor="#38BDF8" stopOpacity="0" />
                  </LinearGradient>
                  <LinearGradient id="carBodyGradDriver" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#FFFFFF" />
                    <Stop offset="0.72" stopColor="#F8FAFC" />
                    <Stop offset="1" stopColor="#E2E8F0" />
                  </LinearGradient>
                </Defs>

                <Polygon points="172,49 210,39 210,63 172,56" fill="url(#headlightBeamDriver)" />

                <Circle cx="50" cy="64" r="16.5" fill="#0F172A" />
                <Circle cx="142" cy="64" r="16.5" fill="#0F172A" />

                <Path
                  d="M 16 62 L 15 47 Q 15 40 24 38 L 44 21 Q 50 16 62 16 L 106 16 Q 116 16 124 23 L 138 37 L 166 41 Q 174 43 174 51 L 173 62 L 159 64 A 17 17 0 0 0 125 64 L 67 64 A 17 17 0 0 0 33 64 Z"
                  fill="url(#carBodyGradDriver)"
                  stroke="#CBD5E1"
                  strokeWidth="1.2"
                />

                {/* Hộp đèn hiệu DrivePlus Partner trên nóc & dải hông xanh */}
                <Rect x="72" y="10.5" width="22" height="6" rx="2.5" fill="#1D4ED8" />
                <Rect x="77" y="12.2" width="12" height="2.4" rx="1.2" fill="#93C5FD" />
                <Path d="M 69 57 L 123 57 L 121 60.5 L 70 60.5 Z" fill="#1D4ED8" />
                <Rect x="16" y="54" width="16" height="4" rx="2" fill="#1D4ED8" />

                <Path d="M 48 36 L 56 23 L 84 23 L 84 36 Z" fill="#1E3A8A" />
                <Path d="M 88 36 L 88 23 L 106 23 Q 113 23 118 28 L 128 36 Z" fill="#1E3A8A" />
                <Polygon points="58,24 66,24 58,35 50,35" fill="#FFFFFF" opacity="0.28" />
                <Polygon points="96,24 105,24 98,35 89,35" fill="#FFFFFF" opacity="0.28" />

                <Line x1="86" y1="36" x2="86" y2="57" stroke="#CBD5E1" strokeWidth="1" />
                <Rect x="72" y="42" width="9" height="2.4" rx="1.2" fill="#64748B" />
                <Rect x="104" y="42" width="9" height="2.4" rx="1.2" fill="#64748B" />

                <Rect x="122" y="34" width="8" height="5" rx="2.5" fill="#2563EB" />

                <Path d="M 164 43 L 173 45 L 172 50 L 161 48 Z" fill="#38BDF8" />
                <Circle cx="169" cy="46.5" r="2" fill="#FFFFFF" />
                <Rect x="15" y="42" width="6" height="5" rx="2" fill="#EF4444" />
              </Svg>

              <SpinningWheel spinAnim={wheelSpin} style={styles.rearWheel} />
              <SpinningWheel spinAnim={wheelSpin} style={styles.frontWheel} />
            </Animated.View>
          </View>

          <Animated.View
            style={[
              styles.pillsRow,
              { opacity: pillsOpacity, transform: [{ translateY: pillsY }] },
            ]}
          >
            {PARTNER_PILLS.map((pill) => (
              <View key={pill.label} style={styles.featurePill}>
                <Ionicons name={pill.icon} size={13} color="#2563EB" />
                <Text style={styles.featurePillText}>{pill.label}</Text>
              </View>
            ))}
          </Animated.View>
        </View>

        <View style={styles.footer}>
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, { width: barWidth }]} />
          </View>
          <Text style={styles.skipHint}>Chạm bất kỳ đâu để vào ngay →</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: '#FFFFFF',
  },
  touchLayer: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 44,
    paddingBottom: 34,
    overflow: 'hidden',
  },
  orbTopRight: {
    position: 'absolute',
    top: -110,
    right: -90,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(37, 99, 235, 0.08)',
  },
  orbBottomLeft: {
    position: 'absolute',
    bottom: -120,
    left: -100,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 420,
  },
  brandWrap: {
    alignItems: 'center',
    width: '100%',
    marginBottom: 22,
  },
  topBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 10,
  },
  topBadgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#2563EB',
  },
  topBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#1D4ED8',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandPrimary: {
    fontSize: 34,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.7,
  },
  brandAccent: {
    fontSize: 34,
    fontWeight: '800',
    color: '#2563EB',
    letterSpacing: -0.7,
  },
  brandSuffix: {
    fontSize: 28,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: -0.5,
  },
  streakTrack: {
    width: 124,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#DBEAFE',
    overflow: 'hidden',
    marginTop: 8,
    marginBottom: 10,
  },
  streakFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#2563EB',
  },
  tagline: {
    fontSize: 13.5,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    fontWeight: '500',
  },
  roadStage: {
    width: '100%',
    maxWidth: 380,
    height: 176,
    borderRadius: 24,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#DBEAFE',
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 6,
  },
  skyStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: 132,
  },
  asphalt: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 46,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  curbTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#94A3B8',
  },
  laneStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    width: ROAD_DASHES.length * ROAD_DASH_PITCH,
    marginTop: 3,
  },
  laneDash: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    marginRight: ROAD_DASH_PITCH - 34,
  },
  windWrap: {
    position: 'absolute',
    left: 24,
    bottom: 64,
    gap: 5,
  },
  windBar: {
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#60A5FA',
  },
  carContainer: {
    width: 210,
    height: 84,
    marginBottom: 22,
    position: 'relative',
  },
  carShadow: {
    position: 'absolute',
    left: 16,
    bottom: 3,
    width: 158,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.3)',
  },
  roofBeacon: {
    position: 'absolute',
    left: 69,
    top: 6,
    width: 28,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.45)',
  },
  rearWheel: {
    position: 'absolute',
    left: 36,
    top: 50,
    width: 28,
    height: 28,
  },
  frontWheel: {
    position: 'absolute',
    left: 128,
    top: 50,
    width: 28,
    height: 28,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 22,
  },
  featurePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  featurePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  footer: {
    width: '100%',
    maxWidth: 260,
    alignItems: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    backgroundColor: '#DBEAFE',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#2563EB',
  },
  skipHint: {
    marginTop: 12,
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
});
