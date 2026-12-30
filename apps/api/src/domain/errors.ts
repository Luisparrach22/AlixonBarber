import type { ErrorCode } from '@barber/shared';

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  // Sustituye al mensaje habitual de ese código
  readonly userMessage?: string;

  constructor(code: ErrorCode, details?: Record<string, unknown>, userMessage?: string) {
    super(code);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
    this.userMessage = userMessage;
  }
}
