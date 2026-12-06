import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.ts';

const PAYMENT_MONTO = '$20,000 COP';
const PAYMENT_CUENTA = 'Nequi / Bancolombia # 3001234567';
const PAYMENT_CORREO = 'soporte@tubilletera.app';

export const MONETIZATION_BLOCK_MESSAGE = `Llegaste al límite gratuito del Asistente. Para continuar usando Tu billetera con IA, realiza el pago de ${PAYMENT_MONTO} a ${PAYMENT_CUENTA} y envía el comprobante a ${PAYMENT_CORREO}. Cuando confirmemos el pago, recibirás un código de activación.`;

export const TELEGRAM_MONETIZATION_BLOCK_MESSAGE = `Has alcanzado el límite gratuito de 5 consultas del Asistente. Para seguir usando IA, realiza el pago de ${PAYMENT_MONTO} a ${PAYMENT_CUENTA} y envía el comprobante a ${PAYMENT_CORREO}. Cuando confirmemos el pago, abre Tu billetera en la web para ingresar tu código de activación.`;

export async function checkAndIncrementAiUsage(userId: string): Promise<{
  allowed: boolean;
  message?: string;
  usageCount: number;
  aiActivated: boolean;
}> {
  const userRef = adminDb.collection('users').doc(userId);
  const userSnap = await userRef.get();

  let aiUsageCount = 0;
  let aiActivated = false;

  if (userSnap.exists) {
    const data = userSnap.data()!;
    aiUsageCount = Number(data.aiUsageCount ?? 0);
    aiActivated = Boolean(data.aiActivated);
  }

  if (!aiActivated && aiUsageCount >= 5) {
    return {
      allowed: false,
      message: MONETIZATION_BLOCK_MESSAGE,
      usageCount: aiUsageCount,
      aiActivated: false,
    };
  }

  // Increment usage count for a real AI request
  const newUsageCount = aiUsageCount + 1;
  await userRef.set(
    {
      aiUsageCount: newUsageCount,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return {
    allowed: true,
    usageCount: newUsageCount,
    aiActivated,
  };
}

export async function redeemActivationCode(params: {
  userId: string;
  code: string;
}): Promise<{ success: boolean; message: string }> {
  const { userId, code: rawCode } = params;
  const code = rawCode.trim().toUpperCase();

  if (!code) {
    return { success: false, message: 'Por favor ingresa un código de activación válido.' };
  }

  const codeRef = adminDb.collection('activationCodes').doc(code);
  const userRef = adminDb.collection('users').doc(userId);

  try {
    const result = await adminDb.runTransaction(async (transaction) => {
      const codeSnap = await transaction.get(codeRef);
      if (!codeSnap.exists) {
        return { success: false, message: 'El código de activación ingresado no existe.' };
      }

      const codeData = codeSnap.data()!;
      if (codeData.used) {
        return { success: false, message: 'Este código de activación ya fue utilizado anteriormente.' };
      }

      transaction.update(codeRef, {
        used: true,
        usedByUserId: userId,
        usedAt: new Date().toISOString(),
      });

      transaction.set(
        userRef,
        {
          aiActivated: true,
          activatedAt: new Date().toISOString(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { success: true, message: '¡Cuenta activada con éxito! Ya puedes usar el Asistente IA sin límites.' };
    });

    return result;
  } catch (err) {
    console.error('[Monetization] Error redeeming activation code:', err);
    return { success: false, message: 'No fue posible validar el código en este momento. Inténtalo de nuevo.' };
  }
}

export async function generateActivationCodes(params: {
  adminEmail: string;
  count?: number;
}): Promise<{ success: boolean; codes?: string[]; message?: string }> {
  const { adminEmail, count = 1 } = params;
  const configuredAdminEmail = process.env.ADMIN_EMAIL || '';

  if (!configuredAdminEmail || adminEmail.toLowerCase() !== configuredAdminEmail.toLowerCase()) {
    return { success: false, message: 'No tienes permisos de administrador para generar códigos.' };
  }

  const generatedCodes: string[] = [];
  const batch = adminDb.batch();

  const safeCount = Math.max(1, Math.min(20, count));
  for (let i = 0; i < safeCount; i += 1) {
    const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
    const code = `TUBIL-${randomPart}`;
    generatedCodes.push(code);

    const codeRef = adminDb.collection('activationCodes').doc(code);
    batch.set(codeRef, {
      code,
      used: false,
      usedByUserId: null,
      usedAt: null,
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();
  console.info(`[Monetization] Generated ${safeCount} activation codes by admin ${adminEmail}`);
  return { success: true, codes: generatedCodes };
}
