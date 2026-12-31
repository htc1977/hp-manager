import {
  isStaffOtpChallenge,
  type AuthUser,
  type StaffLoginResult,
  type StaffOtpMethod,
} from '@hp/shared';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { onSessionExpired } from '../api';

type Status = 'loading' | 'anonymous' | 'authenticated';

type AuthContextValue = {
  status: Status;
  user: AuthUser | null;
  /** Die Anmeldung ist während der Arbeit abgelaufen. */
  expired: boolean;
  /** Der Benutzer hat sich selbst abgemeldet. */
  signedOut: boolean;
  login: (username: string, password: string) => Promise<StaffOtpMethod | null>;
  confirmOtp: (code: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [expired, setExpired] = useState(false);
  const [signedOut, setSignedOut] = useState(false);

  // Vor den Ladeeffekten der Seiten, damit auch deren erste Antwort ankommt.
  useLayoutEffect(() => {
    if (status !== 'authenticated') return;
    return onSessionExpired(() => {
      setUser(null);
      setExpired(true);
      setStatus('anonymous');
    });
  }, [status]);

  function signedIn(next: AuthUser) {
    setUser(next);
    setExpired(false);
    setSignedOut(false);
    setStatus('authenticated');
  }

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
      throw new Error(await loginError(response));
    }
    const result = (await response.json()) as StaffLoginResult;
    if (isStaffOtpChallenge(result)) {
      return result.method;
    }
    signedIn(result);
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
      throw new Error(await loginError(response));
    }
    signedIn((await response.json()) as AuthUser);
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } finally {
      setUser(null);
      setExpired(false);
      setSignedOut(true);
      setStatus('anonymous');
    }
  };

  return (
    <AuthContext.Provider value={{ status, user, expired, signedOut, login, confirmOtp, logout }}>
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

async function loginError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === 'string' && body.message !== 'Unauthorized') return body.message;
  } catch {
    // Die Antwort hat keinen JSON-Körper.
  }
  return 'Anmeldung fehlgeschlagen.';
}
