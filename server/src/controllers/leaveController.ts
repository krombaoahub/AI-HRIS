import {
  AdjustLeaveBalanceSchema,
  CreateLeaveRequestSchema,
  DecideLeaveRequestSchema,
  EmptyObjectSchema,
  IdParamsSchema,
  LeaveBalanceQuerySchema,
  LeaveListQuerySchema,
} from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { LeaveService } from '../services/leaveService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createLeaveController(service: LeaveService) {
  return {
    list: asyncHandler((req, res) => {
      const query = parseRequest(LeaveListQuerySchema, req.query, 'query');
      res.json({ data: service.list(authOf(req), query) });
    }),

    get: asyncHandler((req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      res.json({ data: service.get(authOf(req), id) });
    }),

    create: asyncHandler(async (req, res) => {
      const dto = parseRequest(CreateLeaveRequestSchema, req.body, 'body');
      res.status(201).json({ data: await service.create(authOf(req), dto) });
    }),

    decide: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const dto = parseRequest(DecideLeaveRequestSchema, req.body, 'body');
      res.json({ data: await service.decide(authOf(req), id, dto) });
    }),

    cancel: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      parseRequest(EmptyObjectSchema, req.body, 'body');
      res.json({ data: await service.cancel(authOf(req), id) });
    }),

    balances: asyncHandler((req, res) => {
      const query = parseRequest(LeaveBalanceQuerySchema, req.query, 'query');
      res.json({ data: service.balances(authOf(req), query) });
    }),

    adjustBalance: asyncHandler(async (req, res) => {
      const dto = parseRequest(AdjustLeaveBalanceSchema, req.body, 'body');
      res.status(201).json({ data: await service.adjustBalance(authOf(req), dto) });
    }),
  };
}
