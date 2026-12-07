import {
  ERROR_CODES,
  ERROR_DEFAULT_STATUS_MAP,
  ERROR_SAFE_MESSAGES,
  type ErrorCode,
} from "./error-codes";

export interface AppErrorOptions {
  code?: ErrorCode;
  statusCode?: number;
  internalMessage?: string;
  details?: Readonly<Record<string, unknown>>;
  cause?: unknown;
}

export interface PublicErrorPayload {
  code: ErrorCode;
  message: string;
  statusCode: number;
}

export interface ErrorLogRecord {
  name: string;
  code: ErrorCode;
  statusCode: number;
  userMessage: string;
  internalMessage?: string;
  details?: Readonly<Record<string, unknown>>;
  hasCause: boolean;
}

/**
 * Standardized application error separating safe client-facing messages from
 * internal diagnostics. Never exposes stack traces or sensitive secrets.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly userMessage: string;
  readonly internalMessage?: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly isOperational = true;

  constructor(userMessage?: string, options: AppErrorOptions = {}) {
    const code = options.code ?? ERROR_CODES.INTERNAL_ERROR;
    const safeMessage =
      userMessage && userMessage.trim().length > 0
        ? userMessage.trim()
        : ERROR_SAFE_MESSAGES[code];

    super(safeMessage, options.cause !== undefined ? { cause: options.cause } : undefined);

    this.name = "AppError";
    this.code = code;
    this.statusCode = options.statusCode ?? ERROR_DEFAULT_STATUS_MAP[code];
    this.userMessage = safeMessage;
    this.internalMessage = options.internalMessage;
    this.details = options.details;
  }

  /**
   * Safe representation suitable for UI or API responses.
   * Deliberately omits stack traces, cause chains, and internal diagnostics.
   */
  toPublicPayload(): PublicErrorPayload {
    return {
      code: this.code,
      message: this.userMessage,
      statusCode: this.statusCode,
    };
  }

  /**
   * Structured diagnostic record for server-side logging without dumping raw stack strings.
   */
  toLogRecord(): ErrorLogRecord {
    return {
      name: this.name,
      code: this.code,
      statusCode: this.statusCode,
      userMessage: this.userMessage,
      internalMessage: this.internalMessage,
      details: this.details,
      hasCause: this.cause !== undefined,
    };
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function normalizeAppError(
  error: unknown,
  fallbackUserMessage: string = ERROR_SAFE_MESSAGES[ERROR_CODES.INTERNAL_ERROR],
): AppError {
  if (isAppError(error)) {
    return error;
  }

  const internalMessage =
    error instanceof Error ? `${error.name}: ${error.message}` : "Non-Error value thrown";

  return new AppError(fallbackUserMessage, {
    code: ERROR_CODES.INTERNAL_ERROR,
    internalMessage,
    cause: error,
  });
}

export function toPublicError(error: unknown): PublicErrorPayload {
  return normalizeAppError(error).toPublicPayload();
}
