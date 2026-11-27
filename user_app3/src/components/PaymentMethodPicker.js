import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getMyWallet } from '../services/walletService';
import { formatPrice } from '../utils/pricing';
import { styles } from './PaymentMethodPicker.styles';

export default function PaymentMethodPicker({ value = 'cash', onChange, amount }) {
  const [balance, setBalance] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getMyWallet().then(({ data }) => {
      if (!cancelled) {
        setBalance(data ?? 0);
        setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const numAmount = amount != null ? Number(amount) : null;
  const isInsufficient =
    numAmount != null && numAmount > 0 && balance != null && balance < numAmount;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Phương thức thanh toán</Text>

      <View style={styles.optionsRow}>
        {/* Lựa chọn Tiền mặt */}
        <TouchableOpacity
          style={[styles.optionCard, value === 'cash' && styles.optionCardActive]}
          onPress={() => onChange?.('cash')}
          activeOpacity={0.8}
        >
          <View style={styles.optionHeader}>
            <View
              style={[
                styles.iconBox,
                value === 'cash' ? styles.iconBoxActive : styles.iconBoxInactive,
              ]}
            >
              <Ionicons
                name="cash-outline"
                size={18}
                color={value === 'cash' ? '#2563EB' : '#64748B'}
              />
            </View>
            <View style={styles.radio}>
              {value === 'cash' && <View style={styles.radioDot} />}
            </View>
          </View>
          <Text style={[styles.optionTitle, value === 'cash' && styles.optionTitleActive]}>
            Tiền mặt
          </Text>
          <Text style={styles.optionSubtitle}>Thanh toán trực tiếp</Text>
        </TouchableOpacity>

        {/* Lựa chọn Ví DrivePlus */}
        <TouchableOpacity
          style={[
            styles.optionCard,
            value === 'wallet' && styles.optionCardActive,
            isInsufficient && value === 'wallet' && styles.optionCardWarning,
          ]}
          onPress={() => onChange?.('wallet')}
          activeOpacity={0.8}
        >
          <View style={styles.optionHeader}>
            <View
              style={[
                styles.iconBox,
                value === 'wallet' ? styles.iconBoxActive : styles.iconBoxInactive,
              ]}
            >
              <Ionicons
                name="wallet-outline"
                size={18}
                color={value === 'wallet' ? '#2563EB' : '#64748B'}
              />
            </View>
            <View style={styles.radio}>
              {value === 'wallet' && <View style={styles.radioDot} />}
            </View>
          </View>
          <Text style={[styles.optionTitle, value === 'wallet' && styles.optionTitleActive]}>
            Ví DrivePlus
          </Text>
          <Text style={styles.balanceText} numberOfLines={1}>
            {isLoading ? 'Đang tải...' : `Số dư: ${formatPrice(balance)}`}
          </Text>
          {isInsufficient ? (
            <View style={styles.insufficientBadge}>
              <Text style={styles.insufficientText}>Không đủ số dư</Text>
            </View>
          ) : (
            <Text style={styles.optionSubtitle}>Ví mô phỏng</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Cảnh báo khi người dùng chọn Ví mà số dư không đủ */}
      {value === 'wallet' && isInsufficient && (
        <View style={styles.warningBox}>
          <Ionicons name="alert-circle-outline" size={16} color="#DC2626" />
          <Text style={styles.warningText}>
            Số dư ví ({formatPrice(balance)}) không đủ thanh toán ước tính (
            {formatPrice(numAmount)}). Vui lòng nạp thêm tiền vào ví hoặc chọn Tiền mặt.
          </Text>
        </View>
      )}
    </View>
  );
}

