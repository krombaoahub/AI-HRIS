import { WorkLocationSchema, type WorkLocationInput } from '@app/shared';
import { z } from 'zod';
import { request, requestNoContent } from './http';

export const listWorkLocations = () => request(z.array(WorkLocationSchema), '/work-locations');
export const createWorkLocation = (body: WorkLocationInput) =>
  request(WorkLocationSchema, '/work-locations', { method: 'POST', body });
export const updateWorkLocation = (id: string, body: WorkLocationInput) =>
  request(WorkLocationSchema, `/work-locations/${id}`, { method: 'PUT', body });
export const deleteWorkLocation = (id: string) =>
  requestNoContent(`/work-locations/${id}`, { method: 'DELETE' });
