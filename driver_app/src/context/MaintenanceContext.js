import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  acceptMaintenance,
  advanceMaintenance,
  cancelMaintenanceJob,
  driverQuoteMaintenance,
  getMyActiveMaintenance,
  subscribeToMaintenance,
} from '../services/maintenanceApi';
import { getErrorCode } from '../utils/errors';
import { isJobActive } from '../state/maintenanceFlow';

const MaintenanceContext = createContext(undefined);

// Giữ đơn bảo dưỡng/đăng kiểm tài xế đang làm. Server là nguồn sự thật: mỗi lần mở app, kết nối
// lại Realtime hoặc gặp STATE_CONFLICT đều đọc lại đơn từ DB.
export const MaintenanceProvider = ({ children }) => {
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const busyRef = useRef(false);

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

  // Đơn đang làm thay đổi (khách hủy, bước đổi) thì cập nhật ngay.
  const jobId = job?.id ?? null;
  useEffect(() => {
    if (!jobId) return undefined;
    return subscribeToMaintenance(jobId, {
      onChange: (next) => {
        if (next.status === 'cancelled') setError('MAINTENANCE_CANCELLED');
        setJob(isJobActive(next) ? next : null);
      },
      onStatus: (status) => {
        if (status === 'SUBSCRIBED') refresh();
      },
    });
  }, [jobId, refresh]);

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
