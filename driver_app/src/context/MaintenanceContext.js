import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  acceptMaintenance,
  advanceMaintenance,
  cancelMaintenanceJob,
  driverQuoteMaintenance,
  getMyActiveMaintenance,
  subscribeToMaintenance,
  subscribeToMaintenanceBoard,
} from '../services/maintenanceApi';
import { useAuth } from './AuthContext';
import { getErrorCode } from '../utils/errors';
import { notify } from '../utils/notify';
import { playOfferAlert, showOfferNotification } from '../utils/offerAlert';
import { isJobActive } from '../state/maintenanceFlow';

const MaintenanceContext = createContext(undefined);

// Giữ đơn bảo dưỡng/đăng kiểm tài xế đang làm. Server là nguồn sự thật: mỗi lần mở app, kết nối
// lại Realtime hoặc gặp STATE_CONFLICT đều đọc lại đơn từ DB.
export const MaintenanceProvider = ({ children }) => {
  const { user } = useAuth();
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const busyRef = useRef(false);
  const activeJobRef = useRef(null);
  const notifiedApprovedIdsRef = useRef(new Set());
  const notifiedCancelledIdsRef = useRef(new Set());

  useEffect(() => {
    activeJobRef.current = job;
  }, [job]);

  const refresh = useCallback(async () => {
    const { data, error: loadError } = await getMyActiveMaintenance();
    if (loadError) return;
    setJob(isJobActive(data) ? data : null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: loadError } = await getMyActiveMaintenance();
      if (!cancelled && !loadError) setJob(isJobActive(data) ? data : null);
    })();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [refresh]);

  // Đơn đang làm thay đổi (khách hủy, khách duyệt báo giá, bước đổi) thì cập nhật & báo ngay.
  const jobId = job?.id ?? null;
  useEffect(() => {
    if (!jobId) return undefined;
    return subscribeToMaintenance(jobId, {
      onChange: (next) => {
        const prev = activeJobRef.current;
        if (next.status === 'cancelled' && prev?.status !== 'cancelled') {
          if (!notifiedCancelledIdsRef.current.has(next.id)) {
            notifiedCancelledIdsRef.current.add(next.id);
            setError('MAINTENANCE_CANCELLED');
            notify('Đơn dịch vụ đã bị hủy', 'Khách hàng vừa hủy đơn bảo dưỡng / đăng kiểm.');
          }
        } else if (!prev?.customer_approved_at && next?.customer_approved_at) {
          if (!notifiedApprovedIdsRef.current.has(next.id)) {
            notifiedApprovedIdsRef.current.add(next.id);
            playOfferAlert();
            showOfferNotification(
              'Khách đã xác nhận báo giá',
              'Khách hàng đã đồng ý và thanh toán báo giá. Bạn có thể tiến hành trả xe.',
            );
          }
        }
        setJob(isJobActive(next) ? next : null);
      },
      onStatus: (status) => {
        if (status === 'SUBSCRIBED') refresh();
      },
    });
  }, [jobId, refresh]);

  // Thông báo popup nhẹ khi có đơn bảo dưỡng/đăng kiểm mới lên bảng (nếu tài xế chưa bận đơn nào).
  useEffect(() => {
    if (!user?.id) return undefined;
    return subscribeToMaintenanceBoard({
      onInsert: (inserted) => {
        if (activeJobRef.current) return;
        if (!inserted || inserted.driver_id || inserted.status !== 'pending') return;
        const label = inserted.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe';
        const vehicle = [inserted.vehicle_make, inserted.vehicle_name].filter(Boolean).join(' ') || 'xe khách';
        showOfferNotification(`Có đơn ${label} mới`, `${vehicle} tại ${inserted.pickup_address || 'khu vực gần bạn'}`);
      },
    });
  }, [user?.id]);

  // Chặn bấm hai lần bằng ref (setState chưa kịp render).
  const runExclusive = useCallback(async (task) => {
    if (busyRef.current) return { error: null, skipped: true };
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      return await task();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const accept = useCallback(
    (id) =>
      runExclusive(async () => {
        const { data, error: acceptError } = await acceptMaintenance(id);
        if (acceptError) return { error: acceptError };
        setJob(data);
        return { data, error: null };
      }),
    [runExclusive],
  );

  const advance = useCallback(
    (nextStage) =>
      runExclusive(async () => {
        const current = job;
        if (!current) return { error: null };
        const { data, error: advanceError } = await advanceMaintenance(current.id, nextStage);
        if (advanceError) {
          if (getErrorCode(advanceError) === 'STATE_CONFLICT') await refresh();
          return { error: advanceError };
        }
        // Bước cuối (delivered) kết thúc đơn; giữ lại để màn hình hiện tổng kết.
        setJob(data);
        return { data, error: null };
      }),
    [job, refresh, runExclusive],
  );

  const cancel = useCallback(
    () =>
      runExclusive(async () => {
        if (!job) return { error: null };
        const { error: cancelError } = await cancelMaintenanceJob(job.id);
        if (cancelError) return { error: cancelError };
        setJob(null);
        return { error: null };
      }),
    [job, runExclusive],
  );

  const sendQuote = useCallback(
    ({ transportFee, repairQuote, note }) =>
      runExclusive(async () => {
        if (!job) return { error: new Error('Không tìm thấy đơn đang làm') };
        const { data, error: quoteError } = await driverQuoteMaintenance(job.id, {
          transportFee,
          repairQuote,
          note,
        });
        if (quoteError) return { error: quoteError };
        if (data) setJob(data);
        return { data, error: null };
      }),
    [job, runExclusive],
  );

  const finish = useCallback(() => setJob(null), []);
  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(
    () => ({ job, busy, error, accept, advance, cancel, sendQuote, finish, refresh, clearError }),
    [job, busy, error, accept, advance, cancel, sendQuote, finish, refresh, clearError],
  );

  return <MaintenanceContext.Provider value={value}>{children}</MaintenanceContext.Provider>;
};

export const useMaintenanceJob = () => {
  const context = useContext(MaintenanceContext);
  if (context === undefined) {
    throw new Error('useMaintenanceJob must be used inside MaintenanceProvider');
  }
  return context;
};
