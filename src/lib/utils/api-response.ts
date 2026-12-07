import { toPublicError } from "@/lib/errors";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/common";

export function createSuccessResponse<T>(
  data: T,
  meta?: Readonly<Record<string, unknown>>,
): ApiSuccessResponse<T> {
  return meta !== undefined ? { success: true, data, meta } : { success: true, data };
}

export function createErrorResponse(error: unknown): ApiErrorResponse {
  return {
    success: false,
    error: toPublicError(error),
  };
}
