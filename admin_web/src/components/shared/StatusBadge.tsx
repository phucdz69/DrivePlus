import React from 'react'
import { BOOKING_STATUS, DRIVER_STATUS, type StatusConfig } from '@/constants/status'

interface StatusBadgeProps {
  status: string
  type?: 'booking' | 'driver'
  className?: string
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type = 'booking',
  className = '',
}) => {
  const map = type === 'driver' ? DRIVER_STATUS : BOOKING_STATUS
  const cfg: StatusConfig = map[status] || {
    label: status,
    color: '#64748B',
    bg: '#F1F5F9',
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${className}`}
      style={{
        backgroundColor: cfg.bg,
        color: cfg.color,
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full mr-1.5"
        style={{ backgroundColor: cfg.color }}
      />
      {cfg.label}
    </span>
  )
}
