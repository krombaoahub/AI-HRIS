import {
  CurrentUserSchema,
  type ChangePasswordDTO,
  type LoginDTO,
  type UpdateProfileDTO,
} from '@app/shared';
import { request, requestNoContent } from './http';

export const getCurrentUser = () => request(CurrentUserSchema, '/auth/me');
export const login = (body: LoginDTO) =>
  request(CurrentUserSchema, '/auth/login', { method: 'POST', body });
export const logout = () => requestNoContent('/auth/logout', { method: 'POST' });
export const changePassword = (body: ChangePasswordDTO) =>
  requestNoContent('/auth/change-password', { method: 'POST', body });
export const updateProfile = (body: UpdateProfileDTO) =>
  request(CurrentUserSchema, '/profile', { method: 'PATCH', body });
