import { supabase } from './supabaseClient';

const getBaseUrl = () => {
  const url = process.env.EXPO_PUBLIC_API_URL;
  if (!url) {
    console.warn('Cảnh báo: Chưa cấu hình biến EXPO_PUBLIC_API_URL trong .env');
  }
  return (url || '').replace(/\/$/, '');
};

/**
 * Gửi yêu cầu HTTP đến Backend DrivePlus.
 * Tự động đính kèm Supabase JWT token qua header Authorization: Bearer <token>.
 *
 * @param {string} path Đường dẫn API (ví dụ: '/maps/autocomplete?input=hanoi')
 * @param {RequestInit & { params?: Record<string, any> }} [options] Các tùy chọn fetch
 * @returns {Promise<{ data: any, error: Error | null }>}
 */
export const request = async (path, options = {}) => {
  let timeoutId = null;
  try {
    const baseUrl = getBaseUrl();
    if (!baseUrl) {
      console.warn(`[API Lỗi] Thiếu EXPO_PUBLIC_API_URL khi gọi ${path.split('?')[0]}`);
      return {
        data: null,
        error: new Error('Thiếu cấu hình EXPO_PUBLIC_API_URL trong .env'),
      };
    }

    // 1. Lấy access_token từ session hiện tại của Supabase
    let token = null;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      token = sessionData?.session?.access_token || null;
    } catch (authErr) {
      console.warn('Lỗi khi lấy Supabase session:', authErr?.message);
    }

    // 2. Thiết lập Headers
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    // 3. Xử lý URL và Query Params nếu có
    let normalizedPath = path.startsWith('/') ? path : `/${path}`;
    if (options.params) {
      const qs = new URLSearchParams(options.params).toString();
      if (qs) {
        normalizedPath += (normalizedPath.includes('?') ? '&' : '?') + qs;
      }
    }

    const url = `${baseUrl}${normalizedPath}`;

    // 4. Gọi fetch (hỗ trợ timeoutMs để không bị treo lâu khi server đang ngủ)
    const { params: _ignoredParams, timeoutMs, ...fetchOptions } = options;
    const controller =
      timeoutMs > 0 && typeof AbortController !== 'undefined' && !fetchOptions.signal
        ? new AbortController()
        : null;
    if (controller) {
      timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    }

    const res = await fetch(url, {
      ...fetchOptions,
      ...(controller ? { signal: controller.signal } : {}),
      headers,
    });

    const json = await res.json().catch(() => null);

    if (!res.ok) {
      const errMsg = json?.error || `Yêu cầu thất bại (HTTP ${res.status})`;
      console.warn(`[API Lỗi] HTTP ${res.status} tại ${path.split('?')[0]}: ${errMsg}`);
      const err = new Error(errMsg);
      if (json?.code) err.code = json.code;
      err.status = res.status;
      return { data: null, error: err };
    }

    return { data: json, error: null };
  } catch (err) {
    console.warn(`[API Lỗi] Kết nối thất bại tại ${path.split('?')[0]}: ${err?.message || err}`);
    return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

