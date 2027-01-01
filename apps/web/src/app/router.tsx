import type { RouteObject } from 'react-router';
import { BookingPage } from '../features/booking/booking-page';
import { AdminLoadError } from './admin-load-error';
import { HomePage } from './home-page';

export const routes: RouteObject[] = [
  { path: '/r/:token', element: <BookingPage /> },
  {
    // El panel se descarga aparte: la web de reservas no lo necesita
    path: '/admin/*',
    lazy: async () => ({ Component: (await import('../features/admin/admin-app')).AdminApp }),
    hydrateFallbackElement: <></>,
    errorElement: <AdminLoadError />,
  },
  { path: '*', element: <HomePage /> },
];
