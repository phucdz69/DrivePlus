import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CANCEL_REASONS } from '../services/bookingService';
import { styles } from './CancelReasonModal.styles';

// Hộp chọn lý do hủy chuyến. onConfirm(reason, note) trả về Promise; hộp tự đóng do màn cha điều khiển `visible`.
export default function CancelReasonModal({ visible, onClose, onConfirm }) {
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason(null);
      setNote('');
      setSubmitting(false);
    }
  }, [visible]);

  const needsNote = reason === 'other';
  const canSubmit = Boolean(reason) && (!needsNote || note.trim().length > 0) && !submitting;

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    await onConfirm(reason, note);
    setSubmitting(false);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={submitting ? undefined : onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Lý do hủy chuyến</Text>
          <Text style={styles.subtitle}>Vui lòng chọn một lý do để hủy chuyến.</Text>

          <ScrollView keyboardShouldPersistTaps="handled">
            {CANCEL_REASONS.map((item) => {
              const on = reason === item.value;
              return (
                <TouchableOpacity
                  key={item.value}
                  style={[styles.option, on && styles.optionOn]}
                  onPress={() => setReason(item.value)}
                  activeOpacity={0.85}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                  <Text style={styles.optionText}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}

            {needsNote ? (
              <TextInput
                style={styles.input}
                value={note}
                onChangeText={setNote}
                placeholder="Nhập lý do của bạn"
                multiline
                maxLength={300}
              />
            ) : null}
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity style={styles.keepBtn} onPress={onClose} disabled={submitting} activeOpacity={0.85}>
              <Text style={styles.keepText}>Giữ chuyến</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.confirmBtn, !canSubmit && styles.confirmBtnOff]}
              onPress={submit}
              disabled={!canSubmit}
              activeOpacity={0.85}
            >
              {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmText}>Hủy chuyến</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
