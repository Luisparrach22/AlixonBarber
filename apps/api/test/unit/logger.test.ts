import { Writable } from 'node:stream';
import Fastify from 'fastify';
import { expect, test } from 'vitest';
import { loggerOptions } from '../../src/lib/logger';

test('el logger oculta los datos sensibles (SEC-70)', () => {
  let output = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      output += String(chunk);
      done();
    },
  });
  const app = Fastify({ logger: { ...loggerOptions('info'), stream } });

  app.log.info({
    req: {
      headers: {
        authorization: 'secreto-1',
        'x-booking-token': 'secreto-2',
        'x-hub-signature-256': 'secreto-3',
      },
    },
    data: {
      password: 'secreto-4',
      refreshToken: 'secreto-5',
      token: 'secreto-6',
      waId: 'secreto-7',
      to_wa_id: 'secreto-8',
      visible: 'dato-normal',
    },
  });

  expect(output).toContain('dato-normal');
  expect(output).not.toContain('secreto');
});
