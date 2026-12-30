import {
  adminBarberSchema,
  adminBarbersResponseSchema,
  adminServiceSchema,
  adminServicesResponseSchema,
  createBarberBodySchema,
  createServiceBodySchema,
  createTimeOffBodySchema,
  dateRangeQuerySchema,
  idParamsSchema,
  settingsSchema,
  timeOffResponseSchema,
  timeOffSchema,
  updateBarberBodySchema,
  updateServiceBodySchema,
  updateSettingsBodySchema,
  workingHoursBodySchema,
  workingHoursResponseSchema,
} from '@barber/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  createBarber,
  createService,
  createTimeOff,
  deleteTimeOff,
  getWorkingHours,
  listBarbers,
  listServices,
  listTimeOff,
  replaceWorkingHours,
  updateBarber,
  updateService,
  updateSettings,
} from '../../domain/catalog/admin-catalog';
import { getSettings } from '../../domain/catalog/catalog';
import { type AdminOptions, errorResponses, withAdminToken } from './options';

// Los esquemas de respuesta descartan los campos que no forman parte del contrato (SEC-54)
export const catalogRoutes: FastifyPluginAsyncZod<AdminOptions> = async (app, { db }) => {
  app.get(
    '/barbers',
    {
      schema: {
        ...withAdminToken,
        response: { 200: adminBarbersResponseSchema, ...errorResponses },
      },
    },
    async () => ({ items: await listBarbers(db) }),
  );

  app.post(
    '/barbers',
    {
      schema: {
        ...withAdminToken,
        body: createBarberBodySchema,
        response: { 201: adminBarberSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createBarber(db, request.adminId, request.body)),
  );

  app.patch(
    '/barbers/:id',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        body: updateBarberBodySchema,
        response: { 200: adminBarberSchema, ...errorResponses },
      },
    },
    async (request) => updateBarber(db, request.adminId, request.params.id, request.body),
  );

  app.get(
    '/barbers/:id/working-hours',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        response: { 200: workingHoursResponseSchema, ...errorResponses },
      },
    },
    async (request) => ({ ranges: await getWorkingHours(db, request.params.id) }),
  );

  app.put(
    '/barbers/:id/working-hours',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        body: workingHoursBodySchema,
        response: { 200: workingHoursResponseSchema, ...errorResponses },
      },
    },
    async (request) => ({
      ranges: await replaceWorkingHours(db, request.adminId, request.params.id, request.body),
    }),
  );

  app.get(
    '/time-off',
    {
      schema: {
        ...withAdminToken,
        querystring: dateRangeQuerySchema,
        response: { 200: timeOffResponseSchema, ...errorResponses },
      },
    },
    async (request) => ({ items: await listTimeOff(db, request.query) }),
  );

  app.post(
    '/time-off',
    {
      schema: {
        ...withAdminToken,
        body: createTimeOffBodySchema,
        response: { 201: timeOffSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createTimeOff(db, request.adminId, request.body)),
  );

  app.delete(
    '/time-off/:id',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        response: { 204: z.undefined(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await deleteTimeOff(db, request.adminId, request.params.id);
      return reply.status(204).send();
    },
  );

  app.get(
    '/services',
    {
      schema: {
        ...withAdminToken,
        response: { 200: adminServicesResponseSchema, ...errorResponses },
      },
    },
    async () => ({ items: await listServices(db) }),
  );

  app.post(
    '/services',
    {
      schema: {
        ...withAdminToken,
        body: createServiceBodySchema,
        response: { 201: adminServiceSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createService(db, request.adminId, request.body)),
  );

  app.patch(
    '/services/:id',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        body: updateServiceBodySchema,
        response: { 200: adminServiceSchema, ...errorResponses },
      },
    },
    async (request) => updateService(db, request.adminId, request.params.id, request.body),
  );

  app.get(
    '/settings',
    { schema: { ...withAdminToken, response: { 200: settingsSchema, ...errorResponses } } },
    async () => getSettings(db),
  );

  app.patch(
    '/settings',
    {
      schema: {
        ...withAdminToken,
        body: updateSettingsBodySchema,
        response: { 200: settingsSchema, ...errorResponses },
      },
    },
    async (request) => updateSettings(db, request.adminId, request.body),
  );
};
