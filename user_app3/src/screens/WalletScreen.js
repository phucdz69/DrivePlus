import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { styles } from './WalletScreen.styles';
import { getMyWallet, getMyWalletTransactions, topupDemo } from '../services/walletService';
import { formatPrice } from '../utils/pricing';

const QUICK_AMOUNTS = [100000, 500000, 2000000, 5000000];

const showAlert = (title, message) => {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
};

const comingSoon = () =>
  showAlert('Thông báo', 'Tính năng rút tiền đang được phát triển.');

const formatAmount = (n) => `${n > 0 ? '+' : ''}${formatPrice(n)}`;

const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (num) => num.toString().padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

const getTransactionTitle = (item) => {
  switch (item.type) {
    case 'topup':
      return 'Nạp tiền vào ví';
    case 'payment':
      if (item.ref_type === 'booking') return 'Thanh toán chuyến xe';
      if (item.ref_type === 'maintenance') return 'Thanh toán bảo dưỡng';
      return 'Thanh toán dịch vụ';
    case 'refund':
      return 'Hoàn tiền';
    case 'adjustment':
      return 'Điều chỉnh số dư';
    default:
      return 'Giao dịch ví';
  }
};

export default function WalletScreen() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTopupLoading, setIsTopupLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const amountInputRef = useRef(null);

  const loadWalletData = async () => {
    setErrorMsg('');
    const [walletRes, txRes] = await Promise.all([
      getMyWallet(),
      getMyWalletTransactions(50),
    ]);

    if (walletRes.error || txRes.error) {
      setErrorMsg(
        walletRes.error?.message ||
          txRes.error?.message ||
          'Không thể tải dữ liệu ví'
      );
    } else {
      setBalance(walletRes.data ?? 0);
      setTransactions(txRes.data ?? []);
    }
    setIsLoading(false);
    setIsRefreshing(false);
  };

  useFocusEffect(
    useCallback(() => {
      loadWalletData();
    }, [])
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadWalletData();
  };

  const handleSelectQuickAmount = (val) => {
    setCustomAmount(val.toString());
  };

  const handleTopup = async () => {
    const rawVal = customAmount.replace(/\D/g, '');
    const amount = Number(rawVal);
    if (!amount || amount < 1000 || amount > 1000000000) {
      showAlert(
        'Số tiền không hợp lệ',
        'Vui lòng chọn hoặc nhập số tiền nạp mô phỏng từ 1.000đ đến 1.000.000.000đ.'
      );
      return;
    }

    setIsTopupLoading(true);
    const { data: newBalance, error } = await topupDemo(amount);
    setIsTopupLoading(false);

    if (error) {
      showAlert(
        'Nạp tiền thất bại',
        error.message || 'Có lỗi xảy ra khi nạp tiền mô phỏng.'
      );
      return;
    }

    setCustomAmount('');
    showAlert(
      'Nạp tiền thành công',
      `Đã nạp ${formatPrice(amount)} vào ví mô phỏng.\nSố dư mới: ${formatPrice(newBalance)}.`
    );
    loadWalletData();
  };

  const renderItem = ({ item }) => {
    const isOut = item.amount < 0;
    const title = getTransactionTitle(item);

    return (
      <View style={styles.txCard}>
        <View
          style={[
            styles.txIconBox,
            { backgroundColor: isOut ? '#FEE2E2' : '#DCFCE7' },
          ]}
        >
          <Ionicons
            name={isOut ? 'arrow-up-outline' : 'arrow-down-outline'}
            size={20}
            color={isOut ? '#DC2626' : '#16A34A'}
          />
        </View>
        <View style={styles.txInfo}>
          <Text style={styles.txTitle}>{title}</Text>
          <Text style={styles.txTime}>{formatTime(item.created_at)}</Text>
          {item.note && item.note !== title ? (
            <Text style={styles.txNote} numberOfLines={2}>
              {item.note}
            </Text>
          ) : null}
        </View>
        <Text
          style={[
            styles.txAmount,
            { color: isOut ? '#DC2626' : '#16A34A' },
          ]}
        >
          {formatAmount(item.amount)}
        </Text>
      </View>
    );
  };

  const currentNumericAmount = Number(customAmount.replace(/\D/g, ''));

  const renderHeader = () => (
    <View>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Ví của tôi</Text>
      </View>

      {/* Thẻ số dư */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Số dư khả dụng</Text>
        <Text style={styles.balanceValue}>{formatPrice(balance)}</Text>

        {/* Thông báo ví mô phỏng rõ ràng */}
        <View style={styles.demoNotice}>
          <Ionicons name="information-circle-outline" size={14} color="#BFDBFE" />
          <Text style={styles.demoNoticeText}>
            Số dư mô phỏng, không phải tiền thật
          </Text>
        </View>

        <View style={styles.balanceRow}>
          <TouchableOpacity
            style={styles.balanceBtn}
            onPress={() => {
              amountInputRef.current?.focus?.();
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.balanceBtnText}>Nạp nhanh</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.balanceBtn}
            onPress={comingSoon}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-up-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.balanceBtnText}>Rút tiền</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Khu vực nạp tiền mô phỏng */}
      <View style={styles.topupCard}>
        <View style={styles.topupHeader}>
          <Ionicons name="wallet-outline" size={18} color="#2563EB" />
          <Text style={styles.topupTitle}>Nạp tiền mô phỏng</Text>
        </View>
        <Text style={styles.topupDesc}>
          Chọn mức nạp nhanh hoặc nhập số tiền bất kỳ vào ô bên dưới (1.000đ – 1.000.000.000đ)
        </Text>

        {/* Các mức chọn nhanh */}
        <View style={styles.quickGrid}>
          {QUICK_AMOUNTS.map((val) => {
            const isActive = currentNumericAmount === val;
            return (
              <TouchableOpacity
                key={val}
                style={[styles.quickBtn, isActive && styles.quickBtnActive]}
                onPress={() => handleSelectQuickAmount(val)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.quickBtnText,
                    isActive && styles.quickBtnTextActive,
                  ]}
                >
                  {formatPrice(val)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Ô nhập số tiền bất kỳ */}
        <View style={styles.inputRow}>
          <TextInput
            ref={amountInputRef}
            style={styles.amountInput}
            value={customAmount}
            onChangeText={setCustomAmount}
            placeholder="Nhập số tiền bất kỳ (VNĐ)..."
            placeholderTextColor="#94A3B8"
            keyboardType="number-pad"
            editable={!isTopupLoading}
          />
          <TouchableOpacity
            style={[
              styles.topupSubmitBtn,
              (isTopupLoading || !customAmount.trim()) &&
                styles.topupSubmitBtnDisabled,
            ]}
            onPress={handleTopup}
            disabled={isTopupLoading || !customAmount.trim()}
            activeOpacity={0.8}
          >
            {isTopupLoading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.topupSubmitBtnText}>Nạp ngay</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Thông báo lỗi nếu có */}
      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMsg}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadWalletData}>
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Lịch sử giao dịch</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          ListHeaderComponent={renderHeader}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={['#2563EB']}
            />
          }
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#2563EB" />
              </View>
            ) : (
              <Text style={styles.empty}>Bạn chưa có giao dịch nào.</Text>
            )
          }
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
