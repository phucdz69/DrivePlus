// Giống formatPrice ở user_app/src/utils/pricing.js.
export const formatPrice = (n: number | string | null | undefined): string =>
  n == null ? '' : `${Number(n).toLocaleString('vi-VN')}đ`

export const formatDateTime = (iso: string | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

export const formatDistance = (km: number | string | null | undefined): string =>
  km == null ? '' : `${Number(km).toFixed(1)} km`
