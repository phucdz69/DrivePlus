import { useEffect, useState } from 'react';
import { getLastLocation, subscribeToLocation } from '../services/locationTracking';

// Chỉ đọc vị trí cho UI; việc theo dõi GPS do locationTracking (qua DriverSessionContext) quản lý.
export function useDriverLocation() {
  const [location, setLocation] = useState(getLastLocation());

  useEffect(() => subscribeToLocation(setLocation), []);

  return location;
}
