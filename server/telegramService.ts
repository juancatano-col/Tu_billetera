import { FieldValue } from 'firebase-admin/firestore';
import { GoogleGenAI, type Content } from '@google/genai';
import { adminDb } from './firebaseAdmin.ts';
import { GeminiConfigError } from './assistantEngine.ts';
import { validateServerGeminiKey } from './geminiKey.ts';
import {
  formatCopOrUsdCurrency,
  getCurrentIsoDateInTimeZone,
  parseCurrencyAmount,
  resolveAccountDisplayName,
} from '../src/utils/assistantLogic.ts';
import type { CategoryId, Expense } from '../src/utils/budget.ts';
import { checkAndIncrementAiUsage, TELEGRAM_MONETIZATION_BLOCK_MESSAGE } from './monetization.ts';

const chatHistoryStore = new Map<
  number,
  {
    turns: Array<{ role: 'user' | 'assistant'; text: string }>;
    pendingProposal?: any;
  }
>();

function getTelegramToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || typeof token !== 'string' || token.trim() === '' || token.includes('EXAMPLE')) {
    return '';
  }
  return token.trim();
}

function getGemini(): GoogleGenAI {
  const validation = validateServerGeminiKey(process.env.PLATZI_GEMINI_API_KEY);
  if (!validation.valid) {
    throw new GeminiConfigError('Gemini API key is not configured correctly on server.');
  }
  return new GoogleGenAI({
    apiKey: validation.apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

async function sendTelegramMessage(chatId: number, text: string): Promise<void> {
  const token = getTelegramToken();
  if (!token) return;

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
      }),
    });
  } catch (err) {
    console.error('[Telegram] Error sending message:', err);
  }
}

export async function handleTelegramWebhook(req: any, res: any): Promise<void> {
  res.status(200).json({ ok: true });

  const update = req.body;
  if (!update) return;

  const message = update.message || update.edited_message;
  if (!message || !message.chat) return;

  const chatId = message.chat.id;
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  const voice = message.voice;

  const token = getTelegramToken();
  if (!token) {
    console.warn('[Telegram] TELEGRAM_BOT_TOKEN is not configured.');
    return;
  }

  console.info(`[Telegram] Received update for chat_id: ${chatId}`);

  try {
    if (text.startsWith('/start')) {
      const linkCheck = await adminDb.collection('telegramLinks').doc(String(chatId)).get();
      if (linkCheck.exists) {
        const linkedUserId = linkCheck.data()!.userId;
        const uDoc = await adminDb.collection('users').doc(linkedUserId).get();
        const uName = resolveAccountDisplayName(uDoc.data()?.displayName ?? null, null);
        await sendTelegramMessage(
          chatId,
          `¡Hola de nuevo, ${uName || 'usuario'}! Tu cuenta de Tu billetera ya está conectada.\n\nComandos disponibles:\n• /gastos - Ver tus últimos movimientos.\n• /presupuesto - Consultar tu saldo disponible.\n• /desvincular - Desconectar tu cuenta de Telegram.\n• Envíame texto o notas de voz para registrar nuevos gastos.`
        );
      } else {
        await sendTelegramMessage(
          chatId,
          '¡Hola! Bienvenido al Asistente IA de *Tu billetera* en Telegram.\n\nPara conectar tu cuenta:\n1. Abre Tu billetera en la web y ve a Configuración de cuenta.\n2. Genera tu código temporal de vinculación.\n3. Escríbeme aquí: `/vincular CODIGO`.\n\nUna vez vinculado, podrás usar comandos como `/gastos`, `/presupuesto` o enviarme notas de voz.'
        );
      }
      return;
    }

    if (text.startsWith('/vincular')) {
      const code = text.replace('/vincular', '').trim().toUpperCase();
      if (!code) {
        await sendTelegramMessage(
          chatId,
          'Por favor escribe el código de vinculación después del comando. Ejemplo: `/vincular TB1234`.'
        );
        return;
      }

      const codeRef = adminDb.collection('telegramLinkCodes').doc(code);
      const codeSnap = await codeRef.get();

      if (!codeSnap.exists) {
        await sendTelegramMessage(
          chatId,
          'El código de vinculación no es válido. Genera un nuevo código en la sección de configuración de Tu billetera.'
        );
        return;
      }

      const codeData = codeSnap.data()!;
      if (codeData.used || Date.now() > (codeData.expiresAt || 0)) {
        await sendTelegramMessage(
          chatId,
          'Este código de vinculación ya fue utilizado o ha expirado. Por favor genera uno nuevo en Tu billetera.'
        );
        return;
      }

      const userId = codeData.userId;
      await codeRef.update({ used: true });

      await adminDb.collection('telegramLinks').doc(String(chatId)).set({
        chat_id: String(chatId),
        userId,
        linkedAt: new Date().toISOString(),
      });

      console.info(`[Telegram] Successfully linked chat_id: ${chatId} to user_id: ${userId}`);
      await sendTelegramMessage(
        chatId,
        '¡Cuenta vinculada exitosamente con Tu billetera!\n\nYa puedes usar `/gastos`, `/presupuesto` o enviarme notas de voz y texto con tus gastos.'
      );
      return;
    }

    if (text.startsWith('/desvincular') || text.startsWith('/desconectar')) {
      await adminDb.collection('telegramLinks').doc(String(chatId)).delete();
      chatHistoryStore.delete(chatId);
      await sendTelegramMessage(
        chatId,
        '🔌 Tu cuenta de Telegram ha sido desvinculada exitosamente de Tu billetera. Puedes volver a vincularla cuando desees generando un nuevo código en la app web.'
      );
      return;
    }

    const linkSnap = await adminDb.collection('telegramLinks').doc(String(chatId)).get();
    if (!linkSnap.exists) {
      await sendTelegramMessage(
        chatId,
        'Tu cuenta de Telegram no está vinculada con Tu billetera.\n\nPor favor genera un código temporal en la web de Tu billetera y envíamelo aquí como `/vincular CODIGO`.'
      );
      return;
    }

    const userId = linkSnap.data()!.userId;

    // Fetch user profile and budget
    const userDoc = await adminDb.collection('users').doc(userId).get();
    const userData = userDoc.exists ? userDoc.data() : null;
    const authDisplayName = userData?.displayName ?? null;
    let monthlyBudget = Number(userData?.defaultMonthlyBudget ?? 500000);

    const configDoc = await adminDb.collection('users').doc(userId).collection('settings').doc('app_config').get();
    if (configDoc.exists && typeof configDoc.data()?.monthlyBudget === 'number') {
      monthlyBudget = Number(configDoc.data()?.monthlyBudget);
    }

    // Fetch expenses
    const expensesSnap = await adminDb.collection('users').doc(userId).collection('expenses').get();
    const expenses: Expense[] = expensesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        amount: Number(data.amount ?? 0),
        category: data.category as CategoryId,
        date: String(data.date ?? ''),
        createdAt: data.createdAt?.toMillis?.() || Date.now(),
      };
    });

    const referenceIsoDate = getCurrentIsoDateInTimeZone('America/Bogota');
    const accountName = resolveAccountDisplayName(authDisplayName, null);
    const currentMonthKey = referenceIsoDate.slice(0, 7);

    if (text.startsWith('/gastos')) {
      const recentExpenses = [...expenses].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 5);
      if (recentExpenses.length === 0) {
        await sendTelegramMessage(chatId, '📋 No tienes gastos registrados todavía en Tu billetera.');
      } else {
        const list = recentExpenses
          .map((e) => `• *${e.title}*: ${formatCopOrUsdCurrency(e.amount)} (${e.date}) [${e.category}]`)
          .join('\n');
        await sendTelegramMessage(chatId, `📋 *Tus últimos gastos registrados:*\n\n${list}`);
      }
      return;
    }

    if (text.startsWith('/presupuesto')) {
      const monthSpent = expenses
        .filter((e) => e.date.slice(0, 7) === currentMonthKey)
        .reduce((sum, e) => sum + e.amount, 0);
      const available = monthlyBudget - monthSpent;
      await sendTelegramMessage(
        chatId,
        `💰 *Estado de tu presupuesto (${currentMonthKey}):*\n\n• Presupuesto mensual: ${formatCopOrUsdCurrency(monthlyBudget)}\n• Gastado este mes: ${formatCopOrUsdCurrency(monthSpent)}\n• *Disponible:* ${formatCopOrUsdCurrency(available)}`
      );
      return;
    }

    const usageCheck = await checkAndIncrementAiUsage(userId);
    if (!usageCheck.allowed) {
      await sendTelegramMessage(chatId, TELEGRAM_MONETIZATION_BLOCK_MESSAGE);
      return;
    }

    let messagePrompt = text;
    let audioDataBuffer: Buffer | null = null;

    if (voice && voice.file_id) {
      try {
        const fileRes = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${voice.file_id}`);
        const fileJson = (await fileRes.json()) as any;
        if (fileJson.ok && fileJson.result?.file_path) {
          const downloadRes = await fetch(`https://api.telegram.org/file/bot${token}/${fileJson.result.file_path}`);
          audioDataBuffer = Buffer.from(await downloadRes.arrayBuffer());
        }
      } catch (err) {
        console.error('[Telegram] Error downloading voice note:', err);
      }
    }

    const session = chatHistoryStore.get(chatId) || { turns: [] };
    const userParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

    if (audioDataBuffer) {
      const ai = getGemini();
      const transcriptionRes = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: 'audio/ogg',
                data: audioDataBuffer.toString('base64'),
              },
            },
            {
              text: 'Transcribe fielmente en español el contenido hablado de esta nota de voz sobre un gasto. Si está vacía o inaudible, responde: [AUDIO_INAUDIBLE]',
            },
          ],
        },
      });
      const transcript = (transcriptionRes.text ?? '').trim();
      if (!transcript || transcript.includes('[AUDIO_INAUDIBLE]')) {
        await sendTelegramMessage(
          chatId,
          'No logré escuchar con claridad el audio. Por favor intenta grabarlo nuevamente o escribe el gasto.'
        );
        return;
      }
      userParts.push({
        text: `[Nota de voz del usuario]: "${transcript}". Analiza si describe un gasto o consulta financiera para Tu billetera. Extrae monto, fecha y descripción. Si falta algo, pregunta antes de guardar.`,
      });
    } else {
      userParts.push({ text: messagePrompt || 'Hola' });
    }

    const contents: Content[] = [
      ...session.turns.slice(-12).map((t) => ({
        role: t.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts: [{ text: t.text.slice(0, 800) }],
      })),
      { role: 'user', parts: userParts },
    ];

    const systemInstruction = [
      'Eres el asistente financiero inteligente en Telegram para "Tu billetera". Responde siempre en español claro y amable.',
      accountName ? `Nombre real de la cuenta: "${accountName}". Saluda o dirígete usando este nombre cuando sea natural.` : '',
      `Fecha actual: ${referenceIsoDate}, Mes activo: ${currentMonthKey}.`,
      'REGLAS:',
      '1. Si el mensaje no tiene relación con gastos de Tu billetera, responde que no puedes registrarlo ni atender temas ajenos.',
      '2. Para gastos, extrae monto, fecha y descripción con certeza antes de guardar. Si falta algún dato, pregunta sin inventar.',
      '3. Cuando el gasto esté completo y confirmado, guárdalo y responde usando el nombre de la persona indicando el saldo disponible actualizado.',
    ].join('\n');

    const ai = getGemini();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: { systemInstruction },
    });

    const replyText = response.text?.trim() || 'Entendido.';

    const lowerText = (messagePrompt || '').toLowerCase();
    const amountMatch = lowerText.match(/\b(\d{1,3}(?:[.,]\d{3})*|\d+)\b/);

    if (amountMatch && (lowerText.includes('gasté') || lowerText.includes('compre') || lowerText.includes('pagué') || lowerText.includes('gasto') || audioDataBuffer)) {
      const parsedAmount = parseCurrencyAmount(amountMatch[1]);
      if (parsedAmount !== null && parsedAmount > 0) {
        const title = messagePrompt.length > 5 ? messagePrompt : 'Gasto en Telegram';
        const date = referenceIsoDate;
        const monthKey = date.slice(0, 7);
        const expenseId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        await adminDb
          .collection('users')
          .doc(userId)
          .collection('expenses')
          .doc(expenseId)
          .set({
            uid: userId,
            title: title.slice(0, 160),
            amount: parsedAmount,
            category: 'compras',
            date,
            monthKey,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });

        console.info(`[Telegram] Saved expense ${expenseId} for user ${userId} via Telegram bot.`);
        const totalSpent = expenses.reduce((acc, e) => acc + e.amount, 0) + parsedAmount;
        const available = monthlyBudget - totalSpent;

        const successReply = accountName
          ? `¡Listo, ${accountName}! Registré tu gasto de ${formatCopOrUsdCurrency(parsedAmount)} (${title}). Tu saldo disponible actual es ${formatCopOrUsdCurrency(available)}.`
          : `¡Listo! Registré tu gasto de ${formatCopOrUsdCurrency(parsedAmount)} (${title}). Tu saldo disponible actual es ${formatCopOrUsdCurrency(available)}.`;

        await sendTelegramMessage(chatId, successReply);
        chatHistoryStore.delete(chatId);
        return;
      }
    }

    session.turns.push({ role: 'user', text: messagePrompt || '[Nota de voz]' });
    session.turns.push({ role: 'assistant', text: replyText });
    chatHistoryStore.set(chatId, session);

    await sendTelegramMessage(chatId, replyText);
  } catch (err) {
    console.error('[Telegram] Error in webhook handler:', err);
    await sendTelegramMessage(
      chatId,
      'Ocurrió un error al procesar tu mensaje en Tu billetera. Inténtalo de nuevo.'
    );
  }
}
