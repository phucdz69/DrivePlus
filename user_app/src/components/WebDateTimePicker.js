import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const ITEM_HEIGHT = 42;
const VISIBLE_ITEMS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS; // 210px
const PADDING_VERTICAL = ITEM_HEIGHT * 2; // 84px trên & dưới để item giữa nằm đúng tâm

const pad2 = (n) => String(n).padStart(2, '0');

export const toDateInputValue = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const toTimeInputValue = (d) =>
  `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

export const getDaysInMonth = (year, monthIndex) =>
  new Date(year, monthIndex + 1, 0).getDate();

const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

const DATE_PRESETS = [
  { label: 'Hôm nay', offsetDays: 0 },
  { label: 'Ngày mai', offsetDays: 1 },
  { label: 'Ngày kia', offsetDays: 2 },
];

const TIME_PRESETS = [
  { label: 'Ngay bây giờ', addMinutes: 0 },
  { label: '+15 phút', addMinutes: 15 },
  { label: '+30 phút', addMinutes: 30 },
  { label: '+1 giờ', addMinutes: 60 },
];

/**
 * Một cột bánh xe cuộn dọc kiểu iOS Cupertino (hỗ trợ cuộn chuột, vuốt chạm và bấm chọn trực tiếp).
 */
function WheelColumn({ items, selectedIndex, onSelectIndex, flex = 1, width }) {
  const scrollRef = useRef(null);
  const snapTimerRef = useRef(null);
  const mountedRef = useRef(false);
  const programmaticUntilRef = useRef(0);
  const [visualIndex, setVisualIndex] = useState(() =>
    clamp(selectedIndex, 0, Math.max(items.length - 1, 0)),
  );
  const selectedRef = useRef(visualIndex);

  useEffect(() => {
    const safeIdx = clamp(selectedIndex, 0, Math.max(items.length - 1, 0));
    selectedRef.current = safeIdx;
    setVisualIndex(safeIdx);

    const targetY = safeIdx * ITEM_HEIGHT;
    const isInitial = !mountedRef.current;
    mountedRef.current = true;

    programmaticUntilRef.current = Date.now() + (isInitial ? 120 : 280);
    scrollRef.current?.scrollTo({ y: targetY, animated: !isInitial });

    if (isInitial && typeof requestAnimationFrame === 'function') {
      const rafId = requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: targetY, animated: false });
      });
      return () => cancelAnimationFrame(rafId);
    }
    return undefined;
  }, [selectedIndex, items.length]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    };
  }, []);

  const commitIndex = (idx) => {
    const safeIdx = clamp(idx, 0, Math.max(items.length - 1, 0));
    const targetY = safeIdx * ITEM_HEIGHT;
    programmaticUntilRef.current = Date.now() + 280;
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    setVisualIndex(safeIdx);
    if (safeIdx !== selectedRef.current) {
      selectedRef.current = safeIdx;
      onSelectIndex?.(safeIdx);
    }
  };

  const handleScroll = (e) => {
    if (Date.now() < programmaticUntilRef.current) return;
    const y = e?.nativeEvent?.contentOffset?.y ?? 0;
    const nearest = clamp(
      Math.round(y / ITEM_HEIGHT),
      0,
      Math.max(items.length - 1, 0),
    );
    setVisualIndex(nearest);

    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => {
      commitIndex(nearest);
    }, 110);
  };

  const handlePressItem = (idx) => {
    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    commitIndex(idx);
  };

  return (
    <View style={[styles.columnWrap, width ? { width, flex: 0 } : { flex }]}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        contentContainerStyle={{ paddingVertical: PADDING_VERTICAL }}
        style={[
          styles.wheelScroll,
          Platform.OS === 'web' && { scrollbarWidth: 'none' },
        ]}
      >
        {items.map((item, idx) => {
          const dist = Math.abs(idx - visualIndex);
          const isSelected = dist === 0;
          const isNear = dist === 1;
          return (
            <TouchableOpacity
              key={item.key}
              style={styles.wheelItem}
              activeOpacity={0.7}
              onPress={() => handlePressItem(idx)}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.wheelItemText,
                  isSelected
                    ? styles.wheelItemTextSelected
                    : isNear
                      ? styles.wheelItemTextNear
                      : styles.wheelItemTextFar,
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

/**
 * Bộ chọn ngày/giờ cuộn dọc kiểu iOS (spinner) cho Web kèm nút chọn nhanh.
 */
export default function WebDateTimePicker({
  value,
  mode = 'date',
  onChange,
  maxDaysAhead = 30,
}) {
  const safeDate =
    value instanceof Date && !Number.isNaN(value.getTime()) ? value : new Date();

  const now = new Date();
  const baseYear = now.getFullYear();

  const years = useMemo(() => {
    const list = [baseYear, baseYear + 1];
    const currentY = safeDate.getFullYear();
    if (!list.includes(currentY)) {
      list.push(currentY);
      list.sort((a, b) => a - b);
    }
    return list.map((y) => ({ key: `y_${y}`, value: y, label: `${y}` }));
  }, [baseYear, safeDate]);

  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, m) => ({
        key: `m_${m}`,
        value: m,
        label: `Tháng ${m + 1}`,
      })),
    [],
  );

  const selectedYear = safeDate.getFullYear();
  const selectedMonth = safeDate.getMonth();
  const daysCount = getDaysInMonth(selectedYear, selectedMonth);

  const days = useMemo(
    () =>
      Array.from({ length: daysCount }, (_, i) => ({
        key: `d_${i + 1}`,
        value: i + 1,
        label: `${i + 1}`,
      })),
    [daysCount],
  );

  const hours = useMemo(
    () =>
      Array.from({ length: 24 }, (_, h) => ({
        key: `h_${h}`,
        value: h,
        label: pad2(h),
      })),
    [],
  );

  const minutes = useMemo(
    () =>
      Array.from({ length: 60 }, (_, m) => ({
        key: `min_${m}`,
        value: m,
        label: pad2(m),
      })),
    [],
  );

  const currentDateKey = toDateInputValue(safeDate);
  const dayIndex = clamp(safeDate.getDate() - 1, 0, days.length - 1);
  const monthIndex = clamp(selectedMonth, 0, 11);
  const yearIndex = Math.max(
    0,
    years.findIndex((y) => y.value === selectedYear),
  );
  const hourIndex = clamp(safeDate.getHours(), 0, 23);
  const minuteIndex = clamp(safeDate.getMinutes(), 0, 59);

  const updateDatePart = ({ day, month, year }) => {
    const nextY = year ?? safeDate.getFullYear();
    const nextM = month ?? safeDate.getMonth();
    const maxD = getDaysInMonth(nextY, nextM);
    const nextD = clamp(day ?? safeDate.getDate(), 1, maxD);
    const next = new Date(safeDate);
    next.setFullYear(nextY, nextM, nextD);
    onChange?.(next);
  };

  const updateTimePart = ({ hour, minute }) => {
    const next = new Date(safeDate);
    next.setHours(
      hour ?? safeDate.getHours(),
      minute ?? safeDate.getMinutes(),
      0,
      0,
    );
    onChange?.(next);
  };

  const handleSelectDatePreset = (offsetDays) => {
    const target = new Date();
    target.setDate(target.getDate() + offsetDays);
    const next = new Date(safeDate);
    next.setFullYear(target.getFullYear(), target.getMonth(), target.getDate());
    if (offsetDays === 0 && next.getTime() < Date.now() - 60 * 1000) {
      const current = new Date();
      next.setHours(current.getHours(), current.getMinutes(), 0, 0);
    }
    onChange?.(next);
  };

  const handleSelectTimePreset = (addMinutes) => {
    const target = new Date(Date.now() + addMinutes * 60 * 1000);
    target.setSeconds(0, 0);
    onChange?.(target);
  };

  return (
    <View style={styles.container}>
      {mode === 'date' ? (
        <View style={styles.presetRow}>
          {DATE_PRESETS.map((preset) => {
            const target = new Date();
            target.setDate(target.getDate() + preset.offsetDays);
            const active = currentDateKey === toDateInputValue(target);
            return (
              <TouchableOpacity
                key={preset.label}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => handleSelectDatePreset(preset.offsetDays)}
                activeOpacity={0.75}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {preset.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={styles.presetRow}>
          {TIME_PRESETS.map((preset) => (
            <TouchableOpacity
              key={preset.label}
              style={styles.chip}
              onPress={() => handleSelectTimePreset(preset.addMinutes)}
              activeOpacity={0.75}
            >
              <Text style={styles.chipText}>{preset.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Khung bánh xe cuộn dọc iOS */}
      <View key={mode} style={styles.wheelBox}>
        <View pointerEvents="none" style={styles.selectionBand} />

        {mode === 'date' ? (
          <View style={styles.wheelsRow}>
            <WheelColumn
              items={days}
              selectedIndex={dayIndex}
              onSelectIndex={(idx) => updateDatePart({ day: days[idx].value })}
              flex={0.9}
            />
            <WheelColumn
              items={months}
              selectedIndex={monthIndex}
              onSelectIndex={(idx) =>
                updateDatePart({ month: months[idx].value })
              }
              flex={1.4}
            />
            <WheelColumn
              items={years}
              selectedIndex={yearIndex}
              onSelectIndex={(idx) =>
                updateDatePart({ year: years[idx].value })
              }
              flex={1}
            />
          </View>
        ) : (
          <View style={[styles.wheelsRow, styles.timeWheelsRow]}>
            <WheelColumn
              items={hours}
              selectedIndex={hourIndex}
              onSelectIndex={(idx) =>
                updateTimePart({ hour: hours[idx].value })
              }
              width={92}
            />
            <View pointerEvents="none" style={styles.timeSeparatorWrap}>
              <Text style={styles.timeSeparator}>:</Text>
            </View>
            <WheelColumn
              items={minutes}
              selectedIndex={minuteIndex}
              onSelectIndex={(idx) =>
                updateTimePart({ minute: minutes[idx].value })
              }
              width={92}
            />
          </View>
        )}

        <View pointerEvents="none" style={styles.fadeTop} />
        <View pointerEvents="none" style={styles.fadeBottom} />
      </View>

      <Text style={styles.caption}>
        {mode === 'date'
          ? `Cuộn lên xuống để chọn ngày đón (tối đa ${maxDaysAhead} ngày tới)`
          : 'Cuộn lên xuống để chọn giờ và phút đón'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 10,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  chipActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  chipTextActive: {
    color: '#2563EB',
  },
  wheelBox: {
    position: 'relative',
    height: WHEEL_HEIGHT,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  selectionBand: {
    position: 'absolute',
    left: 6,
    right: 6,
    top: ITEM_HEIGHT * 2,
    height: ITEM_HEIGHT,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  wheelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: WHEEL_HEIGHT,
    paddingHorizontal: 12,
  },
  timeWheelsRow: {
    justifyContent: 'center',
    gap: 8,
  },
  columnWrap: {
    height: WHEEL_HEIGHT,
  },
  wheelScroll: {
    height: WHEEL_HEIGHT,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  wheelItemText: {
    textAlign: 'center',
    ...(Platform.OS === 'web' ? { userSelect: 'none' } : null),
  },
  wheelItemTextSelected: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  wheelItemTextNear: {
    fontSize: 15,
    fontWeight: '500',
    color: '#64748B',
    opacity: 0.8,
  },
  wheelItemTextFar: {
    fontSize: 13.5,
    fontWeight: '400',
    color: '#94A3B8',
    opacity: 0.45,
  },
  timeSeparatorWrap: {
    height: WHEEL_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  timeSeparator: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  fadeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT * 0.9,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  fadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT * 0.9,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  caption: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
});
