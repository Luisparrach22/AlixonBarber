import type { RouteObject } from 'react-router';
import { BookingPage } from '../features/booking/booking-page';
import { HomePage } from './home-page';

export const routes: RouteObject[] = [
  { path: '/r/:token', element: <BookingPage /> },
  { path: '*', element: <HomePage /> },
];
