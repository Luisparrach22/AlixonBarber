import { exportQuerySchema, summaryQuerySchema, summaryResponseSchema } from '@barber/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getExportData, getSummary } from '../../domain/reports/reports';
import { createAppointmentsWorkbook } from '../../infra/excel/appointments-workbook';
import { type AdminOptions, errorResponses, withAdminToken } from './options';

export const reportRoutes: FastifyPluginAsyncZod<AdminOptions> = async (app, deps) => {
  app.get(
    '/reports/summary',
    {
      schema: {
        ...withAdminToken,
        querystring: summaryQuerySchema,
        response: { 200: summaryResponseSchema, ...errorResponses },
      },
    },
    async (request) => getSummary(deps, request.query),
  );

  app.get(
    '/exports/appointments.xlsx',
    {
      schema: {
        ...withAdminToken,
        querystring: exportQuerySchema,
        response: { 200: z.unknown().describe('Archivo .xlsx'), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { from, to } = request.query;
      const workbook = await createAppointmentsWorkbook(await getExportData(deps, request.query));
      return reply
        .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('Content-Disposition', `attachment; filename="citas_${from}_${to}.xlsx"`)
        .send(workbook);
    },
  );
};
