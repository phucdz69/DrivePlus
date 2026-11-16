import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { autocomplete, getPlaceDetail } from '../../services/goongService';
import { colors } from '../../theme';
import { styles } from './ManualLocationModal.styles';

// Vị trí gợi ý sẵn (phố đi bộ Nguyễn Huệ, Quận 1) để thử khi chưa gõ địa chỉ.
const PRESET = { label: 'Phố đi bộ Nguyễn Huệ, Quận 1, TP.HCM', latitude: 10.7741, longitude: 106.703 };

// Đặt vị trí thủ công khi thiết bị không có GPS (ví dụ máy tính để bàn). Tìm địa chỉ bằng Goong, debounce 500ms.
export default function ManualLocationModal({ visible, current, onClose, onPick, onUseGps }) {
  const [text, setText] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const query = text.trim();
    if (query.length < 3) return undefined;
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      const { data, error } = await autocomplete(query);
      if (id !== requestId.current) return; // bỏ kết quả cũ
      setSearching(false);
      setResults(data ?? []);
      setMessage(error ? 'Không tìm được địa chỉ. Kiểm tra mạng hoặc khóa Goong.' : '');
    }, 500);
    return () => clearTimeout(timer);
  }, [text]);

  const handleText = (value) => {
    setText(value);
    if (value.trim().length < 3) {
      requestId.current += 1;
      setResults([]);
      setSearching(false);
      setMessage('');
    }
  };

  const pickPlace = async (place) => {
    setBusy(true);
    const { data, error } = await getPlaceDetail(place.placeId);
    setBusy(false);
    if (error || !data) {
      setMessage('Không lấy được tọa độ của địa chỉ này.');
      return;
    }
    await onPick({ latitude: data.lat, longitude: data.lng, label: data.address || place.description });
  };

  const useGps = async () => {
    setBusy(true);
    setMessage('');
    const { error } = await onUseGps();
    setBusy(false);
    if (error) setMessage(error.message);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng">
            <Text style={styles.headerAction}>Đóng</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Vị trí của bạn</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.content}>
          <Text style={styles.hint}>
            Máy không có GPS hoặc trình duyệt không cho dùng vị trí? Chọn một địa chỉ để làm vị trí của bạn. Chỉ nhận được
            chuyến trong vòng 5 km quanh vị trí này.
          </Text>

          {current ? (
            <View style={styles.currentBox}>
              <Ionicons name="location" size={18} color={colors.blue600} />
              <Text style={styles.currentText} numberOfLines={2}>
                Đang dùng vị trí thủ công: {current.label ?? `${current.latitude}, ${current.longitude}`}
              </Text>
            </View>
          ) : null}

          <View style={styles.inputContainer}>
            <Ionicons name="search" size={18} color={colors.gray400} />
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={handleText}
              placeholder="Nhập địa chỉ (ít nhất 3 ký tự)"
              placeholderTextColor={colors.gray400}
              autoCorrect={false}
              accessibilityLabel="Tìm địa chỉ"
            />
            {searching ? <ActivityIndicator size="small" color={colors.blue600} /> : null}
          </View>

          {message ? <Text style={styles.error}>{message}</Text> : null}

          <FlatList
            data={results}
            keyExtractor={(item) => item.placeId}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.row} onPress={() => pickPlace(item)} disabled={busy} accessibilityRole="button">
                <Ionicons name="location-outline" size={18} color={colors.slate500} />
                <Text style={styles.rowText} numberOfLines={2}>
                  {item.description}
                </Text>
              </TouchableOpacity>
            )}
            ListFooterComponent={
              <View style={styles.footer}>
                <TouchableOpacity style={styles.optionButton} onPress={() => onPick(PRESET)} disabled={busy} accessibilityRole="button">
                  <Ionicons name="pin" size={18} color={colors.blue600} />
                  <Text style={styles.optionText}>Dùng {PRESET.label}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.optionButton} onPress={useGps} disabled={busy} accessibilityRole="button">
                  <Ionicons name="navigate" size={18} color={colors.blue600} />
                  <Text style={styles.optionText}>Dùng GPS của thiết bị</Text>
                </TouchableOpacity>
              </View>
            }
          />
        </View>
      </View>
    </Modal>
  );
}
