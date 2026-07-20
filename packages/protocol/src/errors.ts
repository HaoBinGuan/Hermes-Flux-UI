/**
 * Protocol errors · thrown by validators
 */
export class ProtocolError extends Error {
  public readonly code: string;
  public readonly details?: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
    this.details = details;
  }
}

export class EnvelopeMismatchError extends ProtocolError {
  constructor(actual: string, expected: string) {
    super('ENVELOPE_MISMATCH', `Expected protocol=${expected}, got ${actual}`);
  }
}

export class EventValidationError extends ProtocolError {
  constructor(kind: string, issues: unknown) {
    super('EVENT_VALIDATION', `Event "${kind}" failed schema validation`, issues);
  }
}

export class PatchValidationError extends ProtocolError {
  constructor(msg: string, details?: unknown) {
    super('PATCH_VALIDATION', msg, details);
  }
}
