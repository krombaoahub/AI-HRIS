import { DepartmentSchema, type DepartmentInput } from '@app/shared';
import { z } from 'zod';
import { request, requestNoContent } from './http';

export const listDepartments = () => request(z.array(DepartmentSchema), '/departments');
export const createDepartment = (body: DepartmentInput) =>
  request(DepartmentSchema, '/departments', { method: 'POST', body });
export const updateDepartment = (id: string, body: DepartmentInput) =>
  request(DepartmentSchema, `/departments/${id}`, { method: 'PUT', body });
export const deleteDepartment = (id: string) =>
  requestNoContent(`/departments/${id}`, { method: 'DELETE' });
