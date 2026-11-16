import type { IconType } from 'react-icons'
import { IoConstruct, IoImages, IoPeople, IoSpeedometer } from 'react-icons/io5'

export type NavItem = { to: string; label: string; icon: IconType }

// Thứ tự và tên theo ADMIN_MASTER_PLAN.md mục Phase 1C.
export const NAV_ITEMS: NavItem[] = [
  { to: '/dispatch', label: 'Điều phối', icon: IoSpeedometer },
  { to: '/maintenance', label: 'Bảo dưỡng & Đăng kiểm', icon: IoConstruct },
  { to: '/handovers', label: 'Ảnh bàn giao', icon: IoImages },
  { to: '/drivers', label: 'Tài xế', icon: IoPeople },
]
