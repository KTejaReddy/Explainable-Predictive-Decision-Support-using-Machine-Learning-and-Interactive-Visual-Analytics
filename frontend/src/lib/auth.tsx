import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, getToken, setUnauthorizedHandler } from "./api";

export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

interface AuthState {
  user: User | null;
  permissions: string[];
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (data: { username: string; email: string; password: string; full_name?: string }) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  can: (permission: string) => boolean;
}

const AuthContext = createContext<AuthState>(null as unknown as AuthState);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    try {
      const data = await api.get<{ user: User; permissions: string[] }>("/auth/me");
      setUser(data.user);
      setPermissions(data.permissions);
    } catch {
      localStorage.removeItem("di_token");
      setUser(null);
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      localStorage.removeItem("di_token");
      setUser(null);
      setPermissions([]);
    });
    refresh();
  }, []);

  const login = async (username: string, password: string) => {
    const data = await api.post<{ access_token: string; user: User }>("/auth/login", { username, password });
    localStorage.setItem("di_token", data.access_token);
    setUser(data.user);
    const me = await api.get<{ permissions: string[] }>("/auth/me");
    setPermissions(me.permissions);
  };

  const register = async (data: { username: string; email: string; password: string; full_name?: string }) => {
    const res = await api.post<{ access_token: string; user: User }>("/auth/register", data);
    localStorage.setItem("di_token", res.access_token);
    setUser(res.user);
  };

  const logout = () => {
    localStorage.removeItem("di_token");
    setUser(null);
    setPermissions([]);
  };

  const can = (permission: string) => permissions.includes(permission);

  const value = useMemo(
    () => ({ user, permissions, loading, login, register, logout, refresh, can }),
    [user, permissions, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
