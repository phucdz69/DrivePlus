import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { createRating } from '../services/ratingService';
import goHome from '../navigation/goHome';
import { styles } from './RatingScreen.styles';

const getErrorMessage = (error) => {
  if (error.code === '23505') {
    return 'Chuyến đi này đã được đánh giá rồi.';
  }
  if (error.code === '42501') {
    return 'Chỉ có thể đánh giá chuyến đã hoàn thành của đúng tài xế.';
  }
  return 'Không gửi được đánh giá. Vui lòng thử lại.';
};

export default function RatingScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();
  const { bookingId, driverId } = params;
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!bookingId || !driverId) {
      Alert.alert('Thiếu thông tin', 'Không tìm thấy thông tin chuyến hoặc tài xế.');
      return;
    }
    if (rating < 1 || rating > 5) {
      Alert.alert('Chọn số sao', 'Vui lòng chọn từ 1 đến 5 sao.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await createRating({
        bookingId,
        driverId,
        rating,
        comment,
      });

      if (error) {
        Alert.alert('Chưa gửi được', getErrorMessage(error));
        return;
      }

      Alert.alert('Đã gửi đánh giá', 'Cảm ơn bạn đã chia sẻ trải nghiệm.', [
        { text: 'Đóng', onPress: () => goHome(navigation) },
      ]);
    } catch {
      Alert.alert('Chưa gửi được', 'Đã xảy ra lỗi kết nối. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityLabel="Quay lại"
        >
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Đánh giá tài xế</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <View style={styles.iconWrap}>
              <Ionicons name="person-outline" size={28} color="#2563EB" />
            </View>
            <Text style={styles.title}>Bạn cảm thấy chuyến đi thế nào?</Text>
            <Text style={styles.subtitle}>
              Đánh giá của bạn giúp DrivePlus cải thiện chất lượng dịch vụ.
            </Text>

            <View style={styles.stars} accessibilityLabel={`Đã chọn ${rating} trên 5 sao`}>
              {[1, 2, 3, 4, 5].map((value) => (
                <TouchableOpacity
                  key={value}
                  onPress={() => setRating(value)}
                  disabled={isSubmitting}
                  accessibilityRole="button"
                  accessibilityLabel={`${value} sao`}
                >
                  <Ionicons
                    name={value <= rating ? 'star' : 'star-outline'}
                    size={38}
                    color={value <= rating ? '#F59E0B' : '#CBD5E1'}
                  />
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Nhận xét (không bắt buộc)</Text>
            <TextInput
              style={styles.input}
              value={comment}
              onChangeText={setComment}
              placeholder="Chia sẻ thêm về chuyến đi..."
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={1000}
              textAlignVertical="top"
              editable={!isSubmitting}
            />

            <TouchableOpacity
              style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
              onPress={handleSubmit}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              <Text style={styles.submitText}>
                {isSubmitting ? 'Đang gửi...' : 'Gửi đánh giá'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
