import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { autocomplete, getPlaceDetail } from '../services/goongService';

const DEBOUNCE_MS = 500;

// Ô nhập địa chỉ có gợi ý Goong.
// onSelectPlace nhận { lat, lng } khi chọn gợi ý, nhận null khi người dùng gõ lại.
const AddressInput = ({
  value,
  onChangeText,
  onSelectPlace,
  style,
  placeholder,
  placeholderTextColor,
}) => {
  const [suggestions, setSuggestions] = useState([]);
  const timer = useRef(null);
  const requestId = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (text) => {
    onChangeText(text);
    onSelectPlace(null); // gõ lại thì toạ độ cũ không còn đúng

    clearTimeout(timer.current);
    if (text.trim().length < 3) {
      setSuggestions([]);
      return;
    }

    // Chờ người dùng ngừng gõ rồi mới gọi Goong để tiết kiệm hạn mức
    timer.current = setTimeout(async () => {
      const myId = ++requestId.current;
      const { data } = await autocomplete(text);
      if (myId === requestId.current) setSuggestions(data);
    }, DEBOUNCE_MS);
  };

  const handleSelect = async (item) => {
    requestId.current++; // bỏ qua kết quả gợi ý đang chờ
    setSuggestions([]);
    onChangeText(item.description);

    const { data } = await getPlaceDetail(item.placeId);
    if (data) {
      onChangeText(data.address);
      onSelectPlace({ lat: data.lat, lng: data.lng });
    }
  };

  return (
    <View>
      <TextInput
        style={style}
        value={value}
        onChangeText={handleChange}
        placeholder={placeholder}
        placeholderTextColor={placeholderTextColor}
      />
      {suggestions.length > 0 && (
        <View style={styles.list}>
          {suggestions.map((item) => (
            <TouchableOpacity
              key={item.placeId}
              style={styles.item}
              onPress={() => handleSelect(item)}
            >
              <Text style={styles.itemText} numberOfLines={2}>
                {item.description}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  list: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
  },
  item: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  itemText: { fontSize: 13, color: '#374151' },
});

export default AddressInput;