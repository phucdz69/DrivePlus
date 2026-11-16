// DỮ LIỆU MẪU — chỉ để demo giao diện màn Wallet.
// Backend ví thật (bảng wallets + wallet_transactions trong Supabase) làm sau,
// cùng giai đoạn Admin. Khi đó chỉ cần sửa WalletScreen đọc từ service, không đổi UI.
export const WALLET_BALANCE = 1250000;

export const WALLET_TRANSACTIONS = [
  { id: 'tx_1', title: 'Thanh toán chuyến xe', time: '09:42 10/10/2026', amount: -45000 },
  { id: 'tx_2', title: 'Nạp tiền vào ví', time: '15:20 08/10/2026', amount: 500000 },
  { id: 'tx_3', title: 'Hoàn tiền khuyến mãi', time: '11:05 05/10/2026', amount: 20000 },
  { id: 'tx_4', title: 'Thanh toán bảo dưỡng', time: '14:30 01/10/2026', amount: -1595000 },
  { id: 'tx_5', title: 'Nạp tiền vào ví', time: '09:00 28/09/2026', amount: 2000000 },
];
