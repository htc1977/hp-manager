import {
  isStaffOtpChallenge,
  type AuthUser,
  type StaffLoginResult,
  type StaffOtpMethod,
} from '@hp/shared';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type Status = 'loading' | 'anonymous' | 'authenticated';

type AuthContextValue = {
  status: Status;
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<StaffOtpMethod | null>;
  confirmOtp: (code: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          setUser(null);
          setStatus('anonymous');
          return;
        }
        setUser((await response.json()) as AuthUser);
        setStatus('authenticated');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setUser(null);
        setStatus('anonymous');
      });
    return () => controller.abort();
  }, []);

  const login = async (username: string, password: string) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!response.ok) {
      throw new Error('Anmeldung fehlgeschlagen.');
    }
    const result = (await response.json()) as StaffLoginResult;
    if (isStaffOtpChallenge(result)) {
      return result.method;
    }
    setUser(result);
    setStatus('authenticated');
    return null;
  };

  const confirmOtp = async (code: string) => {
    const response = await fetch('/api/auth/login/otp', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (!response.ok) {
      throw new Error('Anmeldung fehlgeschlagen.');
    }
    setUser((await response.json()) as AuthUser);
    setStatus('authenticated');
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } finally {
      setUser(null);
      setStatus('anonymous');
    }
  };

  return (
    <AuthContext.Provider value={{ status, user, login, confirmOtp, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('Die Anmeldung steht nur innerhalb von AuthProvider zur Verfügung.');
  }
  return value;
}
