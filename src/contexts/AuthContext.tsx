import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Award, LogIn, Mic, UserCheck, X } from 'lucide-react';
import type {
  AccountProgressSnapshot,
  AuthProvidersInfo,
  AuthUser,
  ScreenId,
} from '../types';

interface PromptState {
  kind: 'points' | 'voice';
  onReturnCallback?: () => void;
}

interface AuthContextValue {
  user: AuthUser | null;
  authToken: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  providers: AuthProvidersInfo;
  returnScreen: ScreenId;
  activeScreen: ScreenId;
  setActiveScreen: (screen: ScreenId) => void;
  navigateToAuth: (fromScreen?: ScreenId) => void;
  openPointsAuthPrompt: () => void;
  openVoiceAuthPrompt: (onCancelToQuestion?: () => void) => void;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  login: (email: string, password: string) => Promise<{
    user: AuthUser;
    snapshot: AccountProgressSnapshot;
  }>;
  register: (name: string, email: string, password: string) => Promise<{
    user: AuthUser;
    snapshot: AccountProgressSnapshot;
  }>;
  loginWithGoogle: (idToken: string) => Promise<{
    user: AuthUser;
    snapshot: AccountProgressSnapshot;
  }>;
  requestPasswordReset: (email: string) => Promise<{
    sent: boolean;
    devResetCode?: string;
    message: string;
  }>;
  confirmPasswordReset: (params: {
    email: string;
    resetCode: string;
    newPassword: string;
  }) => Promise<{ success: boolean; message: string }>;
  logout: (beforeLogoutSave?: () => Promise<void>) => Promise<void>;
  subscribeAuthSync: (listeners: {
    onHydrateSnapshot: (user: AuthUser, snapshot: AccountProgressSnapshot) => void;
    onResetToGuest: () => void;
    onNavigateToScreen: (screen: ScreenId) => void;
  }) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [providers, setProviders] = useState<AuthProvidersInfo>({
    emailPassword: true,
    googleConfigured: false,
  });

  const [activeScreen, setActiveScreen] = useState<ScreenId>('welcome');
  const [returnScreen, setReturnScreen] = useState<ScreenId>('home');
  const [promptState, setPromptState] = useState<PromptState | null>(null);
  const lastPointsPromptTsRef = useRef<number>(0);

  const listenersRef = useRef<{
    onHydrateSnapshot?: (user: AuthUser, snapshot: AccountProgressSnapshot) => void;
    onResetToGuest?: () => void;
    onNavigateToScreen?: (screen: ScreenId) => void;
  }>({});

  const setInMemoryToken = useCallback((token: string | null) => {
    authTokenRef.current = token;
    setAuthToken(token);
  }, []);

  const authFetch = useCallback(
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (authTokenRef.current) {
        headers.set('Authorization', `Bearer ${authTokenRef.current}`);
      }
      return fetch(input, {
        ...init,
        headers,
        credentials: 'include',
      });
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      try {
        const [provRes, meRes] = await Promise.all([
          fetch('/api/auth/providers', { credentials: 'include' }).catch(() => null),
          fetch('/api/auth/me', { credentials: 'include' }).catch(() => null),
        ]);
        if (cancelled) return;

        if (provRes && provRes.ok) {
          const provData = (await provRes.json()) as AuthProvidersInfo;
          setProviders(provData);
        }

        if (meRes && meRes.ok) {
          const meData = (await meRes.json()) as {
            authenticated: boolean;
            user: AuthUser | null;
            token?: string;
          };
          if (meData.authenticated && meData.user) {
            setInMemoryToken(meData.token ?? null);
            setUser(meData.user);
            const accRes = await authFetch('/api/account/data');
            if (!cancelled && accRes.ok) {
              const accData = (await accRes.json()) as {
                user: AuthUser;
                snapshot: AccountProgressSnapshot;
              };
              listenersRef.current.onHydrateSnapshot?.(
                accData.user,
                accData.snapshot
              );
            }
          }
        }
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [authFetch, setInMemoryToken]);

  const subscribeAuthSync = useCallback(
    (listeners: {
      onHydrateSnapshot: (user: AuthUser, snapshot: AccountProgressSnapshot) => void;
      onResetToGuest: () => void;
      onNavigateToScreen: (screen: ScreenId) => void;
    }) => {
      listenersRef.current = listeners;
      return () => {
        listenersRef.current = {};
      };
    },
    []
  );

  const navigateToAuth = useCallback(
    (fromScreen?: ScreenId) => {
      const origin = fromScreen ?? activeScreen;
      const safeReturn: ScreenId =
        origin === 'auth' || origin === 'welcome' ? 'home' : origin;
      setReturnScreen(safeReturn);
      setPromptState(null);
      listenersRef.current.onNavigateToScreen?.('auth');
    },
    [activeScreen]
  );

  const openPointsAuthPrompt = useCallback(() => {
    const now = Date.now();
    // Avoid repeatedly interrupting back-to-back actions within 3 seconds
    if (now - lastPointsPromptTsRef.current < 3000) return;
    lastPointsPromptTsRef.current = now;
    setPromptState({ kind: 'points' });
  }, []);

  const openVoiceAuthPrompt = useCallback((onCancelToQuestion?: () => void) => {
    setPromptState({ kind: 'voice', onReturnCallback: onCancelToQuestion });
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        token?: string;
        snapshot?: AccountProgressSnapshot;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token || !data.snapshot) {
        throw new Error(data.error || 'تعذر تسجيل الدخول.');
      }
      setInMemoryToken(data.token);
      setUser(data.user);
      setPromptState(null);
      listenersRef.current.onHydrateSnapshot?.(data.user, data.snapshot);
      return { user: data.user, snapshot: data.snapshot };
    },
    [setInMemoryToken]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ name, email, password }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        token?: string;
        snapshot?: AccountProgressSnapshot;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token || !data.snapshot) {
        throw new Error(data.error || 'تعذر إنشاء الحساب الجديد.');
      }
      setInMemoryToken(data.token);
      setUser(data.user);
      setPromptState(null);
      listenersRef.current.onHydrateSnapshot?.(data.user, data.snapshot);
      return { user: data.user, snapshot: data.snapshot };
    },
    [setInMemoryToken]
  );

  const loginWithGoogle = useCallback(
    async (idToken: string) => {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        token?: string;
        snapshot?: AccountProgressSnapshot;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token || !data.snapshot) {
        throw new Error(data.error || 'تعذر تسجيل الدخول بحساب Google.');
      }
      setInMemoryToken(data.token);
      setUser(data.user);
      setPromptState(null);
      listenersRef.current.onHydrateSnapshot?.(data.user, data.snapshot);
      return { user: data.user, snapshot: data.snapshot };
    },
    [setInMemoryToken]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json()) as {
      sent?: boolean;
      devResetCode?: string;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'تعذر طلب استعادة كلمة المرور.');
    }
    return {
      sent: Boolean(data.sent),
      devResetCode: data.devResetCode,
      message: data.message || 'تم إرسال طلب استعادة كلمة المرور.',
    };
  }, []);

  const confirmPasswordReset = useCallback(
    async (params: {
      email: string;
      resetCode: string;
      newPassword: string;
    }) => {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(params),
      });
      const data = (await res.json()) as {
        success?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'تعذر تحديث كلمة المرور.');
      }
      return {
        success: true,
        message: data.message || 'تم تحديث كلمة المرور بنجاح.',
      };
    },
    []
  );

  const logout = useCallback(
    async (beforeLogoutSave?: () => Promise<void>) => {
      try {
        if (beforeLogoutSave) {
          await beforeLogoutSave();
        }
        await authFetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // Proceed with local guest reset cleanly
      } finally {
        setInMemoryToken(null);
        setUser(null);
        setPromptState(null);
        listenersRef.current.onResetToGuest?.();
      }
    },
    [authFetch, setInMemoryToken]
  );

  const handleClosePrompt = () => {
    const cb = promptState?.onReturnCallback;
    setPromptState(null);
    cb?.();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authToken,
        isAuthenticated: Boolean(user),
        authLoading,
        providers,
        returnScreen,
        activeScreen,
        setActiveScreen,
        navigateToAuth,
        openPointsAuthPrompt,
        openVoiceAuthPrompt,
        authFetch,
        login,
        register,
        loginWithGoogle,
        requestPasswordReset,
        confirmPasswordReset,
        logout,
        subscribeAuthSync,
      }}
    >
      {children}

      {/* Non-intrusive Guest Modals (Points Prompt & Voice Recitation Gate) */}
      {promptState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-prompt-title"
          className="fixed inset-0 z-50 bg-[#0A1912]/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] shadow-2xl p-6 sm:p-7 space-y-5 text-right">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#133A2A] text-[#D6A954] flex items-center justify-center shrink-0">
                  {promptState.kind === 'voice' ? (
                    <Mic className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Award className="w-5 h-5" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h3
                    id="auth-prompt-title"
                    className="font-display text-xl font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                  >
                    {promptState.kind === 'voice'
                      ? 'التسميع الصوتي للمسجلين'
                      : 'حفظ النقاط والإنجازات'}
                  </h3>
                  <span className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954]">
                    الوضع الحالي: ضيف
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClosePrompt}
                aria-label="إغلاق"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-[#F4EDE0] dark:bg-[#193729] flex items-center justify-center text-[#46524B] dark:text-[#D8D0C0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm sm:text-base text-[#1A2A22] dark:text-[#E5DDCC] leading-relaxed">
              {promptState.kind === 'voice'
                ? 'التسميع الصوتي متاح بعد تسجيل الدخول. سجل حسابك حتى تتمكن من استخدام الميكروفون وحفظ نتائج تسميعك.'
                : 'سجل الدخول حتى تتمكن من جمع النقاط وحفظ إنجازاتك ومتابعة تقدمك.'}
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigateToAuth(activeScreen)}
                className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:hover:bg-[#B38538] text-[#F7F3EA] dark:text-[#133A2A] font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>تسجيل الدخول</span>
              </button>

              <button
                type="button"
                onClick={handleClosePrompt}
                className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-[#C69749]" aria-hidden="true" />
                <span>
                  {promptState.kind === 'voice'
                    ? 'إلغاء والعودة إلى السؤال'
                    : 'متابعة كضيف'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
};
