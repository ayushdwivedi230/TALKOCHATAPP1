import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from "react";
import type { PublicUser } from "@shared/types";
import { apiRequest, queryClient, tryRefreshSession } from "./queryClient";

interface AuthContextType {
  user: PublicUser | null;
  login: (user: PublicUser) => void;
  updateUser: (user: PublicUser) => void;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      try {
        const res = await fetch("/api/auth/session", { credentials: "include" });
        if (res.ok) {
          const payload = (await res.json()) as {
            success: true;
            data: { user: PublicUser | null; canRefresh: boolean };
          };
          if (payload.data.user) {
            if (active) setUser(payload.data.user);
            return;
          }
          if (payload.data.canRefresh) {
            const refreshed = await tryRefreshSession();
            if (refreshed) {
              const retryRes = await fetch("/api/auth/me", { credentials: "include" });
              if (retryRes.ok) {
                const mePayload = (await retryRes.json()) as {
                  success: true;
                  data: { user: PublicUser };
                };
                if (active) setUser(mePayload.data.user);
                return;
              }
            }
          }
        }

        if (active) setUser(null);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback((newUser: PublicUser) => {
    setUser(newUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest("POST", "/api/auth/logout");
    } catch {
      // Clear client state regardless of network failure
    } finally {
      setUser(null);
      queryClient.clear();
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        updateUser: login,
        logout,
        isAuthenticated: !!user,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
