import { supabase } from './supabaseClient';
import { formatPrice } from '../utils/pricing';

/**
 * Lấy số dư ví của người dùng hiện tại (qua RPC my_wallet).
 * @returns {Promise<{ data: number | null, error: any }>}
 */
export const getMyWallet = async () => {
  const { data, error } = await supabase.rpc('my_wallet');
  return {
    data: data != null ? Number(data) : null,
    error,
  };
};

/**
 * Lấy danh sách giao dịch ví gần nhất của người dùng hiện tại (qua RPC my_wallet_transactions).
 * @param {number} [limit=30] Giới hạn số lượng giao dịch (1-100)
 * @returns {Promise<{ data: Array<{ id: string, type: string, amount: number, balance_after: number, ref_type: string | null, ref_id: string | null, note: string | null, created_at: string }> | null, error: any }>}
 */
export const getMyWalletTransactions = async (limit = 30) => {
  const { data, error } = await supabase.rpc('my_wallet_transactions', {
    p_limit: limit,
  });

  return {
    data: data
      ? data.map((item) => ({
          ...item,
          amount: Number(item.amount),
          balance_after: Number(item.balance_after),
        }))
      : null,
    error,
  };
};

export const MAX_DEMO_TOPUP = 1000000000;

/**
 * Nạp tiền mô phỏng vào ví (1.000đ - 1.000.000.000đ) (qua RPC wallet_topup_demo).
 * @param {number} amount Số tiền nạp
 * @returns {Promise<{ data: number | null, error: any }>}
 */
export const topupDemo = async (amount) => {
  const numericAmount = Math.round(Number(amount));
  if (isNaN(numericAmount) || numericAmount < 1000 || numericAmount > MAX_DEMO_TOPUP) {
    return {
      data: null,
      error: new Error('Số tiền nạp mô phỏng phải từ 1.000đ đến 1.000.000.000đ'),
    };
  }

  const { data, error } = await supabase.rpc('wallet_topup_demo', {
    p_amount: numericAmount,
  });

  if (error) {
    const msg = String(error.message || '');
    if (error.code === '22003' && msg.includes('5.000.000') && numericAmount > 5000000) {
      return {
        data: null,
        error: new Error(
          'Database hiện đang giới hạn tối đa 5.000.000đ/lần. Hãy chạy migration 034_fix_maintenance_approval_and_wallet.sql trong Supabase để nạp tới 1.000.000.000đ/lần, hoặc nạp tối đa 5.000.000đ.'
        ),
      };
    }
  }

  return {
    data: data != null ? Number(data) : null,
    error,
  };
};

/**
 * Lấy danh sách các khoản thanh toán của người dùng hiện tại (bảng payments).
 * @returns {Promise<{ data: Array<{ id: string, ref_type: string, ref_id: string, amount: number, wallet_amount: number, cash_amount: number, method: string, status: string, note: string | null, paid_at: string | null, created_at: string }> | null, error: any }>}
 */
export const getMyPayments = async () => {
  const { data, error } = await supabase
    .from('payments')
    .select('id, ref_type, ref_id, amount, wallet_amount, cash_amount, method, status, note, paid_at, created_at');

  return {
    data: data
      ? data.map((p) => ({
          ...p,
          amount: Number(p.amount),
          wallet_amount: Number(p.wallet_amount),
          cash_amount: Number(p.cash_amount),
        }))
      : null,
    error,
  };
};

/**
 * Định dạng chuỗi hiển thị thông tin thanh toán cho ActivityScreen.
 * @param {{ amount: number, wallet_amount: number, cash_amount: number, method: string, status: string } | null} p
 * @returns {string | null}
 */
export const formatPaymentLine = (p) => {
  if (!p) return null;
  if (p.status === 'failed') {
    return 'Thanh toán lỗi (chuyển tiền mặt)';
  }
  if (p.amount === 0) {
    return 'Miễn phí (0đ)';
  }
  if (p.wallet_amount > 0 && p.cash_amount > 0) {
    return `Ví ${formatPrice(p.wallet_amount)} + tiền mặt ${formatPrice(p.cash_amount)}`;
  }
  if (p.wallet_amount > 0 || p.method === 'wallet') {
    return `Đã thanh toán bằng ví: ${formatPrice(p.amount)}`;
  }
  return `Đã thanh toán tiền mặt: ${formatPrice(p.amount)}`;
};

