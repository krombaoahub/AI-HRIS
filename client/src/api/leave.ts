import {
  LeaveBalanceSummarySchema,
  LeaveRequestSchema,
  type AdjustLeaveBalanceDTO,
  type CreateLeaveRequestDTO,
  type DecideLeaveRequestDTO,
  type LeaveStatus,
  type Scope,
} from '@app/shared';
import { z } from 'zod';
import { request } from './http';

export interface LeaveFilters {
  scope: Scope;
  status?: LeaveStatus;
  year?: number;
}

export const listLeaveRequests = ({ scope, status, year }: LeaveFilters) =>
  request(z.array(LeaveRequestSchema), '/leave-requests', { query: { scope, status, year } });
export const createLeaveRequest = (body: CreateLeaveRequestDTO) =>
  request(LeaveRequestSchema, '/leave-requests', { method: 'POST', body });
export const decideLeaveRequest = (id: string, body: DecideLeaveRequestDTO) =>
  request(LeaveRequestSchema, `/leave-requests/${id}/decision`, { method: 'POST', body });
export const cancelLeaveRequest = (id: string) =>
  request(LeaveRequestSchema, `/leave-requests/${id}/cancel`, { method: 'POST' });
export const getLeaveBalances = (year?: number, employeeId?: string) =>
  request(LeaveBalanceSummarySchema, '/leave-balances', { query: { employeeId, year } });
export const adjustLeaveBalance = (body: AdjustLeaveBalanceDTO) =>
  request(LeaveBalanceSummarySchema, '/leave-balances/adjustments', { method: 'POST', body });
