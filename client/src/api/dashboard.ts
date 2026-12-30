import { DashboardSchema } from '@app/shared';
import { request } from './http';

export const getDashboard = () => request(DashboardSchema, '/dashboard');
