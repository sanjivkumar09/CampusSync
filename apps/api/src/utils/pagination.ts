import { Request } from 'express';

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
  search: string;
}

export function parsePagination(req: Request, defaultSize = 20, maxSize = 100): PaginationParams {
  const pageRaw = Number(req.query.page ?? 1);
  const sizeRaw = Number(req.query.pageSize ?? defaultSize);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const pageSize =
    Number.isFinite(sizeRaw) && sizeRaw >= 1 ? Math.min(Math.floor(sizeRaw), maxSize) : defaultSize;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
    search,
  };
}

export function paginatedResult<T>(items: T[], total: number, params: PaginationParams) {
  return {
    items,
    pagination: {
      page: params.page,
      pageSize: params.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
    },
  };
}
