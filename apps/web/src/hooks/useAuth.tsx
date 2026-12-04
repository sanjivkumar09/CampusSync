import React, { createContext, useCallback, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES } from '@campussync/shared';
import { apiFetch, setCsrfToken, setUnauthorizedHandler } from '../services/api';
import { AuthUser } from '../types/api';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  hasRole: (...roles: string[]) => boolean;
  hasPermission: (...perms: string[]) => boolean;
  getDefaultRoute: (u?: AuthUser | null) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const AUTH_SYNC_KEY = 'campussync_auth_sync';

interface MeResponse {
  user: AuthUser;
  csrfToken: string;
}

export function resolveHomeRoute(user: AuthUser | null | undefined): string {
  if (!user) return '/login';
  if (user.mustChangePassword) return '/account/security';
  if (user.roles.includes(ROLES.ADMIN) || user.roles.includes(ROLES.EXAM_CELL)) {
    return '/admin/overview';
  }
  if (user.roles.includes(ROLES.FACULTY)) {
    return '/faculty/overview';
  }
  return '/student/overview';
}

function broadcastAuthChange() {
  try {
    window.localStorage.setItem(AUTH_SYNC_KEY, String(Date.now()));
  } catch {
    // ignore storage errors in restricted browser contexts
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery<MeResponse | null>({
    queryKey: ['auth', 'me'],
    queryFn: async ({ signal }) => {
      try {
        const res = await apiFetch<MeResponse>('/auth/me', { signal });
        setCsrfToken(res.csrfToken);
        return res;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        setCsrfToken(null);
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const handleSessionInvalidation = useCallback(() => {
    setCsrfToken(null);
    queryClient.clear();
    queryClient.setQueryData(['auth', 'me'], null);
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionInvalidation);
    return () => setUnauthorizedHandler(null);
  }, [handleSessionInvalidation]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === AUTH_SYNC_KEY) {
        queryClient.clear();
        void refetch();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [queryClient, refetch]);

  useEffect(() => {
    if (data?.csrfToken) {
      setCsrfToken(data.csrfToken);
    }
  }, [data?.csrfToken]);

  const user = data?.user ?? null;

  const login = async (identifier: string, password: string): Promise<AuthUser> => {
    await queryClient.cancelQueries({ queryKey: ['auth', 'me'] });
    // Clear any cached queries from a prior account before signing in
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    const res = await apiFetch<MeResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    await queryClient.cancelQueries({ queryKey: ['auth', 'me'] });
    setCsrfToken(res.csrfToken);
    queryClient.setQueryData(['auth', 'me'], res);
    broadcastAuthChange();
    return res.user;
  };

  const logout = async (): Promise<void> => {
    await queryClient.cancelQueries({ queryKey: ['auth', 'me'] });
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      setCsrfToken(null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      queryClient.setQueryData(['auth', 'me'], null);
      broadcastAuthChange();
    }
  };

  const refreshUser = async (): Promise<AuthUser | null> => {
    const result = await refetch();
    return result.data?.user ?? null;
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
