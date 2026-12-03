export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
  studentId: number | null;
  facultyId: number | null;
  demoMode: boolean;
}

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ path?: string; message?: string }>;
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}
