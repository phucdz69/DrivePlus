import React, { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { driverColors as DriverColors } from '../theme';
import { styles } from './SupportScreen.styles';

const GUIDE_ITEMS = [
  {
    id: 'pickup',
    title: 'Quy trình nhận xe hộ tại nhà khách',
    icon: 'key-outline',
    color: '#7C3AED',
    background: '#F5F3FF',
    steps: [
      'Xác nhận họ tên khách, biển số và phạm vi công việc trước khi nhận xe.',
      'Chụp đủ bốn góc xe, ghi nhận vết xước và mức nhiên liệu cùng khách.',
      'Kiểm tra giấy tờ được bàn giao; không tự ý giữ giấy tờ ngoài thỏa thuận.',
      'Chỉ bắt đầu di chuyển sau khi khách xác nhận bàn giao trên ứng dụng.',
    ],
  },
  {
    id: 'inspection',
    title: 'Các giấy tờ cần kiểm tra khi đi đăng kiểm hộ',
    icon: 'document-text-outline',
    color: '#D97706',
    background: '#FFFBEB',
    steps: [
      'Đối chiếu giấy đăng ký xe và giấy chứng nhận kiểm định hiện có.',
      'Kiểm tra bảo hiểm trách nhiệm dân sự còn hiệu lực.',
      'Xác nhận giấy tờ bản gốc và giấy ủy quyền theo hướng dẫn của khách.',
      'Nếu thiếu hoặc thông tin không khớp, liên hệ khách trước khi rời đi.',
    ],
  },
  {
    id: 'cost',
    title: 'Khi bảo dưỡng phát sinh chi phí ngoài dự kiến',
    icon: 'construct-outline',
    color: '#059669',
    background: '#ECFDF5',
    steps: [
      'Tạm dừng xác nhận hạng mục phát sinh, không tự ý đồng ý thay khách.',
      'Yêu cầu gara báo giá và mô tả rõ hạng mục cần làm.',
      'Gửi thông tin, hình ảnh và báo giá cho khách qua ứng dụng.',
      'Chỉ tiếp tục sau khi có xác nhận của khách; lưu lại hóa đơn, chứng từ.',
    ],
  },
];

export default function SupportScreen({ navigation }) {
  const [expandedId, setExpandedId] = useState(null);

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <TouchableOpacity accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color={DriverColors.text} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Trung tâm hỗ trợ</Text>
          <View style={styles.backButtonSpacer} />
        </View>

        <View style={styles.intro}>
          <View style={styles.introIcon}>
            <Ionicons name="help-buoy-outline" size={28} color={DriverColors.primary} />
          </View>
          <Text style={styles.pageTitle}>Chúng tôi luôn sẵn sàng</Text>
          <Text style={styles.pageSubtitle}>Hướng dẫn nhanh để bạn xử lý công việc an toàn, chuyên nghiệp.</Text>
        </View>

        <View style={styles.guideHeading}>
          <Text style={styles.sectionTitle}>Cẩm nang công việc</Text>
          <Text style={styles.sectionCaption}>Chạm để xem hướng dẫn từng bước</Text>
        </View>
        <View style={styles.guideList}>
          {GUIDE_ITEMS.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <View key={item.id} style={styles.guideCard}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  activeOpacity={0.75}
                  onPress={() => setExpandedId(expanded ? null : item.id)}
                  style={styles.guideButton}
                >
                  <View style={[styles.guideIcon, { backgroundColor: item.background }]}>
                    <Ionicons name={item.icon} size={19} color={item.color} />
                  </View>
                  <Text style={styles.guideTitle}>{item.title}</Text>
                  <Ionicons
                    name={expanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={DriverColors.muted}
                  />
                </TouchableOpacity>
                {expanded ? (
                  <View style={styles.steps}>
                    {item.steps.map((step, stepIndex) => (
                      <View key={`${item.id}-${stepIndex}`} style={styles.stepRow}>
                        <View style={[styles.stepNumber, { backgroundColor: item.background }]}>
                          <Text style={[styles.stepNumberText, { color: item.color }]}>{stepIndex + 1}</Text>
                        </View>
                        <Text style={styles.stepText}>{step}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
        <Text style={styles.footerNote}>Luôn ưu tiên an toàn và xác nhận với khách trước khi xử lý phát sinh.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
