import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { styles } from './MaintenanceScreen.styles';
import NavigationName from '../constants/NavigationName';

export default function MaintenanceScreen() {
  const navigation = useNavigation();

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color="#0047FF" />
          </TouchableOpacity>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
            }}
            style={styles.avatar}
          />
        </View>
        <Text style={styles.headerTitle}>DrivePlus</Text>
        <TouchableOpacity style={styles.notifyBtn}>
          <Ionicons name="notifications" size={22} color="#0047FF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.mainTitle}>Chăm sóc xe</Text>
        <Text style={styles.mainSubTitle}>
          DrivePlus kết nối bạn với cơ sở đối tác và điều phối nhận, giao xe.
        </Text>

        <View style={styles.fullCardList}>
          {/* Bảo dưỡng theo yêu cầu của khách hàng */}
          <View style={styles.serviceCard}>
            <View style={styles.cardIconBox}>
              <Ionicons name="build" size={22} color="#FFFFFF" />
            </View>
            <Text style={styles.cardTitle}>Bảo dưỡng xe theo yêu cầu</Text>
            <Text style={styles.cardDesc}>
              Cung cấp thông tin xe và hạng mục cần kiểm tra. Chọn cơ sở đối tác gần bạn.
            </Text>
            <TouchableOpacity
              style={styles.cardSubmitBtn}
              onPress={() => navigation.navigate(NavigationName.MaintenanceService)}
              activeOpacity={0.85}
            >
              <Text style={styles.cardSubmitBtnText}>Gửi yêu cầu</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Card 2: Đăng kiểm hộ (Đã chỉnh giống Card Bảo dưỡng) */}
          <View style={styles.serviceCard}>
            <View style={[styles.cardIconBox, { backgroundColor: '#2563EB' }]}>
              <Ionicons name="document-text" size={22} color="#FFFFFF" />
            </View>
            <Text style={styles.cardTitle}>Đăng kiểm hộ</Text>
            <Text style={styles.cardDesc}>
              Gửi thông tin xe và lịch đăng kiểm mong muốn. DrivePlus kết nối bạn với cơ sở
              đối tác phù hợp.
            </Text>
            <TouchableOpacity
              style={[styles.cardSubmitBtn, { backgroundColor: '#2563EB' }]}
              onPress={() =>
                navigation.navigate(NavigationName.MaintenanceService, {
                  serviceType: 'inspection',
                })
              }
              activeOpacity={0.85}
            >
              <Text style={styles.cardSubmitBtnText}>Yêu cầu dịch vụ</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Card Cứu hộ 24/7 */}
        <View style={styles.rescueCard}>
          <View style={styles.rescueLeft}>
            <View style={styles.rescueIconBox}>
              <MaterialIcons name="medical-services" size={22} color="#EF4444" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rescueTitle}>Cứu hộ 24/7</Text>
              <Text style={styles.rescueSub}>Hỗ trợ sự cố khẩn cấp trên mọi nẻo đường.</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.callBtn}
            onPress={() =>
              Alert.alert('Cứu hộ 24/7', 'Tính năng kết nối tổng đài đang được phát triển.')
            }
          >
            <Ionicons name="call" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.processCard}>
          <Text style={styles.processTitle}>Chi phí rõ ràng</Text>
          <Text style={styles.processText}>
            Cơ sở kiểm tra và báo giá trước. Bạn duyệt báo giá rồi thanh toán tiền bảo dưỡng
            trực tiếp cho cơ sở.
          </Text>
          <Text style={styles.processText}>
            Phí nhận và giao xe là khoản riêng do DrivePlus xác nhận trước khi điều phối.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}