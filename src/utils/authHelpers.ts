import { getDaysInMonth } from './budget';

export type AuthMode = 'login' | 'signup';

export interface MonthDescriptor {
  key: string; // YYYY-MM
  label: string;
  year: number;
  monthIndex: number; // 0-based
  currentDay: number;
}

const MONTH_TITLE_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const MAX_EXPENSE_TITLE_LENGTH = 160;
export const MAX_DISPLAY_NAME_LENGTH = 120;
export const MAX_EMAIL_LENGTH = 320;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function buildRecentMonthDatasets(referenceDate = new Date()): MonthDescriptor[] {
  const refYear = referenceDate.getFullYear();
  const refMonthIndex = referenceDate.getMonth();
  const refDay = referenceDate.getDate();

  const datasets: MonthDescriptor[] = [];
  for (let offset = 0; offset < 3; offset += 1) {
    const dt = new Date(refYear, refMonthIndex - offset, 1);
    const year = dt.getFullYear();
    const monthIndex = dt.getMonth();
    const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    const label = `${MONTH_TITLE_ES[monthIndex]} ${year}`;
    const totalDays = getDaysInMonth(year, monthIndex);
    const currentDay = offset === 0 ? Math.min(refDay, totalDays) : totalDays;
    datasets.push({
      key,
      label,
      year,
      monthIndex,
      currentDay,
    });
  }

  return datasets;
}

export function resolveTargetMonthKey(
  isoDate: string,
  datasets: MonthDescriptor[],
  fallbackMonthKey: string
): string {
  const monthKey = isoDate.slice(0, 7);
  return datasets.some((ds) => ds.key === monthKey) ? monthKey : fallbackMonthKey;
}

export function sanitizeExpenseTitle(rawTitle: string): string {
  return rawTitle.trim().slice(0, MAX_EXPENSE_TITLE_LENGTH);
}

export function normalizeDisplayName(
  displayName: string | null | undefined,
  email: string | null | undefined
): string {
  const raw = (displayName ?? '').trim();
  if (raw) {
    return raw.slice(0, MAX_DISPLAY_NAME_LENGTH);
  }
  const emailPrefix = (email ?? '').split('@')[0]?.trim() ?? '';
  if (emailPrefix) {
    return emailPrefix.slice(0, MAX_DISPLAY_NAME_LENGTH);
  }
  return 'Mi cuenta';
}

export function validateAuthForm(input: {
  mode: AuthMode;
  email: string;
  password: string;
  confirmPassword?: string;
}): {
  valid: boolean;
  errors: {
    email?: string;
    password?: string;
    confirmPassword?: string;
  };
} {
  const errors: {
    email?: string;
    password?: string;
    confirmPassword?: string;
  } = {};

  const trimmedEmail = input.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Ingresa tu correo electrónico.';
  } else if (trimmedEmail.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Ingresa un correo electrónico válido.';
  }

  if (!input.password) {
    errors.password = 'Ingresa tu contraseña.';
  } else if (input.mode === 'signup' && input.password.length < 6) {
    errors.password = 'La contraseña debe tener al menos 6 caracteres.';
  }

  if (input.mode === 'signup') {
    if (!input.confirmPassword) {
      errors.confirmPassword = 'Confirma tu contraseña.';
    } else if (input.password !== input.confirmPassword) {
      errors.confirmPassword = 'Las contraseñas no coinciden.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function mapFirebaseAuthError(errorCode: string | undefined): {
  message: string;
  needsEmailProviderEnable?: boolean;
  needsAuthorizedDomain?: boolean;
} {
  switch (errorCode) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.' };
    case 'auth/email-already-in-use':
      return { message: 'Ya existe una cuenta registrada con este correo. Inicia sesión en su lugar.' };
    case 'auth/weak-password':
      return { message: 'La contraseña debe tener al menos 6 caracteres.' };
    case 'auth/invalid-email':
      return { message: 'El formato del correo electrónico no es válido.' };
    case 'auth/too-many-requests':
      return { message: 'Demasiados intentos seguidos. Espera un momento antes de volver a intentar.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Cerraste la ventana de Google antes de completar el acceso.' };
    case 'auth/cancelled-popup-request':
      return { message: 'Ya hay una ventana de Google abierta. Complétala o intenta de nuevo.' };
    case 'auth/popup-blocked':
      return { message: 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes e intenta de nuevo.' };
    case 'auth/unauthorized-domain':
      return {
        message:
          'Este dominio aún no está autorizado en Firebase Console (Authentication → Settings → Authorized domains). Agrégalo para habilitar el acceso.',
        needsAuthorizedDomain: true,
      };
    case 'auth/network-request-failed':
      return { message: 'No pudimos conectar con el servicio de acceso. Revisa tu conexión.' };
    case 'auth/requires-recent-login':
      return { message: 'Por seguridad, vuelve a confirmar tu acceso antes de eliminar la cuenta.' };
    case 'auth/operation-not-allowed':
      return {
        message:
          'El método de correo y contraseña aún no está activado en Firebase Console (Authentication → Sign-in method → Email/Password). Mientras tanto puedes entrar con Google.',
        needsEmailProviderEnable: true,
      };
    default:
      return { message: 'No se pudo completar la operación. Intenta de nuevo.' };
  }
}

export const PUBLIC_ASSISTANT_SERVER_ORIGIN =
  'https://ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app';

export function resolveApiBaseUrl(options?: {
  envApiBaseUrl?: string;
  hostname?: string;
}): string {
  const rawEnv = options?.envApiBaseUrl?.trim() ?? '';
  if (rawEnv) {
    try {
      const parsed = new URL(rawEnv);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env URL and fall back safely
    }
  }

  const host = (options?.hostname ?? '').trim().toLowerCase();
  if (host === 'juancatano-col.github.io' || host.endsWith('.github.io')) {
    return PUBLIC_ASSISTANT_SERVER_ORIGIN;
  }

  return '';
}

export function buildApiUrl(
  routePath: string,
  options?: {
    envApiBaseUrl?: string;
    hostname?: string;
  }
): string {
  const normalizedPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const base = resolveApiBaseUrl(options);
  return `${base}${normalizedPath}`;
}

export type AppScreenView =
  | 'deleting'
  | 'loading'
  | 'auth'
  | 'onboarding'
  | 'dashboard';

export function resolveAppScreen(params: {
  authReady: boolean;
  isDeletingAccount: boolean;
  hasUser: boolean;
  profileLoaded: boolean;
  hasProfile: boolean;
  onboardingCompleted: boolean;
}): AppScreenView {
  if (params.isDeletingAccount && (!params.hasUser || !params.hasProfile)) {
    return 'deleting';
  }
  if (!params.authReady || (params.hasUser && !params.profileLoaded)) {
    return 'loading';
  }
  if (!params.hasUser) {
    return 'auth';
  }
  if (!params.hasProfile || (!params.isDeletingAccount && !params.onboardingCompleted)) {
    return 'onboarding';
  }
  return 'dashboard';
}

