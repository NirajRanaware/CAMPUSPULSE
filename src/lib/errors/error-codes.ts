export const ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  CONFIGURATION_ERROR: "CONFIGURATION_ERROR",
  EXTERNAL_SERVICE_ERROR: "EXTERNAL_SERVICE_ERROR",
  CLIENT_CONTEXT_ERROR: "CLIENT_CONTEXT_ERROR",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const ERROR_DEFAULT_STATUS_MAP: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  CONFIGURATION_ERROR: 500,
  EXTERNAL_SERVICE_ERROR: 502,
  CLIENT_CONTEXT_ERROR: 500,
  INTERNAL_ERROR: 500,
};

export const ERROR_SAFE_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  VALIDATION_ERROR: "The provided request data is invalid.",
  UNAUTHORIZED: "Authentication is required to perform this action.",
  FORBIDDEN: "You do not have permission to perform this action.",
  NOT_FOUND: "The requested resource could not be found.",
  CONFLICT: "The request conflicts with the current state of the resource.",
  CONFIGURATION_ERROR: "A required service configuration is missing or invalid.",
  EXTERNAL_SERVICE_ERROR: "An external service request could not be completed.",
  CLIENT_CONTEXT_ERROR: "This operation is not available in the browser context.",
  INTERNAL_ERROR: "An unexpected internal error occurred. Please try again later.",
};
