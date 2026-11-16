import React from 'react'
import {
  IoCarSport,
  IoAirplane,
  IoConstruct,
  IoDocumentText,
  IoPerson,
} from 'react-icons/io5'
import { SERVICES } from '@/constants/services'

interface ServiceBadgeProps {
  serviceType: string
  className?: string
}

export const ServiceBadge: React.FC<ServiceBadgeProps> = ({
  serviceType,
  className = '',
}) => {
  const cfg = SERVICES[serviceType] || { label: serviceType, color: '#64748B' }

  const renderIcon = () => {
    switch (serviceType) {
      case 'car':
        return <IoCarSport className="w-3.5 h-3.5 mr-1 shrink-0" />
      case 'hire_driver':
        return <IoPerson className="w-3.5 h-3.5 mr-1 shrink-0" />
      case 'airport':
        return <IoAirplane className="w-3.5 h-3.5 mr-1 shrink-0" />
      case 'periodic':
        return <IoConstruct className="w-3.5 h-3.5 mr-1 shrink-0" />
      case 'inspection':
        return <IoDocumentText className="w-3.5 h-3.5 mr-1 shrink-0" />
      default:
        return null
    }
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 ${className}`}
    >
      {renderIcon()}
      {cfg.label}
    </span>
  )
}
