import {
  availabilityQuerySchema,
  availabilityResponseSchema,
  availableDaysQuerySchema,
  availableDaysResponseSchema,
  barbersResponseSchema,
  createBookingBodySchema,
  createBookingHeadersSchema,
  createBookingResponseSchema,
  errorResponseSchema,
  servicesResponseSchema,
  sessionResponseSchema,
} from '@barber/shared';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { getAvailability, getAvailableDays } from '../../domain/availability/availability-service';
import { createBooking } from '../../domain/booking/create-booking';
import { getBooking } from '../../domain/booking/public-booking';
import { resolveToken } from '../../domain/booking-token/booking-token-service';
import { getSettings, listActiveBarbers, listActiveServices } from '../../domain/catalog/catalog';
import { DomainError } from '../../domain/errors';
import { hashToken } from '../../lib/crypto';
import { getBookingToken } from '../../plugins/booking-token';
import type { AppDeps, AppEnv } from '../deps';

const withToken = { security: [{ bookingToken: [] }] };
const errorResponses = { '4xx': errorResponseSchema };

export const publicRoutes: FastifyPluginAsyncZod<{ env: AppEnv; deps: AppDeps }> = async (
  app,
  { env, deps },
) => {
  const { db, clock } = deps;
  const tokenDeps = { db, clock, tokenPepper: env.TOKEN_PEPPER };

  await app.register(cors, {
    origin: new URL(env.PUBLIC_WEB_URL).origin,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'X-Booking-Token', 'Idempotency-Key', 'X-Request-Id'],
  });
  // Límite general por IP (SEC-30)
  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
    errorResponseBuilder: () => new DomainError('RATE_LIMITED'),
  });
  const countBookingsByToken = app.createRateLimit({
    max: 5,
    timeWindow: '1 minute',
    keyGenerator: (request) => hashToken(getBookingToken(request), env.TOKEN_PEPPER),
  });

  // Para las rutas de disponibilidad: con el token ya usado no se puede volver a reservar
  async function requireActiveToken(request: FastifyRequest) {
    const token = await resolveToken(tokenDeps, getBookingToken(request));
    if (token.status === 'USED') throw new DomainError('TOKEN_EXPIRED');
  }

  app.get(
    '/session',
    { schema: { ...withToken, response: { 200: sessionResponseSchema, ...errorResponses } } },
    async (request) => {
      const token = await resolveToken(tokenDeps, getBookingToken(request));
      const settings = await getSettings(db);
      const business = {
        name: settings.name,
        address: settings.address,
        timezone: settings.timezone,
        whatsappNumber: settings.whatsappNumber,
        horizonDays: settings.horizonDays,
      };

      if (token.status === 'USED') {
        const booking = await getBooking(db, token.appointmentId);
        return { status: 'USED' as const, booking, business };
      }
      return {
        status: 'ACTIVE' as const,
        customer: { name: token.customer.name },
        expiresAt: token.expiresAt.toISOString(),
        business,
      };
    },
  );

  // El esquema de respuesta descarta los campos que no forman parte del contrato (SEC-54)
  app.get(
    '/barbers',
    { schema: { response: { 200: barbersResponseSchema, ...errorResponses } } },
    async (_request, reply) => {
      reply.header('Cache-Control', 'public, max-age=60');
      return { items: await listActiveBarbers(db) };
    },
  );

  app.get(
    '/services',
    { schema: { response: { 200: servicesResponseSchema, ...errorResponses } } },
    async () => ({ items: await listActiveServices(db) }),
  );

  app.get(
    '/availability/days',
    {
      preHandler: requireActiveToken,
      schema: {
        ...withToken,
        querystring: availableDaysQuerySchema,
        response: { 200: availableDaysResponseSchema, ...errorResponses },
      },
    },
    async (request) => ({ items: await getAvailableDays(deps, request.query) }),
  );

  app.get(
    '/availability',
    {
      preHandler: requireActiveToken,
      schema: {
        ...withToken,
        querystring: availabilityQuerySchema,
        response: { 200: availabilityResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const slots = await getAvailability(deps, request.query);
      reply.header('Cache-Control', 'no-store');
      return {
        date: request.query.date,
        slots: slots.map((slot) => ({
          start: slot.start.toJSDate().toISOString(),
          available: slot.available,
        })),
      };
    },
  );

  app.post(
    '/bookings',
    {
      // 10 por IP y, además, 5 por token
      config: { rateLimit: { max: 10 } },
      onRequest: async (request) => {
        const limit = await countBookingsByToken(request);
        if (!limit.isAllowed && limit.isExceeded) throw new DomainError('RATE_LIMITED');
      },
      schema: {
        ...withToken,
        headers: createBookingHeadersSchema,
        body: createBookingBodySchema,
        response: { 201: createBookingResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      // El token lo comprueba createBooking: repetir la misma Idempotency-Key debe devolver la cita
      // aunque el token ya esté usado
      const booking = await createBooking(tokenDeps, {
        ...request.body,
        token: getBookingToken(request),
        idempotencyKey: request.headers['idempotency-key'],
      });
      return reply.status(201).send({ booking });
    },
  );
};
