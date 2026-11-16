import NavigationName from '../constants/NavigationName';

/**
 * Điều hướng quay về Trang chủ (tab Home nằm trong UserTabs) an toàn và chuẩn xác.
 * Dùng navigation.reset để dọn sạch stack các màn hình dịch vụ (TripTracking, Rating...)
 * và đưa người dùng về đúng root UserTabs -> tab Home.
 *
 * @param {object} navigation - Đối tượng navigation của React Navigation
 */
export const goHome = (navigation) => {
  if (!navigation) return;

  // 1. Ưu tiên dùng reset để xóa sạch stack, tránh để lại màn hình theo dõi trong lịch sử
  try {
    if (typeof navigation.reset === 'function') {
      navigation.reset({
        index: 0,
        routes: [
          {
            name: NavigationName.UserTabs,
            params: {
              screen: NavigationName.Home,
            },
          },
        ],
      });
      return;
    }
  } catch {
    // Fallback sang các phương thức khác nếu reset gặp ngoại lệ
  }

  // 2. Fallback: popToTop nếu còn màn hình trong stack
  try {
    if (typeof navigation.popToTop === 'function' && navigation.canGoBack?.()) {
      navigation.popToTop();
    }
  } catch {
    // Bỏ qua lỗi popToTop
  }

  // 3. Fallback: navigate tường minh tới màn UserTabs kèm param screen: Home
  try {
    navigation.navigate(NavigationName.UserTabs, {
      screen: NavigationName.Home,
    });
  } catch (err) {
    console.warn('goHome fallback error:', err);
  }
};

export default goHome;

