import React, { createContext, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES } from '@campussync/shared';
import { apiFetch, setCsrfToken } from '../services/api';
import { AuthUser } from '../types/api';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: string[]) => boolean;
  hasPermission: (...perms: string[]) => boolean;
  getDefaultRoute: (u?: AuthUser | null) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface MeResponse {
  user: AuthUser;
  csrfToken: string;
}

export function resolveHomeRoute(user: AuthUser | null | undefined): string {
  if (!user) return '/login';
  if (user.roles.includes(ROLES.ADMIN) || user.roles.includes(ROLES.EXAM_CELL)) {
    return '/admin/overview';
  }
  if (user.roles.includes(ROLES.FACULTY)) {
    return '/faculty/overview';
  }
  return '/student/overview';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery<MeResponse | null>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const res = await apiFetch<MeResponse>('/auth/me');
        setCsrfToken(res.csrfToken);
        return res;
      } catch {
        setCsrfToken(null);
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (data?.csrfToken) {
      setCsrfToken(data.csrfToken);
    }
  }, [data?.csrfToken]);

  const user = data?.user ?? null;

  const login = async (email: string, password: string): Promise<AuthUser> => {
    const res = await apiFetch<MeResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setCsrfToken(res.csrfToken);
    queryClient.setQueryData(['auth', 'me'], res);
    return res.user;
  };

  const logout = async (): Promise<void> => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      setCsrfToken(null);
      queryClient.clear();
    }
  };

  const refreshUser = async (): Promise<void> => {
    await refetch();
  };

  const hasRole = (...roles: string[]) => !!user && roles.some((r) => user.roles.includes(r));
  const hasPermission = (...perms: string[]) =>
    !!user && perms.some((p) => user.permissions.includes(p));

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        refreshUser,
        hasRole,
        hasPermission,
        getDefaultRoute: (u) => resolveHomeRoute(u ?? user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
