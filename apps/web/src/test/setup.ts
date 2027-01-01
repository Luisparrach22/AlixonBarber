import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { server } from './server';

// jsdom no sabe desplazar la página
window.scrollTo = vi.fn();
// Tampoco tiene navigator.locks: esta versión también ejecuta las tareas de una en una
let lastTask: Promise<unknown> = Promise.resolve();
Object.defineProperty(navigator, 'locks', {
  value: {
    request: (_name: string, task: () => Promise<unknown>) =>
      (lastTask = lastTask.then(task, task)),
  },
});

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  sessionStorage.clear();
});
afterAll(() => server.close());
