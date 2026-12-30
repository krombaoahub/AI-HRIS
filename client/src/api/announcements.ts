import { AnnouncementSchema, type AnnouncementInput } from '@app/shared';
import { z } from 'zod';
import { request, requestNoContent } from './http';

export const listAnnouncements = () => request(z.array(AnnouncementSchema), '/announcements');
export const createAnnouncement = (body: AnnouncementInput) =>
  request(AnnouncementSchema, '/announcements', { method: 'POST', body });
export const updateAnnouncement = (id: string, body: AnnouncementInput) =>
  request(AnnouncementSchema, `/announcements/${id}`, { method: 'PUT', body });
export const deleteAnnouncement = (id: string) =>
  requestNoContent(`/announcements/${id}`, { method: 'DELETE' });
