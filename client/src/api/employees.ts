import {
  EmployeeSchema,
  FullEmployeeSchema,
  type CreateEmployeeDTO,
  type ResetPasswordDTO,
  type UpdateEmployeeDTO,
} from '@app/shared';
import { z } from 'zod';
import { request, requestNoContent } from './http';

export interface EmployeeFilters {
  search?: string;
  departmentId?: string;
  status?: string;
}

export const listEmployees = ({ search, departmentId, status }: EmployeeFilters = {}) =>
  request(z.array(EmployeeSchema), '/employees', { query: { search, departmentId, status } });
export const createEmployee = (body: CreateEmployeeDTO) =>
  request(FullEmployeeSchema, '/employees', { method: 'POST', body });
export const updateEmployee = (id: string, body: UpdateEmployeeDTO) =>
  request(FullEmployeeSchema, `/employees/${id}`, { method: 'PATCH', body });
export const deactivateEmployee = (id: string) =>
  request(FullEmployeeSchema, `/employees/${id}/deactivate`, { method: 'POST' });
export const reactivateEmployee = (id: string) =>
  request(FullEmployeeSchema, `/employees/${id}/reactivate`, { method: 'POST' });
export const resetPassword = (id: string, body: ResetPasswordDTO) =>
  requestNoContent(`/employees/${id}/reset-password`, { method: 'POST', body });
