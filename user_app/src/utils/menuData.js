import NavigationName from '../constants/NavigationName';

export const MENU_SERVICES = [
  {
    id: 1,
    title: 'Dịch vụ chính',
    services: [
      { id: 1, name: 'Đặt xe', icon: 'car-sport', path: NavigationName.BookingCar },
      { id: 2, name: 'Thuê tài xế', icon: 'person', path: NavigationName.HireDriver },
      { id: 3, name: 'Xe sân bay', icon: 'airplane', path: NavigationName.AirportRide },
    ],
  },
  {
    id: 2,
    title: 'Tiện ích',
    services: [
      { id: 4, name: 'Bảo dưỡng', icon: 'build', path: NavigationName.Maintenance },
      { id: 5, name: 'Lịch sử', icon: 'time', path: NavigationName.Activity },
    ],
  },
];