import {
  adminAppointmentDetailSchema,
  availabilityQuerySchema,
  availabilityResponseSchema,
  changeStatusBodySchema,
  createAppointmentBodySchema,
  createBookingHeadersSchema,
  idParamsSchema,
  listAppointmentsQuerySchema,
  listAppointmentsResponseSchema,
} from '@barber/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { getAvailability } from '../../domain/availability/availability-service';
import {
  changeStatus,
  getAppointment,
  listAppointments,
} from '../../domain/booking/admin-appointments';
import { createAdminBooking } from '../../domain/booking/create-booking';
import { type AdminOptions, errorResponses, withAdminToken } from './options';

export const appointmentRoutes: FastifyPluginAsyncZod<AdminOptions> = async (app, deps) => {
  const { db } = deps;

  app.get(
    '/appointments',
    {
      schema: {
        ...withAdminToken,
        querystring: listAppointmentsQuerySchema,
        response: { 200: listAppointmentsResponseSchema, ...errorResponses },
      },
    },
    async (request) => listAppointments(db, request.query),
  );

  app.get(
    '/appointments/:id',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        response: { 200: adminAppointmentDetailSchema, ...errorResponses },
      },
    },
    async (request) => getAppointment(db, request.params.id),
  );

  app.post(
    '/appointments',
    {
      schema: {
        ...withAdminToken,
        headers: createBookingHeadersSchema,
        body: createAppointmentBodySchema,
        response: { 201: adminAppointmentDetailSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const { id } = await createAdminBooking(deps, {
        ...request.body,
        adminId: request.adminId,
        idempotencyKey: request.headers['idempotency-key'],
      });
      return reply.status(201).send(await getAppointment(db, id));
    },
  );

  app.patch(
    '/appointments/:id/status',
    {
      schema: {
        ...withAdminToken,
        params: idParamsSchema,
        body: changeStatusBodySchema,
        response: { 200: adminAppointmentDetailSchema, ...errorResponses },
      },
    },
    async (request) => changeStatus(deps, request.adminId, request.params.id, request.body),
  );

  app.get(
    '/availability',
    {
      schema: {
        ...withAdminToken,
        querystring: availabilityQuerySchema,
        response: { 200: availabilityResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      // Las mismas horas que después acepta POST /appointments
      const slots = await getAvailability(deps, { ...request.query, skipMinLead: true });
      return {
        date: request.query.date,
        slots: slots.map((slot) => ({
          start: slot.start.toJSDate().toISOString(),
          available: slot.available,
        })),
      };
    },
  );
};
