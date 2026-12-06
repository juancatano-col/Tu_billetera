import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  mapFirebaseAuthError,
  validateAuthForm,
  type AuthMode,
} from '../utils/authHelpers';

interface AuthScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  accountDeletedNotice?: boolean;
  onDismissNotice?: () => void;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthScreen({
  theme,
  onToggleTheme,
  accountDeletedNotice,
  onDismissNotice,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [authError, setAuthError] = useState<{
    message: string;
    needsEmailProviderEnable?: boolean;
    needsAuthorizedDomain?: boolean;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGooglePending, setIsGooglePending] = useState(false);

  const handleModeSwitch = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setAuthError(null);
    onDismissNotice?.();
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onDismissNotice?.();
    setAuthError(null);

    const validation = validateAuthForm({
      mode,
      email,
      password,
      confirmPassword,
    });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const normalizedEmail = email.trim();
      if (mode === 'signup') {
        await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      } else {
        await signInWithEmailAndPassword(auth, normalizedEmail, password);
      }
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : undefined;
      setAuthError(mapFirebaseAuthError(code));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    onDismissNotice?.();
    setAuthError(null);
    setFieldErrors({});
    setIsGooglePending(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : undefined;
      setAuthError(mapFirebaseAuthError(code));
    } finally {
      setIsGooglePending(false);
    }
  };

  const isBusy = isSubmitting || isGooglePending;
  const currentHost =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'juancatano-col.github.io';

  return (
    <div className="min-h-screen bg-[#F4F7FE] text-[#0F172A] transition-colors dark:bg-[#0B1120] dark:text-slate-100">
      <header className="border-b border-slate-200/70 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-8 sm:py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#2B62F6] text-white shadow-[0_6px_14px_rgba(43,98,246,0.28)]">
              <Wallet className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Tu billetera
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            data-testid="auth-theme-toggle"
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FE] text-slate-700 transition-colors hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-[#2B62F6] dark:border-slate-700 dark:bg-[#1E293B] dark:text-amber-300 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col justify-center px-4 py-10 sm:px-8 sm:py-16">
        {accountDeletedNotice && (
          <div
            role="status"
            data-testid="account-deleted-banner"
            className="mb-6 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-[#E7F8EE] px-4 py-3 text-sm font-semibold text-[#15803D] dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Tu cuenta y todos los datos asociados fueron eliminados correctamente.</span>
          </div>
        )}

        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Overview (below form on mobile, left column on desktop) */}
          <div className="order-2 space-y-6 lg:order-1 lg:col-span-6">
            <div>
              <p className="text-sm font-semibold text-[#2B62F6] dark:text-blue-400">
                Presupuesto mensual claro
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 text-balance dark:text-slate-100 sm:text-4xl">
                Controla cuánto te queda disponible en segundos
              </h1>
              <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Define tu presupuesto mensual al crear tu cuenta, registra cada pago al instante y mantén tus movimientos guardados de forma privada.
              </p>
            </div>

            <div className="space-y-3 border-t border-slate-200/80 pt-5 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#2B62F6] dark:text-blue-400"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Datos privados por cuenta
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Cada cuenta empieza desde cero y conserva únicamente sus propios gastos y presupuestos.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Wallet
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A] dark:text-emerald-400"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Presupuesto − Gastos = Saldo disponible
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Sin cuentas bancarias, sin ruido: solo claridad inmediata para no pasarte del mes.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Card (first on mobile, right column on desktop) */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <section
              aria-labelledby="auth-card-heading"
              data-testid="auth-card"
              className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_24px_rgba(15,23,42,0.045)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-none sm:p-8"
            >
              <div
                role="tablist"
                aria-label="Opciones de acceso"
                className="grid grid-cols-2 gap-1 rounded-xl bg-[#F4F7FE] p-1 dark:bg-[#1E293B]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => handleModeSwitch('login')}
                  data-testid="auth-tab-login"
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0F172A] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => handleModeSwitch('signup')}
                  data-testid="auth-tab-signup"
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                    mode === 'signup'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0F172A] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              <div className="mt-6">
                <h2
                  id="auth-card-heading"
                  className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100"
                >
                  {mode === 'login' ? 'Entra a tu billetera' : 'Crea tu cuenta nueva'}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {mode === 'login'
                    ? 'Accede rápido con Google o con tu correo y contraseña.'
                    : 'Empieza desde cero y define tu presupuesto mensual en el siguiente paso.'}
                </p>
              </div>

              {/* Quick Google Login */}
              <div className="mt-5">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isBusy}
                  data-testid="google-signin-button"
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2B62F6] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <GoogleIcon />
                  <span>
                    {isGooglePending ? 'Conectando con Google...' : 'Entrar rápido con Google'}
                  </span>
                </button>
              </div>

              <div className="my-5 flex items-center gap-3">
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                  o con tu correo
                </span>
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              {authError && (
                <div
                  role="alert"
                  data-testid="auth-error-alert"
                  className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p>{authError.message}</p>
                    {authError.needsEmailProviderEnable && (
                      <div className="space-y-2 border-t border-red-200/70 pt-2 text-xs text-red-900/90 dark:border-red-900/50 dark:text-red-200/90">
                        <p className="font-semibold">Cómo habilitarlo en Firebase Console:</p>
                        <ol className="list-inside list-decimal space-y-0.5">
                          <li>Abre Authentication → Sign-in method en tu proyecto.</li>
                          <li>Activa Correo electrónico/Contraseña y guarda los cambios.</li>
                        </ol>
                        <button
                          type="button"
                          onClick={handleGoogleSignIn}
                          disabled={isBusy}
                          data-testid="auth-error-google-fallback"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-red-800/70 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <GoogleIcon />
                          <span>Entrar con Google mientras tanto</span>
                        </button>
                      </div>
                    )}
                    {authError.needsAuthorizedDomain && (
                      <div className="space-y-1 border-t border-red-200/70 pt-2 text-xs text-red-900/90 dark:border-red-900/50 dark:text-red-200/90">
                        <p className="font-semibold">Cómo autorizar este dominio:</p>
                        <p>
                          En Firebase Console ve a Authentication → Settings → Authorized domains y agrega{' '}
                          <span className="font-mono font-semibold">{currentHost}</span>.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleEmailSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="auth-email-input"
                    className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Correo electrónico
                  </label>
                  <div className="relative mt-1.5">
                    <Mail
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email-input"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                      placeholder="tu@correo.com"
                      aria-invalid={fieldErrors.email ? 'true' : 'false'}
                      aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2B62F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                  </div>
                  {fieldErrors.email && (
                    <p
                      id="auth-email-error"
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-red-700 dark:text-red-400"
                    >
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-password-input"
                    className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Contraseña
                  </label>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password-input"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: undefined }));
                        }
                      }}
                      placeholder={mode === 'signup' ? 'Mínimo 6 caracteres' : 'Tu contraseña'}
                      aria-invalid={fieldErrors.password ? 'true' : 'false'}
                      aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2B62F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p
                      id="auth-password-error"
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-red-700 dark:text-red-400"
                    >
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password-input"
                      className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
                    >
                      Confirmar contraseña
                    </label>
                    <div className="relative mt-1.5">
                      <Lock
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-confirm-password-input"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (fieldErrors.confirmPassword) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              confirmPassword: undefined,
                            }));
                          }
                        }}
                        placeholder="Repite tu contraseña"
                        aria-invalid={fieldErrors.confirmPassword ? 'true' : 'false'}
                        aria-describedby={
                          fieldErrors.confirmPassword ? 'auth-confirm-password-error' : undefined
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2B62F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                    </div>
                    {fieldErrors.confirmPassword && (
                      <p
                        id="auth-confirm-password-error"
                        role="alert"
                        className="mt-1.5 text-xs font-medium text-red-700 dark:text-red-400"
                      >
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  data-testid="auth-submit-button"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2B62F6] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>
                    {isSubmitting
                      ? mode === 'signup'
                        ? 'Creando cuenta...'
                        : 'Entrando...'
                      : mode === 'signup'
                        ? 'Crear cuenta'
                        : 'Iniciar sesión'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
