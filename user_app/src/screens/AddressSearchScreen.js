import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { autocomplete, getPlaceDetail } from '../services/goongService';
import { styles } from './AddressSearchScreen.styles';

const DEBOUNCE_MS = 280;

// params: { field: 'pickup' | 'destination', returnTo?: tên màn cần quay về }
export default function AddressSearchScreen() {
  const navigation = useNavigation();
  const { params } = useRoute();
  const field = params?.field ?? 'destination';
  const returnTo = params?.returnTo ?? NavigationName.BookingCar;

  const [text, setText] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isPicking, setIsPicking] = useState(false);
  const timer = useRef(null);
  const requestId = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (value) => {
    setText(value);
    clearTimeout(timer.current);

    if (value.trim().length < 3) {
      requestId.current++;
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    timer.current = setTimeout(async () => {
      const myId = ++requestId.current;
      const { data } = await autocomplete(value);
      if (myId === requestId.current) {
        setResults(data);
        setIsSearching(false);
      }
    }, DEBOUNCE_MS);
  };

  const handleSelect = async (item) => {
    setIsPicking(true);
    const { data } = await getPlaceDetail(item.placeId);
    setIsPicking(false);
    if (!data) return;

    // Quay về màn trước và gửi kết quả qua params
    navigation.popTo(
      returnTo,
      { pickedPlace: { field, address: data.address, lat: data.lat, lng: data.lng } },
      { merge: true }
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <View style={styles.searchBox}>
          <Ionicons
            name={(field === 'pickup' || field.startsWith('pick')) ? 'radio-button-on' : 'location'}
            size={18}
            color={(field === 'pickup' || field.startsWith('pick')) ? '#16A34A' : '#EA580C'}
          />
          <TextInput
            style={styles.searchInput}
            value={text}
            onChangeText={handleChange}
            placeholder={(field === 'pickup' || field.startsWith('pick')) ? 'Nhập điểm đón' : 'Nhập điểm đến'}
            placeholderTextColor="#94A3B8"
            autoFocus
          />
          {text.length > 0 && (
            <TouchableOpacity onPress={() => handleChange('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {isSearching && <ActivityIndicator style={styles.loading} color="#2563EB" />}

      <FlatList
        data={results}
        keyExtractor={(item) => item.placeId}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.item}
            onPress={() => handleSelect(item)}
            disabled={isPicking}
          >
            <View style={styles.itemIcon}>
              <Ionicons name="location-outline" size={20} color="#64748B" />
            </View>
            <Text style={styles.itemText} numberOfLines={2}>
              {item.description}
            </Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          !isSearching && (
            <Text style={styles.hint}>
              {text.trim().length < 3
                ? 'Nhập ít nhất 3 ký tự để tìm địa chỉ.'
                : 'Không tìm thấy địa chỉ phù hợp.'}
            </Text>
          )
        }
      />
    </SafeAreaView>
  );
}