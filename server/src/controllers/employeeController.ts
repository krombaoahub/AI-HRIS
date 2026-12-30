import {
  CreateEmployeeSchema,
  EmployeeListQuerySchema,
  EmptyObjectSchema,
  IdParamsSchema,
  ResetPasswordSchema,
  UpdateEmployeeSchema,
} from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { EmployeeService } from '../services/employeeService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createEmployeeController(service: EmployeeService) {
  return {
    list: asyncHandler((req, res) => {
      const query = parseRequest(EmployeeListQuerySchema, req.query, 'query');
      res.json({ data: service.list(authOf(req), query) });
    }),

    get: asyncHandler((req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      res.json({ data: service.get(authOf(req), id) });
    }),

    create: asyncHandler(async (req, res) => {
      const dto = parseRequest(CreateEmployeeSchema, req.body, 'body');
      res.status(201).json({ data: await service.create(authOf(req), dto) });
    }),

    update: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const dto = parseRequest(UpdateEmployeeSchema, req.body, 'body');
      res.json({ data: await service.update(authOf(req), id, dto) });
    }),

    deactivate: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      parseRequest(EmptyObjectSchema, req.body, 'body');
      res.json({ data: await service.deactivate(authOf(req), id) });
    }),

    reactivate: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      parseRequest(EmptyObjectSchema, req.body, 'body');
      res.json({ data: await service.reactivate(authOf(req), id) });
    }),

    resetPassword: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const dto = parseRequest(ResetPasswordSchema, req.body, 'body');
      await service.resetPassword(authOf(req), id, dto.temporaryPassword);
      res.status(204).end();
    }),
  };
}
