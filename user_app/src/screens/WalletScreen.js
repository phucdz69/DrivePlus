import React from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { styles } from './WalletScreen.styles';
import { WALLET_BALANCE, WALLET_TRANSACTIONS } from '../data/walletData';
import { formatPrice } from '../utils/pricing';

const comingSoon = () => Alert.alert('Thông báo', 'Tính năng đang được phát triển.');

const formatAmount = (n) => `${n < 0 ? '-' : '+'}${formatPrice(Math.abs(n))}`;

export default function WalletScreen() {
  const renderItem = ({ item }) => {
    const isOut = item.amount < 0;
    return (
      <View style={styles.txCard}>
        <View style={[styles.txIconBox, { backgroundColor: isOut ? '#FEE2E2' : '#DCFCE7' }]}>
          <Ionicons
            name={isOut ? 'arrow-up-outline' : 'arrow-down-outline'}
            size={20}
            color={isOut ? '#DC2626' : '#16A34A'}
          />
        </View>
        <View style={styles.txInfo}>
          <Text style={styles.txTitle}>{item.title}</Text>
          <Text style={styles.txTime}>{item.time}</Text>
        </View>
        <Text style={[styles.txAmount, { color: isOut ? '#1F2937' : '#16A34A' }]}>
          {formatAmount(item.amount)}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Ví của tôi</Text>
      </View>

      {/* Thẻ số dư */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Số dư khả dụng</Text>
        <Text style={styles.balanceValue}>{formatPrice(WALLET_BALANCE)}</Text>
        <View style={styles.balanceRow}>
          <TouchableOpacity style={styles.balanceBtn} onPress={comingSoon} activeOpacity={0.8}>
            <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.balanceBtnText}>Nạp tiền</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.balanceBtn} onPress={comingSoon} activeOpacity={0.8}>
            <Ionicons name="arrow-up-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.balanceBtnText}>Rút tiền</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Lịch sử giao dịch (dữ liệu mẫu) */}
      <Text style={styles.sectionTitle}>Lịch sử giao dịch</Text>
      <FlatList
        data={WALLET_TRANSACTIONS}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Text style={styles.empty}>Bạn chưa có giao dịch nào.</Text>}
      />
    </SafeAreaView>
  );
}
