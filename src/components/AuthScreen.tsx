import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { ScreenId } from '../types';

type AuthViewMode = 'login' | 'register' | 'forgot';

interface AuthScreenProps {
  onDoneNavigate: (screen: ScreenId) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onDoneNavigate }) => {
  const {
    providers,
    returnScreen,
    login,
    register,
    requestPasswordReset,
    confirmPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<AuthViewMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Forgot/Reset password state
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [devResetHint, setDevResetHint] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const targetDestination: ScreenId =
    returnScreen === 'auth' || returnScreen === 'welcome' ? 'home' : returnScreen;

  const switchMode = (next: AuthViewMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setDevResetHint(null);
    if (next === 'forgot') {
      setResetStep('request');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      onDoneNavigate(targetDestination);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تسجيل الدخول.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg('يرجى إدخال اسمك (حرفان على الأقل).');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('يجب أن تتكون كلمة المرور من ٦ أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('كلمتا المرور غير متطابقتين.');
      return;
    }
    setSubmitting(true);
    try {
      await register(name.trim(), email.trim(), password);
      onDoneNavigate(targetDestination);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر إنشاء الحساب.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = () => {
    setErrorMsg(null);
    if (!providers.googleConfigured) {
      setInfoMsg(
        'تسجيل الدخول عبر Google يتطلب تفعيل معرف Google OAuth أو إعدادات Firebase للمشروع على الخادم. يمكنك تسجيل الدخول الآن بالبريد الإلكتروني وكلمة المرور أو إنشاء حساب جديد في ثوانٍ.'
      );
      return;
    }
    setInfoMsg(
      'استخدم زر Google الرسمي أو سجّل الدخول بالبريد الإلكتروني وكلمة المرور.'
    );
  };

  const handleRequestResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setDevResetHint(null);
    if (!email.trim()) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني المسجل.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(email.trim());
      setInfoMsg(res.message);
      if (res.devResetCode) {
        setDevResetHint(res.devResetCode);
      }
      setResetStep('confirm');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر إرسال طلب الاستعادة.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!resetCode.trim()) {
      setErrorMsg('يرجى إدخال رمز التحقق.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('يجب أن تتكون كلمة المرور الجديدة من ٦ أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('كلمتا المرور الجديدتان غير متطابقتين.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await confirmPasswordReset({
        email: email.trim(),
        resetCode: resetCode.trim(),
        newPassword,
      });
      setMode('login');
      setPassword('');
      setInfoMsg(res.message);
      setDevResetHint(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto py-4 sm:py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onDoneNavigate(targetDestination)}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
          <span>متابعة كضيف</span>
        </button>

        <div className="text-xs font-semibold text-[#6B6254] dark:text-[#BFB6A4] inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#1B6B46] dark:text-[#6EE7B7]" />
          <span>حسابك يحفظ تقدمك ونقاطك بشكل مستقل</span>
        </div>
      </div>

      <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 sm:p-8 space-y-6 shadow-sm">
        {/* Header & Tabs */}
        <div className="space-y-4">
          <div>
            <h2 className="font-display text-3xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
              {mode === 'login'
                ? 'تسجيل الدخول'
                : mode === 'register'
                  ? 'إنشاء حساب جديد'
                  : 'استعادة كلمة المرور'}
            </h2>
            <p className="text-sm text-[#6B6254] dark:text-[#BFB6A4] mt-1">
              {mode === 'login'
                ? 'ادخل إلى حسابك لحفظ نقاطك اليومية والهجرية، إنجازاتك، وتفعيل التسميع الصوتي.'
                : mode === 'register'
                  ? 'أنشئ حساباً جديداً تبدأ به رصيدك وسجلك الخاص في القرآن والتجويد والحديث.'
                  : 'أدخل بريدك الإلكتروني لإعادة تعيين كلمة المرور والعودة إلى حسابك.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EAE2D2] dark:bg-[#193729]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                  : 'text-[#46524B] dark:text-[#D8D0C0]'
              }`}
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                  : 'text-[#46524B] dark:text-[#D8D0C0]'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>إنشاء حساب</span>
            </button>
          </div>
        </div>

        {/* Feedback Banners */}
        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-[#B84A39]/12 border border-[#B84A39] text-sm font-semibold text-[#9E2A1C] dark:text-[#FCA5A5] flex items-start gap-2.5"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-4 rounded-2xl bg-[#1B6B46]/12 border border-[#1B6B46]/40 text-sm text-[#133A2A] dark:text-[#6EE7B7] space-y-2">
            <div className="flex items-start gap-2.5 font-semibold">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
            {devResetHint && (
              <div className="p-2.5 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#C69749] text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                رمز التحقق المؤقت للمعاينة المحلية: {devResetHint}
              </div>
            )}
          </div>
        )}

        {/* VIEW 1: LOGIN */}
        {mode === 'login' && (
          <div className="space-y-5">
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                >
                  البريد الإلكتروني
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                  >
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] hover:underline cursor-pointer"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:hover:bg-[#B38538] text-[#F7F3EA] dark:text-[#133A2A] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <LogIn className="w-5 h-5" />
                )}
                <span>تسجيل الدخول</span>
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#ECE4D4] dark:border-[#214232]" />
              <span className="shrink mx-3 text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                أو
              </span>
              <div className="flex-grow border-t border-[#ECE4D4] dark:border-[#214232]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleClick}
              className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-[#F7F3EA] hover:bg-[#EFE8D8] dark:bg-[#0F241A] dark:hover:bg-[#193628] border border-[#DFD6C5] dark:border-[#244736] text-[#133A2A] dark:text-[#F7F3EA] font-bold text-sm inline-flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span className="w-5 h-5 rounded-full bg-white border border-[#DFD6C5] text-[#133A2A] text-xs font-extrabold flex items-center justify-center">
                G
              </span>
              <span>تسجيل الدخول بحساب Google</span>
            </button>

            <div className="text-center text-sm text-[#6B6254] dark:text-[#BFB6A4]">
              ليس لديك حساب بعد؟{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="font-bold text-[#133A2A] dark:text-[#D6A954] hover:underline cursor-pointer"
              >
                إنشاء حساب جديد
              </button>
            </div>
          </div>
        )}

        {/* VIEW 2: REGISTER */}
        {mode === 'register' && (
          <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="reg-name"
                className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
              >
                الاسم
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: عبد الله"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-email"
                className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
              >
                البريد الإلكتروني
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-password"
                className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
              >
                كلمة المرور (٦ أحرف على الأقل)
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-confirm"
                className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
              >
                تأكيد كلمة المرور
              </label>
              <input
                id="reg-confirm"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:hover:bg-[#B38538] text-[#F7F3EA] dark:text-[#133A2A] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <UserPlus className="w-5 h-5" />
              )}
              <span>إنشاء الحساب وبدء الرحلة</span>
            </button>

            <div className="text-center text-sm text-[#6B6254] dark:text-[#BFB6A4]">
              لديك حساب بالفعل؟{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-bold text-[#133A2A] dark:text-[#D6A954] hover:underline cursor-pointer"
              >
                تسجيل الدخول
              </button>
            </div>
          </form>
        )}

        {/* VIEW 3: FORGOT & RESET PASSWORD */}
        {mode === 'forgot' && (
          <div className="space-y-4">
            {resetStep === 'request' ? (
              <form
                onSubmit={(e) => void handleRequestResetSubmit(e)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgot-email"
                    className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                  >
                    البريد الإلكتروني المسجل
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Mail className="w-5 h-5" />
                  )}
                  <span>إرسال رمز استعادة كلمة المرور</span>
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleConfirmResetSubmit(e)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-code"
                    className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                  >
                    رمز التحقق
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    dir="ltr"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] tabular-nums focus:outline-2 focus:outline-[#C69749]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-new-pw"
                    className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                  >
                    كلمة المرور الجديدة
                  </label>
                  <input
                    id="reset-new-pw"
                    type="password"
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-pw"
                    className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
                  >
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <input
                    id="reset-confirm-pw"
                    type="password"
                    dir="ltr"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-left text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <KeyRound className="w-5 h-5" />
                  )}
                  <span>تعيين كلمة المرور الجديدة</span>
                </button>
              </form>
            )}

            <div className="text-center text-sm">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-bold text-[#133A2A] dark:text-[#D6A954] hover:underline cursor-pointer"
              >
                العودة إلى تسجيل الدخول
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
