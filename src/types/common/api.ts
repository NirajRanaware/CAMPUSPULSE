import type { ErrorCode } from "@/lib/errors";

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface NormalizedPagination {
  page: number;
  limit: number;
  offset: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginatedResult<T> {
  items: readonly T[];
  pagination: PaginationMeta;
}

export interface CommonAppError {
  code: ErrorCode;
  message: string;
  statusCode: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: Readonly<Record<string, unknown>>;
}

export interface ApiErrorResponse {
  success: false;
  error: CommonAppError;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
