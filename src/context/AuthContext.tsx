import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  type AuthUser,
} from '../services/authApi';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (params: { email: string; password: string; rememberMe?: boolean }) => Promise<AuthUser>;
  register: (params: { name: string; email: string; password: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const current = await fetchCurrentUser();
      setUser(current);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('ds:unauthorized', onUnauthorized);
    return () => window.removeEventListener('ds:unauthorized', onUnauthorized);
  }, []);

  const login = async (params: { email: string; password: string; rememberMe?: boolean }) => {
    const loggedIn = await loginAccount(params);
    setUser(loggedIn);
    return loggedIn;
  };

  const register = async (params: { name: string; email: string; password: string }) => {
    const created = await registerAccount(params);
    setUser(created);
    return created;
  };

  const logout = async () => {
    try {
      await logoutAccount();
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
