import { PAGINATION_DEFAULTS } from "@/config";
import type {
  NormalizedPagination,
  PaginationMeta,
  PaginationParams,
} from "@/types/common";

export function normalizePagination(params: PaginationParams = {}): NormalizedPagination {
  const rawPage = params.page ?? PAGINATION_DEFAULTS.defaultPage;
  const rawLimit = params.limit ?? PAGINATION_DEFAULTS.defaultLimit;

  const page = Number.isFinite(rawPage)
    ? Math.max(PAGINATION_DEFAULTS.defaultPage, Math.floor(rawPage))
    : PAGINATION_DEFAULTS.defaultPage;

  const limit = Number.isFinite(rawLimit)
    ? Math.min(PAGINATION_DEFAULTS.maxLimit, Math.max(1, Math.floor(rawLimit)))
    : PAGINATION_DEFAULTS.defaultLimit;

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

export function buildPaginationMeta(
  total: number,
  pagination: NormalizedPagination,
): PaginationMeta {
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / pagination.limit);

  return {
    page: pagination.page,
    limit: pagination.limit,
    total: safeTotal,
    totalPages,
    hasNextPage: pagination.page < totalPages,
    hasPreviousPage: pagination.page > 1 && totalPages > 0,
  };
}
