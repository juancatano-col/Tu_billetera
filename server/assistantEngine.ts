import crypto from 'node:crypto';
import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import {
  analyzePurchaseViability,
  buildDuplicateSignature,
  computeFinancialQuerySummary,
  formatConfirmedExpenseReply,
  formatCopOrUsdCurrency,
  formatSpanishLongDate,
  getCurrentIsoDateInTimeZone,
  inferExpenseCategory,
  isDuplicateExpenseSubmission,
  parseCurrencyAmount,
  resolveAccountDisplayName,
  resolveSpanishDateExpression,
  type PendingExpenseDraft,
  type ValidatedMediaAttachment,
} from '../src/utils/assistantLogic.ts';
import type { CategoryId, Expense } from '../src/utils/budget.ts';
import {
  commitExpenseToFirestore,
  fetchAuthenticatedUserWallet,
  type ServerUserWalletData,
} from './firestoreRest.ts';
import { validateServerGeminiKey } from './geminiKey.ts';
import { checkAndIncrementAiUsage, MONETIZATION_BLOCK_MESSAGE } from './monetization.ts';

export interface EphemeralChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface PendingProposalResponse {
  proposalId: string;
  amount: number;
  description: string;
  category: CategoryId;
  date: string;
  displayDateEs: string;
  monthKey: string;
  viability: PendingExpenseDraft['viability'];
  needsYearConfirmation: boolean;
  needsOverBudgetConfirmation: boolean;
}

interface StoredPendingProposal extends PendingProposalResponse {
  uid: string;
  createdAtMs: number;
  overBudgetWarningShown: boolean;
}

const PROPOSAL_TTL_MS = 10 * 60 * 1000;
const pendingProposals = new Map<string, StoredPendingProposal>();
const recentConfirmedExpenses = new Map<string, number>();

function pruneExpiredState(nowMs = Date.now()): void {
  for (const [id, item] of pendingProposals.entries()) {
    if (nowMs - item.createdAtMs > PROPOSAL_TTL_MS) {
      pendingProposals.delete(id);
    }
  }
  for (const [sig, ts] of recentConfirmedExpenses.entries()) {
    if (nowMs - ts > 120_000) {
      recentConfirmedExpenses.delete(sig);
    }
  }
}

function getGeminiClient(): GoogleGenAI {
  const validation = validateServerGeminiKey(process.env.PLATZI_GEMINI_API_KEY);
  if (!validation.valid) {
    const reasonDetail =
      validation.reason === 'missing'
        ? 'falta o está vacía'
        : 'parece un valor de ejemplo o placeholder';
    console.error(
      `[Tu billetera] Error de configuración: PLATZI_GEMINI_API_KEY ${reasonDetail}. No se realizó ninguna llamada a Gemini.`
    );
    throw new GeminiConfigError(
      'El servicio de asistente no está disponible en este momento por configuración del servidor.'
    );
  }
  return new GoogleGenAI({
    apiKey: validation.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

const MONTH_LABELS_ES: Record<string, string> = {
  '01': 'Enero',
  '02': 'Febrero',
  '03': 'Marzo',
  '04': 'Abril',
  '05': 'Mayo',
  '06': 'Junio',
  '07': 'Julio',
  '08': 'Agosto',
  '09': 'Septiembre',
  '10': 'Octubre',
  '11': 'Noviembre',
  '12': 'Diciembre',
};

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const name = MONTH_LABELS_ES[month] ?? month;
  return `${name} ${year}`;
}

function resolveBudgetForMonth(wallet: ServerUserWalletData, monthKey: string): number {
  return wallet.budgetsByMonth[monthKey] ?? wallet.defaultMonthlyBudget ?? 0;
}

const consultarResumenPresupuestoDecl: FunctionDeclaration = {
  name: 'consultarResumenPresupuesto',
  description:
    'Consulta el presupuesto real, total gastado, saldo disponible (presupuesto - gastos) y porcentaje usado de la cuenta autenticada para un mes YYYY-MM.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      monthKey: {
        type: Type.STRING,
        description: 'Mes en formato YYYY-MM. Si no se indica, usa el mes seleccionado en el dashboard.',
      },
    },
  },
};

const consultarGastosDecl: FunctionDeclaration = {
  name: 'consultarGastos',
  description:
    'Consulta los movimientos reales de la cuenta autenticada filtrados por fecha (ej. hoy, ayer, anteayer, 2026-11-28), mes YYYY-MM o categoría.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      dateExpression: {
        type: Type.STRING,
        description: 'Expresión de fecha o fecha ISO (ej. "ayer", "hoy", "2026-11-28", "15 de noviembre de 2026").',
      },
      monthKey: {
        type: Type.STRING,
        description: 'Mes en formato YYYY-MM si se consulta un periodo mensual completo.',
      },
      category: {
        type: Type.STRING,
        description:
          'Categoría opcional: alimentacion, transporte, hogar, ocio, salud o compras.',
      },
      limit: {
        type: Type.INTEGER,
        description: 'Cantidad máxima de movimientos recientes a devolver (por defecto 5).',
      },
    },
  },
};

const analizarViabilidadCompraDecl: FunctionDeclaration = {
  name: 'analizarViabilidadCompra',
  description:
    'Analiza si una compra de cierto monto es viable frente al saldo disponible real del usuario (Presupuesto - Gastos) y detecta si deja saldo negativo o empeora un saldo ya negativo.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      amountRaw: {
        type: Type.STRING,
        description: 'Valor de la compra a evaluar, por ejemplo "3.500.000" o "25000".',
      },
      description: {
        type: Type.STRING,
        description: 'Concepto opcional de la compra.',
      },
      monthKey: {
        type: Type.STRING,
        description: 'Mes en formato YYYY-MM. Si no se indica, usa el mes seleccionado.',
      },
    },
    required: ['amountRaw'],
  },
};

const prepararRegistroGastoDecl: FunctionDeclaration = {
  name: 'prepararRegistroGasto',
  description:
    'Valida los datos obligatorios (monto, fecha, descripción) para registrar un gasto y genera una propuesta pendiente de confirmación. NUNCA guarda directamente sin confirmación del usuario ni cuando algún campo esté dudoso o ilegible.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      amountRaw: {
        type: Type.STRING,
        description: 'Monto del gasto si el usuario o el comprobante lo proporcionó con certeza.',
      },
      description: {
        type: Type.STRING,
        description: 'Concepto o descripción del gasto si es claro y legible.',
      },
      dateExpression: {
        type: Type.STRING,
        description: 'Fecha indicada por el usuario o visible en el comprobante (ej. "hoy", "ayer", "2026-11-28", "15 de noviembre de 2026").',
      },
      category: {
        type: Type.STRING,
        description: 'Categoría opcional si puede inferirse: alimentacion, transporte, hogar, ocio, salud, compras.',
      },
      uncertainFields: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          'Lista de campos que están borrosos, incompletos o dudosos en la imagen/audio (por ejemplo: ["fecha"] o ["monto"]). Si hay algún campo aquí, no se prepara confirmación todavía.',
      },
    },
  },
};

const confirmarRegistroGastoPendienteDecl: FunctionDeclaration = {
  name: 'confirmarRegistroGastoPendiente',
  description:
    'Ejecuta el guardado real en Firestore de una propuesta de gasto pendiente cuando el usuario ya dio una respuesta afirmativa explícita.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      proposalId: {
        type: Type.STRING,
        description: 'ID de la propuesta pendiente activa.',
      },
      explicitOverBudgetConfirmation: {
        type: Type.BOOLEAN,
        description:
          'true solo si el usuario ya recibió la advertencia de saldo negativo/excedido y confirmó explícitamente que aun así quiere registrar el gasto.',
      },
    },
    required: ['proposalId'],
  },
};

const cancelarRegistroGastoPendienteDecl: FunctionDeclaration = {
  name: 'cancelarRegistroGastoPendiente',
  description:
    'Cancela y descarta una propuesta de gasto pendiente cuando el usuario decide no guardarla.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      proposalId: {
        type: Type.STRING,
        description: 'ID de la propuesta pendiente a cancelar.',
      },
    },
    required: ['proposalId'],
  },
};

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  consultarResumenPresupuestoDecl,
  consultarGastosDecl,
  analizarViabilidadCompraDecl,
  prepararRegistroGastoDecl,
  confirmarRegistroGastoPendienteDecl,
  cancelarRegistroGastoPendienteDecl,
];

function buildSystemInstruction(params: {
  accountName: string | null;
  referenceIsoDate: string;
  selectedMonthKey: string;
  timeZone: string;
  activeProposal: StoredPendingProposal | null;
}): string {
  const identityLine = params.accountName
    ? `Nombre real de la cuenta autenticada: "${params.accountName}". Saluda o dirígete usando este nombre cuando sea natural (por ejemplo: "Hola, ${params.accountName}.").`
    : 'No hay nombre de usuario disponible en el perfil; utiliza expresiones neutrales como "tu cuenta" o un saludo sin inventar nombres.';

  const pendingLine = params.activeProposal
    ? `Propuesta de gasto pendiente actualmente en espera de confirmación: proposalId="${params.activeProposal.proposalId}", monto=${formatCopOrUsdCurrency(params.activeProposal.amount)}, descripción="${params.activeProposal.description}", fecha=${params.activeProposal.displayDateEs} (${params.activeProposal.date}), necesitaConfirmacionExtraPorSaldoNegativo=${params.activeProposal.needsOverBudgetConfirmation}, advertenciaYaMostrada=${params.activeProposal.overBudgetWarningShown}.`
    : 'No hay propuesta de gasto pendiente en este momento.';

  return [
    'Eres el asistente financiero inteligente integrado en "Tu billetera". Responde siempre en español claro, conciso y amable.',
    identityLine,
    `Fecha actual del usuario: ${params.referenceIsoDate} (${formatSpanishLongDate(params.referenceIsoDate)}), zona horaria: ${params.timeZone}. Mes activo en el dashboard: ${params.selectedMonthKey} (${formatMonthLabel(params.selectedMonthKey)}).`,
    pendingLine,
    '',
    'REGLAS OBLIGATORIAS:',
    '1. ALCANCE ESTRICTO (TEXTO, IMAGEN Y AUDIO): Responde exclusivamente preguntas o registros relacionados con Tu billetera, presupuesto mensual, gastos, comprobantes/recibos/apuntes de compra, saldo disponible y análisis de compras. Si el usuario envía texto, una imagen o una nota de voz que NO tiene relación con gastos de Tu billetera (ej. fotos personales, paisajes, memes, música, chistes o preguntas generales), responde amablemente que no corresponde a gastos de Tu billetera y que no puedes registrarlo ni responder temas externos. Nunca llames a prepararRegistroGasto para contenido ajeno.',
    '2. DATOS REALES ÚNICAMENTE: Para responder cualquier pregunta sobre saldo, presupuesto, gastos de hoy/ayer, categorías o últimos movimientos, llama obligatoriamente a las herramientas (consultarResumenPresupuesto, consultarGastos, analizarViabilidadCompra). Nunca inventes cifras, movimientos ni nombres.',
    '3. REGISTRO DE GASTOS DESDE TEXTO, IMAGEN O AUDIO CON VALIDACIÓN Y CONFIRMACIÓN:',
    '   - Para preparar un gasto necesitas los 3 campos obligatorios con certeza: monto, fecha y descripción.',
    '   - IMÁGENES (tickets, recibos, capturas de compra o apuntes): extrae únicamente los datos visibles y legibles. Si un dato no se ve, está borroso, cortado o dudoso (por ejemplo, si el recibo no muestra fecha o el total es ambiguo), NO lo inventes ni asumas "hoy"; informa exactamente qué datos sí leíste y pregunta únicamente por los datos faltantes o dudosos antes de guardar.',
    '   - AUDIO / NOTAS DE VOZ: recibirás la transcripción literal del audio. Extrae únicamente monto, fecha y descripción mencionados allí. Si falta algún dato o suena ambiguo, pregunta antes de guardar sin inventar datos.',
    '   - Cuando prepararRegistroGasto devuelva una propuesta lista, muestra un resumen claro con monto, concepto y fecha completa (ej: "Voy a registrar un gasto de $25,000 por concepto de almuerzo, correspondiente al 28 de noviembre de 2026. ¿Deseas guardar este movimiento?").',
    '   - Nunca ejecutes confirmarRegistroGastoPendiente sin autorización explícita del usuario.',
    '   - Cuando confirmes que el gasto se guardó en Firestore, responde siempre usando el nombre real de la persona (si está disponible) e indica el nuevo saldo disponible.',
    '4. VALIDACIÓN PRESUPUESTARIA ANTES DE RECOMENDAR COMPRAS:',
    '   - Usa Saldo disponible = Presupuesto - Gastos.',
    '   - Caso A (saldo suficiente): indica que es viable según el presupuesto disponible, aclarando que no constituye una recomendación financiera general.',
    '   - Caso B (deja saldo negativo): advierte que supera el presupuesto, muestra saldo actual y exceso, recomienda NO realizar la compra y pide confirmación explícita adicional antes de registrar.',
    '   - Caso C (saldo ya negativo): advierte que empeoraría la situación financiera, muestra saldo actual y saldo proyectado, recomienda NO realizar la compra y pide confirmación explícita adicional antes de registrar.',
    '5. SEGURIDAD: No puedes editar presupuestos, eliminar movimientos ni modificar gastos existentes; si lo piden, indica que esas acciones se realizan directamente desde el dashboard o la lista de movimientos.',
  ].join('\n');
}

export async function processAssistantChat(params: {
  uid: string;
  idToken: string;
  authDisplayName: string | null;
  message: string;
  history: EphemeralChatTurn[];
  selectedMonthKey: string;
  timeZone?: string;
  activeProposalId?: string | null;
  media?: ValidatedMediaAttachment | null;
}): Promise<{
  reply: string;
  pendingProposal: PendingProposalResponse | null;
  registeredExpense: Expense | null;
  transcript?: string | null;
}> {
  pruneExpiredState();

  const usageCheck = await checkAndIncrementAiUsage(params.uid);
  if (!usageCheck.allowed) {
    return {
      reply: usageCheck.message ?? MONETIZATION_BLOCK_MESSAGE,
      pendingProposal: null,
      registeredExpense: null,
      transcript: null,
    };
  }

  const {
    uid,
    idToken,
    authDisplayName,
    message,
    history,
    selectedMonthKey,
    timeZone = 'America/Bogota',
    activeProposalId,
    media = null,
  } = params;

  const wallet = await fetchAuthenticatedUserWallet(uid, idToken);
  const referenceIsoDate = getCurrentIsoDateInTimeZone(timeZone);
  const accountName = resolveAccountDisplayName(
    wallet.profileDisplayName,
    authDisplayName
  );

  const storedProposal =
    activeProposalId && pendingProposals.get(activeProposalId)?.uid === uid
      ? (pendingProposals.get(activeProposalId) ?? null)
      : null;

  let nextPendingProposal: PendingProposalResponse | null = storedProposal;
  let registeredExpense: Expense | null = null;
  let audioTranscript: string | null = null;

  const cleanMessage = message.trim().slice(0, 600);
  const userTurnParts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (media?.kind === 'audio') {
    const aiForAudio = getGeminiClient();
    const transcriptionResponse = await aiForAudio.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: media.mimeType,
              data: media.dataBase64,
            },
          },
          {
            text: 'Transcribe fielmente en español el contenido hablado de esta nota de voz. No inventes ni agregues datos que no se digan. Si no se escucha voz clara o el audio está vacío/inaudible, responde exactamente: [AUDIO_INAUDIBLE]',
          },
        ],
      },
    });

    const rawTranscript = (transcriptionResponse.text ?? '').trim();
    if (!rawTranscript || rawTranscript.includes('[AUDIO_INAUDIBLE]')) {
      return {
        reply:
          'No logré escuchar con claridad el audio. Por favor intenta grabarlo o subirlo de nuevo, o escríbeme el gasto directamente.',
        pendingProposal: nextPendingProposal,
        registeredExpense: null,
        transcript: null,
      };
    }

    audioTranscript = rawTranscript.slice(0, 1200);
    const audioPrompt = cleanMessage
      ? `Nota adicional del usuario: "${cleanMessage}"\n[Nota de voz del usuario — transcripción literal]: "${audioTranscript}"\nAnaliza si esta nota de voz corresponde a un gasto o consulta de Tu billetera. Si no corresponde a gastos o finanzas de Tu billetera, responde que no puedes registrarlo. Si describe un gasto, extrae únicamente monto, fecha y descripción; si falta algún dato o está dudoso, pregunta antes de guardar sin inventar nada.`
      : `[Nota de voz del usuario — transcripción literal]: "${audioTranscript}"\nAnaliza si esta nota de voz corresponde a un gasto o consulta de Tu billetera. Si no corresponde a gastos o finanzas de Tu billetera, responde que no puedes registrarlo. Si describe un gasto, extrae únicamente monto, fecha y descripción; si falta algún dato o está dudoso, pregunta antes de guardar sin inventar nada.`;
    userTurnParts.push({ text: audioPrompt });
  } else if (media?.kind === 'image') {
    const imagePrompt = cleanMessage
      ? `Mensaje del usuario junto a la imagen: "${cleanMessage}"\nAnaliza la imagen adjunta (ticket, recibo, captura de compra o apunte de gasto). Primero verifica si realmente tiene relación con un gasto de Tu billetera; si no tiene que ver con gastos, responde que no puedes registrarlo. Si sí corresponde a un gasto, extrae únicamente monto, fecha y descripción visibles con certeza. Si algún dato no se ve o está dudoso, menciona lo que sí leíste y pregunta antes de guardar sin inventar nada.`
      : 'Analiza esta imagen adjunta (ticket, recibo, captura de compra o apunte de gasto). Primero verifica si realmente tiene relación con un gasto de Tu billetera; si no tiene que ver con gastos, responde que no puedes registrarlo. Si sí corresponde a un gasto, extrae únicamente monto, fecha y descripción visibles con certeza. Si algún dato no se ve o está dudoso, menciona lo que sí leíste y pregunta antes de guardar sin inventar nada.';
    userTurnParts.push({
      inlineData: {
        mimeType: media.mimeType,
        data: media.dataBase64,
      },
    });
    userTurnParts.push({ text: imagePrompt });
  } else {
    userTurnParts.push({ text: cleanMessage });
  }

  const contents: Content[] = [
    ...history.slice(-16).map((turn) => ({
      role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: turn.text.slice(0, 1000) }],
    })),
    {
      role: 'user',
      parts: userTurnParts,
    },
  ];

  const systemInstruction = buildSystemInstruction({
    accountName,
    referenceIsoDate,
    selectedMonthKey,
    timeZone,
    activeProposal: storedProposal,
  });

  const tools = [{ functionDeclarations: TOOL_DECLARATIONS }];
  const ai = getGeminiClient();

  let currentResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
      tools,
    },
  });

  for (let step = 0; step < 4; step += 1) {
    const functionCalls = currentResponse.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      break;
    }

    const modelContent = currentResponse.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const functionResponseParts = [];

    for (const fc of functionCalls) {
      const args = (fc.args ?? {}) as Record<string, unknown>;
      let resultPayload: Record<string, unknown> = {};

      if (fc.name === 'consultarResumenPresupuesto') {
        const targetMonth =
          typeof args.monthKey === 'string' && /^\d{4}-\d{2}$/.test(args.monthKey)
            ? args.monthKey
            : selectedMonthKey;
        const monthExpenses = wallet.expenses.filter(
          (e) => e.date.slice(0, 7) === targetMonth
        );
        const budget = resolveBudgetForMonth(wallet, targetMonth);
        const summary = computeFinancialQuerySummary({
          budget,
          expenses: monthExpenses,
          monthLabel: formatMonthLabel(targetMonth),
          referenceIsoDate,
        });
        resultPayload = {
          accountName: accountName ?? 'tu cuenta',
          monthKey: targetMonth,
          monthLabel: summary.monthLabel,
          budget: summary.budget,
          budgetFormatted: formatCopOrUsdCurrency(summary.budget),
          spent: summary.spent,
          spentFormatted: formatCopOrUsdCurrency(summary.spent),
          available: summary.available,
          availableFormatted: formatCopOrUsdCurrency(summary.available),
          spentPercent: summary.spentPercent,
          remainingPercent: summary.remainingPercent,
          expenseCount: summary.expenseCount,
        };
      } else if (fc.name === 'consultarGastos') {
        const targetMonth =
          typeof args.monthKey === 'string' && /^\d{4}-\d{2}$/.test(args.monthKey)
            ? args.monthKey
            : selectedMonthKey;
        const rawCategory =
          typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
        const dateExpr =
          typeof args.dateExpression === 'string' ? args.dateExpression.trim() : '';

        let matchedExpenses = wallet.expenses;
        let resolvedDateInfo: ReturnType<typeof resolveSpanishDateExpression> | null =
          null;

        if (dateExpr) {
          resolvedDateInfo = resolveSpanishDateExpression(dateExpr, referenceIsoDate);
          if (resolvedDateInfo.status === 'ambiguous_year') {
            resultPayload = {
              ambiguousYear: true,
              monthDayLabel: resolvedDateInfo.monthDayLabel,
            };
          } else if (resolvedDateInfo.isoDate) {
            matchedExpenses = matchedExpenses.filter(
              (e) => e.date === resolvedDateInfo?.isoDate
            );
          } else {
            matchedExpenses = [];
          }
        } else {
          matchedExpenses = matchedExpenses.filter(
            (e) => e.date.slice(0, 7) === targetMonth
          );
        }

        if (rawCategory) {
          matchedExpenses = matchedExpenses.filter((e) => e.category === rawCategory);
        }

        const sorted = [...matchedExpenses].sort((a, b) => {
          if (b.date !== a.date) return b.date.localeCompare(a.date);
          return (b.createdAt ?? 0) - (a.createdAt ?? 0);
        });
        const limit =
          typeof args.limit === 'number' && args.limit > 0
            ? Math.min(20, Math.round(args.limit))
            : 5;
        const total = sorted.reduce((acc, item) => acc + item.amount, 0);

        if (!('ambiguousYear' in resultPayload)) {
          resultPayload = {
            date: resolvedDateInfo?.isoDate ?? null,
            dateDisplayEs: resolvedDateInfo?.isoDate
              ? formatSpanishLongDate(resolvedDateInfo.isoDate)
              : null,
            monthKey: dateExpr ? null : targetMonth,
            category: rawCategory || null,
            count: sorted.length,
            totalAmount: total,
            totalAmountFormatted: formatCopOrUsdCurrency(total),
            movements: sorted.slice(0, limit).map((item) => ({
              title: item.title,
              amount: item.amount,
              amountFormatted: formatCopOrUsdCurrency(item.amount),
              category: item.category,
              date: item.date,
              dateDisplayEs: formatSpanishLongDate(item.date),
            })),
          };
        }
      } else if (fc.name === 'analizarViabilidadCompra') {
        const parsedAmount = parseCurrencyAmount(
          typeof args.amountRaw === 'string' || typeof args.amountRaw === 'number'
            ? args.amountRaw
            : ''
        );
        if (!parsedAmount) {
          resultPayload = {
            valid: false,
            error: 'Falta un monto válido para evaluar la compra.',
          };
        } else {
          const targetMonth =
            typeof args.monthKey === 'string' && /^\d{4}-\d{2}$/.test(args.monthKey)
              ? args.monthKey
              : selectedMonthKey;
          const monthExpenses = wallet.expenses.filter(
            (e) => e.date.slice(0, 7) === targetMonth
          );
          const budget = resolveBudgetForMonth(wallet, targetMonth);
          const viability = analyzePurchaseViability({
            budget,
            expenses: monthExpenses,
            purchaseAmount: parsedAmount,
          });
          resultPayload = {
            valid: true,
            status: viability.status,
            purchaseAmountFormatted: formatCopOrUsdCurrency(viability.purchaseAmount),
            budgetFormatted: formatCopOrUsdCurrency(viability.budget),
            spentFormatted: formatCopOrUsdCurrency(viability.spent),
            currentAvailable: viability.currentAvailable,
            currentAvailableFormatted: formatCopOrUsdCurrency(viability.currentAvailable),
            projectedAvailable: viability.projectedAvailable,
            projectedAvailableFormatted: formatCopOrUsdCurrency(viability.projectedAvailable),
            excessAmount: viability.excessAmount,
            excessAmountFormatted: formatCopOrUsdCurrency(viability.excessAmount),
            requiresExplicitConfirmation: viability.requiresExplicitConfirmation,
          };
        }
      } else if (fc.name === 'prepararRegistroGasto') {
        const parsedAmount =
          typeof args.amountRaw === 'string' || typeof args.amountRaw === 'number'
            ? parseCurrencyAmount(args.amountRaw)
            : null;
        const cleanDesc =
          typeof args.description === 'string' ? args.description.trim().slice(0, 160) : '';
        const dateExpr =
          typeof args.dateExpression === 'string' ? args.dateExpression.trim() : '';
        const uncertainFields = Array.isArray(args.uncertainFields)
          ? args.uncertainFields
              .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
              .map((f) => f.trim())
          : [];

        const missingFields: string[] = [];
        if (!parsedAmount) missingFields.push('monto');
        if (!cleanDesc) missingFields.push('descripción');
        if (!dateExpr) missingFields.push('fecha');

        let dateResult: ReturnType<typeof resolveSpanishDateExpression> | null = null;
        if (dateExpr) {
          dateResult = resolveSpanishDateExpression(dateExpr, referenceIsoDate);
          if (dateResult.status === 'invalid') {
            missingFields.push('fecha válida');
          }
        }

        if (uncertainFields.length > 0) {
          resultPayload = {
            readyToConfirm: false,
            uncertainFields,
            missingFields,
            parsedAmount: parsedAmount ? formatCopOrUsdCurrency(parsedAmount) : null,
            description: cleanDesc || null,
            resolvedDate: dateResult?.isoDate ?? null,
          };
        } else if (dateResult?.status === 'ambiguous_year') {
          resultPayload = {
            readyToConfirm: false,
            ambiguousYear: true,
            monthDayLabel: dateResult.monthDayLabel,
            missingFields,
          };
        } else if (missingFields.length > 0 || !parsedAmount || !cleanDesc || !dateResult?.isoDate) {
          resultPayload = {
            readyToConfirm: false,
            missingFields,
            parsedAmount: parsedAmount ? formatCopOrUsdCurrency(parsedAmount) : null,
            description: cleanDesc || null,
            resolvedDate: dateResult?.isoDate ?? null,
          };
        } else {
          const isoDate = dateResult.isoDate;
          const monthKey = isoDate.slice(0, 7);
          const category = inferExpenseCategory(
            cleanDesc,
            typeof args.category === 'string' ? args.category : undefined
          );
          const monthExpenses = wallet.expenses.filter(
            (e) => e.date.slice(0, 7) === monthKey
          );
          const budget = resolveBudgetForMonth(wallet, monthKey);
          const viability = analyzePurchaseViability({
            budget,
            expenses: monthExpenses,
            purchaseAmount: parsedAmount,
          });

          const proposalId = `prop_${crypto.randomUUID()}`;
          const proposal: StoredPendingProposal = {
            proposalId,
            uid,
            amount: parsedAmount,
            description: cleanDesc,
            category,
            date: isoDate,
            displayDateEs: formatSpanishLongDate(isoDate),
            monthKey,
            viability,
            needsYearConfirmation: dateResult.status === 'inferred_year',
            needsOverBudgetConfirmation: viability.requiresExplicitConfirmation,
            overBudgetWarningShown: viability.requiresExplicitConfirmation,
            createdAtMs: Date.now(),
          };

          pendingProposals.set(proposalId, proposal);
          nextPendingProposal = {
            proposalId: proposal.proposalId,
            amount: proposal.amount,
            description: proposal.description,
            category: proposal.category,
            date: proposal.date,
            displayDateEs: proposal.displayDateEs,
            monthKey: proposal.monthKey,
            viability: proposal.viability,
            needsYearConfirmation: proposal.needsYearConfirmation,
            needsOverBudgetConfirmation: proposal.needsOverBudgetConfirmation,
          };

          resultPayload = {
            readyToConfirm: true,
            proposalId,
            amountFormatted: formatCopOrUsdCurrency(parsedAmount),
            description: cleanDesc,
            category,
            date: isoDate,
            displayDateEs: proposal.displayDateEs,
            needsYearConfirmation: proposal.needsYearConfirmation,
            budgetViability: {
              status: viability.status,
              currentAvailableFormatted: formatCopOrUsdCurrency(viability.currentAvailable),
              projectedAvailableFormatted: formatCopOrUsdCurrency(
                viability.projectedAvailable
              ),
              excessAmountFormatted: formatCopOrUsdCurrency(viability.excessAmount),
              requiresExplicitConfirmation: viability.requiresExplicitConfirmation,
            },
          };
        }
      } else if (fc.name === 'confirmarRegistroGastoPendiente') {
        const proposalId =
          typeof args.proposalId === 'string' ? args.proposalId : activeProposalId ?? '';
        const explicitOverBudget = Boolean(args.explicitOverBudgetConfirmation);
        const proposal = pendingProposals.get(proposalId);

        if (!proposal || proposal.uid !== uid) {
          resultPayload = {
            saved: false,
            error: 'No hay una propuesta pendiente activa para confirmar.',
          };
        } else {
          // Re-verify fresh Firestore balance before saving
          const freshWallet = await fetchAuthenticatedUserWallet(uid, idToken);
          const freshMonthExpenses = freshWallet.expenses.filter(
            (e) => e.date.slice(0, 7) === proposal.monthKey
          );
          const freshBudget = resolveBudgetForMonth(freshWallet, proposal.monthKey);
          const freshViability = analyzePurchaseViability({
            budget: freshBudget,
            expenses: freshMonthExpenses,
            purchaseAmount: proposal.amount,
          });

          if (
            freshViability.requiresExplicitConfirmation &&
            !(proposal.overBudgetWarningShown && explicitOverBudget)
          ) {
            proposal.viability = freshViability;
            proposal.needsOverBudgetConfirmation = true;
            proposal.overBudgetWarningShown = true;
            nextPendingProposal = {
              proposalId: proposal.proposalId,
              amount: proposal.amount,
              description: proposal.description,
              category: proposal.category,
              date: proposal.date,
              displayDateEs: proposal.displayDateEs,
              monthKey: proposal.monthKey,
              viability: freshViability,
              needsYearConfirmation: proposal.needsYearConfirmation,
              needsOverBudgetConfirmation: true,
            };
            resultPayload = {
              saved: false,
              requiresAdditionalExplicitConfirmation: true,
              status: freshViability.status,
              currentAvailableFormatted: formatCopOrUsdCurrency(
                freshViability.currentAvailable
              ),
              projectedAvailableFormatted: formatCopOrUsdCurrency(
                freshViability.projectedAvailable
              ),
              excessAmountFormatted: formatCopOrUsdCurrency(freshViability.excessAmount),
            };
          } else {
            const sig = buildDuplicateSignature({
              uid,
              amount: proposal.amount,
              description: proposal.description,
              date: proposal.date,
            });
            if (
              isDuplicateExpenseSubmission({
                recentMap: recentConfirmedExpenses,
                signature: sig,
              })
            ) {
              pendingProposals.delete(proposalId);
              nextPendingProposal = null;
              resultPayload = {
                saved: false,
                duplicateBlocked: true,
                error:
                  'Este gasto ya fue registrado hace unos segundos. Se evitó un registro duplicado.',
              };
            } else {
              const saved = await commitExpenseToFirestore({
                uid,
                idToken,
                title: proposal.description,
                amount: proposal.amount,
                category: proposal.category,
                date: proposal.date,
              });
              recentConfirmedExpenses.set(sig, Date.now());
              pendingProposals.delete(proposalId);
              nextPendingProposal = null;
              registeredExpense = saved;
              const freshAccountName = resolveAccountDisplayName(
                freshWallet.profileDisplayName,
                authDisplayName
              );
              resultPayload = {
                saved: true,
                accountName: freshAccountName ?? 'tu cuenta',
                expenseId: saved.id,
                amountFormatted: formatCopOrUsdCurrency(saved.amount),
                description: saved.title,
                dateDisplayEs: formatSpanishLongDate(saved.date),
                newAvailableFormatted: formatCopOrUsdCurrency(
                  freshViability.projectedAvailable
                ),
                suggestedConfirmationMessage: formatConfirmedExpenseReply({
                  accountName: freshAccountName,
                  amount: saved.amount,
                  title: saved.title,
                  date: saved.date,
                  newAvailable: freshViability.projectedAvailable,
                }),
              };
            }
          }
        }
      } else if (fc.name === 'cancelarRegistroGastoPendiente') {
        const proposalId =
          typeof args.proposalId === 'string' ? args.proposalId : activeProposalId ?? '';
        const existing = pendingProposals.get(proposalId);
        if (existing && existing.uid === uid) {
          pendingProposals.delete(proposalId);
        }
        nextPendingProposal = null;
        resultPayload = { cancelled: true };
      }

      functionResponseParts.push({
        functionResponse: {
          id: fc.id,
          name: fc.name,
          response: resultPayload,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: functionResponseParts,
    });

    currentResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        tools,
      },
    });
  }

  const finalReply =
    currentResponse.text?.trim() ||
    'No pude generar una respuesta en este momento. Intenta reformular tu consulta sobre Tu billetera.';

  return {
    reply: finalReply,
    pendingProposal: nextPendingProposal,
    registeredExpense,
    transcript: audioTranscript,
  };
}

export async function confirmPendingExpenseDirect(params: {
  uid: string;
  idToken: string;
  authDisplayName?: string | null;
  proposalId: string;
  explicitOverBudgetConfirmed: boolean;
}): Promise<{
  saved: boolean;
  requiresExplicitConfirmation?: boolean;
  expense?: Expense;
  reply: string;
  pendingProposal?: PendingProposalResponse;
}> {
  pruneExpiredState();
  const { uid, idToken, authDisplayName = null, proposalId, explicitOverBudgetConfirmed } =
    params;
  const proposal = pendingProposals.get(proposalId);

  if (!proposal || proposal.uid !== uid) {
    throw new Error('La solicitud de gasto ya expiró o no pertenece a tu cuenta.');
  }

  const freshWallet = await fetchAuthenticatedUserWallet(uid, idToken);
  const freshMonthExpenses = freshWallet.expenses.filter(
    (e) => e.date.slice(0, 7) === proposal.monthKey
  );
  const freshBudget = resolveBudgetForMonth(freshWallet, proposal.monthKey);
  const freshViability = analyzePurchaseViability({
    budget: freshBudget,
    expenses: freshMonthExpenses,
    purchaseAmount: proposal.amount,
  });

  if (freshViability.requiresExplicitConfirmation && !explicitOverBudgetConfirmed) {
    proposal.viability = freshViability;
    proposal.needsOverBudgetConfirmation = true;
    proposal.overBudgetWarningShown = true;

    const warningText =
      freshViability.status === 'worsens_negative'
        ? `Actualmente tu saldo es negativo (${formatCopOrUsdCurrency(freshViability.currentAvailable)}). Este gasto empeoraría tu saldo a ${formatCopOrUsdCurrency(freshViability.projectedAvailable)}. Te recomiendo no realizarlo, pero si aun así deseas registrarlo, confírmalo explícitamente.`
        : `Actualmente tienes ${formatCopOrUsdCurrency(freshViability.currentAvailable)} disponibles. Esta compra supera tu presupuesto en ${formatCopOrUsdCurrency(freshViability.excessAmount)} y dejaría tu saldo en ${formatCopOrUsdCurrency(freshViability.projectedAvailable)}. Te recomiendo no realizarla, pero si aun así deseas registrarla, confírmalo explícitamente.`;

    return {
      saved: false,
      requiresExplicitConfirmation: true,
      reply: warningText,
      pendingProposal: {
        proposalId: proposal.proposalId,
        amount: proposal.amount,
        description: proposal.description,
        category: proposal.category,
        date: proposal.date,
        displayDateEs: proposal.displayDateEs,
        monthKey: proposal.monthKey,
        viability: freshViability,
        needsYearConfirmation: proposal.needsYearConfirmation,
        needsOverBudgetConfirmation: true,
      },
    };
  }

  const sig = buildDuplicateSignature({
    uid,
    amount: proposal.amount,
    description: proposal.description,
    date: proposal.date,
  });

  if (
    isDuplicateExpenseSubmission({
      recentMap: recentConfirmedExpenses,
      signature: sig,
    })
  ) {
    pendingProposals.delete(proposalId);
    return {
      saved: false,
      reply:
        'Este movimiento ya había sido registrado hace unos segundos. Evité crear un gasto duplicado.',
    };
  }

  const saved = await commitExpenseToFirestore({
    uid,
    idToken,
    title: proposal.description,
    amount: proposal.amount,
    category: proposal.category,
    date: proposal.date,
  });

  recentConfirmedExpenses.set(sig, Date.now());
  pendingProposals.delete(proposalId);

  const accountName = resolveAccountDisplayName(
    freshWallet.profileDisplayName,
    authDisplayName
  );

  return {
    saved: true,
    expense: saved,
    reply: formatConfirmedExpenseReply({
      accountName,
      amount: saved.amount,
      title: saved.title,
      date: saved.date,
      newAvailable: freshViability.projectedAvailable,
    }),
  };
}

export function cancelPendingExpenseDirect(uid: string, proposalId: string): void {
  const proposal = pendingProposals.get(proposalId);
  if (proposal && proposal.uid === uid) {
    pendingProposals.delete(proposalId);
  }
}
