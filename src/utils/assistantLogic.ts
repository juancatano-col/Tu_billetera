import type { CategoryId, Expense } from './budget.ts';

export type PurchaseViabilityStatus =
  | 'viable'
  | 'exceeds_budget'
  | 'worsens_negative';

export interface PurchaseViabilityResult {
  status: PurchaseViabilityStatus;
  purchaseAmount: number;
  budget: number;
  spent: number;
  currentAvailable: number;
  projectedAvailable: number;
  excessAmount: number;
  requiresExplicitConfirmation: boolean;
}

export interface DateResolutionResult {
  status: 'resolved' | 'inferred_year' | 'ambiguous_year' | 'invalid';
  isoDate?: string;
  displayDateEs?: string;
  monthDayLabel?: string;
}

export interface PendingExpenseDraft {
  amount: number;
  description: string;
  category: CategoryId;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  viability: PurchaseViabilityResult;
  needsYearConfirmation: boolean;
  needsOverBudgetConfirmation: boolean;
}

const MONTH_NAMES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const MONTH_INDEX_BY_NAME: Record<string, number> = {
  enero: 0,
  ene: 0,
  febrero: 1,
  feb: 1,
  marzo: 2,
  mar: 2,
  abril: 3,
  abr: 3,
  mayo: 4,
  may: 4,
  junio: 5,
  jun: 5,
  julio: 6,
  jul: 6,
  agosto: 7,
  ago: 7,
  septiembre: 8,
  setiembre: 8,
  sep: 8,
  octubre: 9,
  oct: 9,
  noviembre: 10,
  nov: 10,
  diciembre: 11,
  dic: 11,
};

export function resolveAccountDisplayName(
  profileName?: string | null,
  authName?: string | null
): string | null {
  const candidates = [profileName, authName];
  for (const raw of candidates) {
    if (typeof raw === 'string') {
      const cleaned = raw.trim();
      if (cleaned.length > 0) {
        return cleaned.slice(0, 120);
      }
    }
  }
  return null;
}

export function formatCopOrUsdCurrency(amount: number): string {
  const isNegative = amount < 0;
  const abs = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat('es-MX', {
    maximumFractionDigits: 0,
  }).format(abs);
  return `${isNegative ? '-' : ''}$${formatted}`;
}

export function formatSpanishLongDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = MONTH_NAMES_ES[monthIdx];
  if (!monthName) return isoDate;
  return `${day} de ${monthName} de ${year}`;
}

export function getCurrentIsoDateInTimeZone(
  timeZone?: string,
  now: Date = new Date()
): string {
  if (timeZone) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const formatted = formatter.format(now);
      if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
        return formatted;
      }
    } catch {
      // Fallback to local date below
    }
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays);
  const dt = new Date(utc);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidCalendarDate(year: number, monthZeroBased: number, day: number): boolean {
  if (year < 2000 || year > 2100) return false;
  if (monthZeroBased < 0 || monthZeroBased > 11) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, monthZeroBased, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === monthZeroBased &&
    dt.getUTCDate() === day
  );
}

export function resolveSpanishDateExpression(
  rawExpression: string,
  referenceIsoDate: string
): DateResolutionResult {
  const normalized = rawExpression
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!normalized) {
    return { status: 'invalid' };
  }

  if (/\b(hoy|el dia de hoy|esta noche|esta tarde|esta manana)\b/.test(normalized)) {
    return {
      status: 'resolved',
      isoDate: referenceIsoDate,
      displayDateEs: formatSpanishLongDate(referenceIsoDate),
    };
  }

  if (/\b(anteayer|antier|antes de ayer)\b/.test(normalized)) {
    const iso = shiftIsoDate(referenceIsoDate, -2);
    return {
      status: 'resolved',
      isoDate: iso,
      displayDateEs: formatSpanishLongDate(iso),
    };
  }

  if (/\bayer\b/.test(normalized)) {
    const iso = shiftIsoDate(referenceIsoDate, -1);
    return {
      status: 'resolved',
      isoDate: iso,
      displayDateEs: formatSpanishLongDate(iso),
    };
  }

  // ISO format YYYY-MM-DD
  const isoMatch = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(normalized);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, monthIdx, day)) {
      return { status: 'invalid' };
    }
    const iso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return {
      status: 'resolved',
      isoDate: iso,
      displayDateEs: formatSpanishLongDate(iso),
    };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyFullMatch = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(normalized);
  if (dmyFullMatch) {
    const day = Number(dmyFullMatch[1]);
    const monthIdx = Number(dmyFullMatch[2]) - 1;
    const year = Number(dmyFullMatch[3]);
    if (!isValidCalendarDate(year, monthIdx, day)) {
      return { status: 'invalid' };
    }
    const iso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return {
      status: 'resolved',
      isoDate: iso,
      displayDateEs: formatSpanishLongDate(iso),
    };
  }

  // Spanish "15 de noviembre de 2026"
  const spanishFullMatch = /\b(\d{1,2})\s+de\s+([a-z]+)\s+(?:de|del)\s+(\d{4})\b/.exec(
    normalized
  );
  if (spanishFullMatch) {
    const day = Number(spanishFullMatch[1]);
    const monthIdx = MONTH_INDEX_BY_NAME[spanishFullMatch[2]];
    const year = Number(spanishFullMatch[3]);
    if (monthIdx === undefined || !isValidCalendarDate(year, monthIdx, day)) {
      return { status: 'invalid' };
    }
    const iso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return {
      status: 'resolved',
      isoDate: iso,
      displayDateEs: formatSpanishLongDate(iso),
    };
  }

  // Spanish without year: "15 de noviembre" or "15 nov"
  const spanishNoYearMatch = /\b(\d{1,2})\s+(?:de\s+)?([a-z]+)\b/.exec(normalized);
  if (spanishNoYearMatch) {
    const day = Number(spanishNoYearMatch[1]);
    const monthNameRaw = spanishNoYearMatch[2];
    const monthIdx = MONTH_INDEX_BY_NAME[monthNameRaw];
    if (monthIdx !== undefined) {
      const refParts = referenceIsoDate.split('-').map(Number);
      const refYear = refParts[0];
      const refMonthIdx = refParts[1] - 1;
      const refDay = refParts[2];

      if (!isValidCalendarDate(refYear, monthIdx, day)) {
        return { status: 'invalid' };
      }

      const monthDayLabel = `${day} de ${MONTH_NAMES_ES[monthIdx]}`;
      const isFutureWithinCurrentYear =
        monthIdx > refMonthIdx || (monthIdx === refMonthIdx && day > refDay);

      if (isFutureWithinCurrentYear) {
        // Could mean last year or upcoming future date in current year -> ask explicitly!
        return {
          status: 'ambiguous_year',
          monthDayLabel,
        };
      }

      const iso = `${refYear}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return {
        status: 'inferred_year',
        isoDate: iso,
        displayDateEs: formatSpanishLongDate(iso),
        monthDayLabel,
      };
    }
  }

  return { status: 'invalid' };
}

export function parseCurrencyAmount(rawInput: string | number): number | null {
  if (typeof rawInput === 'number') {
    if (!Number.isFinite(rawInput) || rawInput <= 0 || rawInput > 100_000_000) {
      return null;
    }
    return Math.round(rawInput);
  }

  let text = rawInput
    .toLowerCase()
    .replace(/pesos|cop|usd|mxn|\$/gi, '')
    .trim();

  if (!text) return null;

  let multiplier = 1;
  if (/\bmil\b/.test(text) || /\dk\b/.test(text)) {
    multiplier = 1000;
    text = text.replace(/\bmil\b/g, '').replace(/k\b/g, '').trim();
  } else if (/\bmillon(?:es)?\b/.test(text)) {
    multiplier = 1_000_000;
    text = text.replace(/\bmillon(?:es)?\b/g, '').trim();
  }

  // Handle grouped thousands separators such as "25.000", "3.500.000", "50,000"
  const groupedDot = /^\d{1,3}(\.\d{3})+$/.test(text);
  const groupedComma = /^\d{1,3}(,\d{3})+$/.test(text);

  let normalizedNumberStr = text.replace(/\s+/g, '');
  if (groupedDot) {
    normalizedNumberStr = normalizedNumberStr.replace(/\./g, '');
  } else if (groupedComma) {
    normalizedNumberStr = normalizedNumberStr.replace(/,/g, '');
  } else {
    normalizedNumberStr = normalizedNumberStr.replace(/,/g, '.');
  }

  const parsed = Number(normalizedNumberStr) * multiplier;
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return null;
  }

  const rounded = Math.round(parsed);
  if (rounded <= 0 || rounded > 100_000_000) {
    return null;
  }

  return rounded;
}

export function inferExpenseCategory(description: string, explicitCategory?: string): CategoryId {
  const validCategories: CategoryId[] = [
    'alimentacion',
    'transporte',
    'hogar',
    'ocio',
    'salud',
    'compras',
  ];

  if (explicitCategory) {
    const cleanExplicit = explicitCategory
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if ((validCategories as string[]).includes(cleanExplicit)) {
      return cleanExplicit as CategoryId;
    }
  }

  const text = description
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    /\b(almuerzo|comida|cena|desayuno|cafe|restaurante|mercado|supermercado|pizza|hamburguesa|pan|fruta|verdura|domicilio|rappi|snack|bebida|lonche)\b/.test(
      text
    )
  ) {
    return 'alimentacion';
  }
  if (
    /\b(transporte|gasolina|combustible|taxi|uber|didi|bus|metro|transmilenio|pasaje|peaje|parqueadero|estacionamiento|bici|vuelo)\b/.test(
      text
    )
  ) {
    return 'transporte';
  }
  if (
    /\b(hogar|casa|arriendo|alquiler|renta|agua|luz|energia|gas|internet|wifi|aseo|limpieza|administracion|mueble)\b/.test(
      text
    )
  ) {
    return 'hogar';
  }
  if (
    /\b(ocio|cine|pelicula|netflix|spotify|concierto|bar|fiesta|juego|videojuego|libro|salida|entretenimiento|streaming)\b/.test(
      text
    )
  ) {
    return 'ocio';
  }
  if (
    /\b(salud|farmacia|drogueria|medicina|medicamento|medico|doctor|consulta|cita|odontologo|eps|gym|gimnasio)\b/.test(
      text
    )
  ) {
    return 'salud';
  }
  return 'compras';
}

export function analyzePurchaseViability(params: {
  budget: number;
  expenses: Expense[];
  purchaseAmount: number;
}): PurchaseViabilityResult {
  const safeBudget = Math.max(0, Math.round(params.budget));
  const spent = Math.round(
    params.expenses.reduce((sum, exp) => sum + Math.max(0, exp.amount), 0)
  );
  const currentAvailable = safeBudget - spent;
  const safePurchase = Math.max(0, Math.round(params.purchaseAmount));
  const projectedAvailable = currentAvailable - safePurchase;

  if (currentAvailable < 0) {
    return {
      status: 'worsens_negative',
      purchaseAmount: safePurchase,
      budget: safeBudget,
      spent,
      currentAvailable,
      projectedAvailable,
      excessAmount: Math.abs(projectedAvailable),
      requiresExplicitConfirmation: true,
    };
  }

  if (projectedAvailable < 0) {
    return {
      status: 'exceeds_budget',
      purchaseAmount: safePurchase,
      budget: safeBudget,
      spent,
      currentAvailable,
      projectedAvailable,
      excessAmount: Math.abs(projectedAvailable),
      requiresExplicitConfirmation: true,
    };
  }

  return {
    status: 'viable',
    purchaseAmount: safePurchase,
    budget: safeBudget,
    spent,
    currentAvailable,
    projectedAvailable,
    excessAmount: 0,
    requiresExplicitConfirmation: false,
  };
}

export function computeFinancialQuerySummary(params: {
  budget: number;
  expenses: Expense[];
  monthLabel: string;
  referenceIsoDate: string;
}): {
  budget: number;
  spent: number;
  available: number;
  spentPercent: number;
  remainingPercent: number;
  expenseCount: number;
  monthLabel: string;
  yesterdayDate: string;
  yesterdaySpent: number;
  yesterdayCount: number;
  byCategory: Record<CategoryId, { total: number; count: number }>;
  latestExpenses: Expense[];
} {
  const budget = Math.max(0, Math.round(params.budget));
  const spent = Math.round(
    params.expenses.reduce((sum, exp) => sum + Math.max(0, exp.amount), 0)
  );
  const available = budget - spent;
  const rawPct = budget > 0 ? (spent / budget) * 100 : spent > 0 ? 100 : 0;
  const spentPercent = Math.round(rawPct);
  const remainingPercent = Math.max(0, 100 - spentPercent);

  const yesterdayDate = shiftIsoDate(params.referenceIsoDate, -1);
  const yesterdayItems = params.expenses.filter((e) => e.date === yesterdayDate);
  const yesterdaySpent = yesterdayItems.reduce((sum, e) => sum + e.amount, 0);

  const byCategory: Record<CategoryId, { total: number; count: number }> = {
    alimentacion: { total: 0, count: 0 },
    transporte: { total: 0, count: 0 },
    hogar: { total: 0, count: 0 },
    ocio: { total: 0, count: 0 },
    salud: { total: 0, count: 0 },
    compras: { total: 0, count: 0 },
  };

  for (const exp of params.expenses) {
    const bucket = byCategory[exp.category];
    if (bucket) {
      bucket.total += exp.amount;
      bucket.count += 1;
    }
  }

  const latestExpenses = [...params.expenses]
    .sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    })
    .slice(0, 5);

  return {
    budget,
    spent,
    available,
    spentPercent,
    remainingPercent,
    expenseCount: params.expenses.length,
    monthLabel: params.monthLabel,
    yesterdayDate,
    yesterdaySpent,
    yesterdayCount: yesterdayItems.length,
    byCategory,
    latestExpenses,
  };
}

export function buildDuplicateSignature(params: {
  uid: string;
  amount: number;
  description: string;
  date: string;
}): string {
  const normalizedDesc = params.description
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return `${params.uid}::${Math.round(params.amount)}::${normalizedDesc}::${params.date}`;
}

export function isDuplicateExpenseSubmission(params: {
  recentMap: Map<string, number>;
  signature: string;
  nowMs?: number;
  windowMs?: number;
}): boolean {
  const now = params.nowMs ?? Date.now();
  const windowMs = params.windowMs ?? 60_000;
  const previous = params.recentMap.get(params.signature);
  if (previous === undefined) return false;
  return now - previous < windowMs;
}

export type AssistantMediaKind = 'image' | 'audio';

export interface ValidatedMediaAttachment {
  kind: AssistantMediaKind;
  mimeType: string;
  dataBase64: string;
  byteLength: number;
  fileName?: string;
}

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
] as const;

export const MAX_MEDIA_BYTES = 6 * 1024 * 1024; // 6 MB decoded

export function normalizeAttachmentMimeType(
  kind: AssistantMediaKind,
  rawMime: string
): string | null {
  if (typeof rawMime !== 'string') return null;
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (!base) return null;

  if (kind === 'image') {
    const mapped = base === 'image/jpg' ? 'image/jpeg' : base;
    return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mapped)
      ? mapped
      : null;
  }

  let mapped = base;
  if (base === 'audio/x-wav' || base === 'audio/wave') {
    mapped = 'audio/wav';
  } else if (base === 'audio/m4a' || base === 'audio/x-m4a') {
    mapped = 'audio/mp4';
  } else if (base === 'video/webm') {
    // Some browsers emit video/webm container metadata for audio-only MediaRecorder streams
    mapped = 'audio/webm';
  }

  return (ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(mapped)
    ? mapped
    : null;
}

export function estimateBase64ByteLength(cleanBase64: string): number {
  const len = cleanBase64.length;
  if (len === 0) return 0;
  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  return Math.floor((len * 3) / 4) - padding;
}

export function validateBase64MediaPayload(input: {
  kind: unknown;
  mimeType: unknown;
  dataBase64: unknown;
  fileName?: unknown;
}):
  | { valid: true; media: ValidatedMediaAttachment }
  | { valid: false; error: string } {
  if (input.kind !== 'image' && input.kind !== 'audio') {
    return {
      valid: false,
      error: 'Tipo de archivo no compatible. Solo se aceptan imágenes o notas de voz.',
    };
  }

  if (typeof input.mimeType !== 'string') {
    return {
      valid: false,
      error: 'Falta el formato del archivo adjunto.',
    };
  }

  const normalizedMime = normalizeAttachmentMimeType(input.kind, input.mimeType);
  if (!normalizedMime) {
    return {
      valid: false,
      error:
        input.kind === 'image'
          ? 'Formato de imagen no compatible. Usa JPG, PNG, WebP o HEIC.'
          : 'Formato de audio no compatible. Usa MP3, WAV, WebM, OGG, M4A o AAC.',
    };
  }

  if (typeof input.dataBase64 !== 'string' || !input.dataBase64.trim()) {
    return {
      valid: false,
      error: 'El archivo adjunto está vacío.',
    };
  }

  let cleanBase64 = input.dataBase64.trim();
  const dataUrlPrefixMatch = /^data:[^;]+;base64,(.+)$/i.exec(cleanBase64);
  if (dataUrlPrefixMatch) {
    cleanBase64 = dataUrlPrefixMatch[1].trim();
  }
  cleanBase64 = cleanBase64.replace(/\s+/g, '');

  if (
    cleanBase64.length === 0 ||
    cleanBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)
  ) {
    return {
      valid: false,
      error: 'El contenido del archivo adjunto no es válido.',
    };
  }

  const byteLength = estimateBase64ByteLength(cleanBase64);
  if (byteLength <= 0) {
    return { valid: false, error: 'El archivo adjunto está vacío.' };
  }
  if (byteLength > MAX_MEDIA_BYTES) {
    return {
      valid: false,
      error: 'El archivo supera el tamaño máximo permitido (6 MB).',
    };
  }

  const fileName =
    typeof input.fileName === 'string' && input.fileName.trim()
      ? input.fileName.trim().slice(0, 120)
      : undefined;

  return {
    valid: true,
    media: {
      kind: input.kind,
      mimeType: normalizedMime,
      dataBase64: cleanBase64,
      byteLength,
      fileName,
    },
  };
}

export function formatConfirmedExpenseReply(params: {
  accountName: string | null;
  amount: number;
  title: string;
  date: string;
  newAvailable: number;
}): string {
  const header = params.accountName
    ? `Listo, ${params.accountName}. Gasto registrado:`
    : 'Listo. Gasto registrado en tu cuenta:';
  return `${header} ${formatCopOrUsdCurrency(params.amount)} por concepto de ${params.title} (${formatSpanishLongDate(params.date)}). Tu nuevo saldo disponible en ese periodo es ${formatCopOrUsdCurrency(params.newAvailable)}.`;
}

