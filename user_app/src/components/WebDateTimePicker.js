import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const pad2 = (n) => String(n).padStart(2, '0');

export const toDateInputValue = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const toTimeInputValue = (d) =>
  `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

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

const htmlInputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '12px 14px',
  fontSize: 16,
  fontWeight: 600,
  color: '#0F172A',
  backgroundColor: '#F8FAFC',
  borderRadius: 12,
  border: '1.5px solid #CBD5E1',
  outline: 'none',
  fontFamily: 'inherit',
};

/**
 * Bộ chọn ngày/giờ tương thích React Native Web kèm nút chọn nhanh.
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
  const todayKey = toDateInputValue(now);

  const maxDate = new Date(now);
  maxDate.setDate(maxDate.getDate() + maxDaysAhead);
  const maxKey = toDateInputValue(maxDate);

  const currentDateKey = toDateInputValue(safeDate);
  const currentTimeKey = toTimeInputValue(safeDate);

  const handleSelectDatePreset = (offsetDays) => {
    const target = new Date();
    target.setDate(target.getDate() + offsetDays);
    const next = new Date(safeDate);
    next.setFullYear(target.getFullYear(), target.getMonth(), target.getDate());
    // Nếu quay lại hôm nay mà giờ cũ đã trôi qua quá khứ, đẩy về hiện tại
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

  const handleInputChange = (e) => {
    const val = e.target.value;
    if (!val) return;
    const next = new Date(safeDate);
    if (mode === 'date') {
      const [y, m, d] = val.split('-').map(Number);
      if (y && m && d) {
        next.setFullYear(y, m - 1, d);
        onChange?.(next);
      }
    } else {
      const [hh, mm] = val.split(':').map(Number);
      if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
        next.setHours(hh, mm, 0, 0);
        onChange?.(next);
      }
    }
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

      <input
        type={mode === 'date' ? 'date' : 'time'}
        value={mode === 'date' ? currentDateKey : currentTimeKey}
        min={mode === 'date' ? todayKey : undefined}
        max={mode === 'date' ? maxKey : undefined}
        onChange={handleInputChange}
        style={htmlInputStyle}
      />

      <Text style={styles.caption}>
        {mode === 'date'
          ? `Chọn ngày đón trong vòng ${maxDaysAhead} ngày tới`
          : 'Bấm vào ô trên để chọn giờ và phút chính xác'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    gap: 12,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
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
  caption: {
    fontSize: 12,
    color: '#64748B',
  },
});
