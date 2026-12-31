import { SettingsSchema, type UpdateSettingsDTO } from '@app/shared';
import { request } from './http';

export const getSettings = () => request(SettingsSchema, '/settings');
export const updateSettings = (body: UpdateSettingsDTO) =>
  request(SettingsSchema, '/settings', { method: 'PUT', body });
