import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { Check, Copy, LogOut, Send, Trash2, Unlink, User as UserIcon } from 'lucide-react';
import { db } from '../firebase';
import { normalizeDisplayName } from '../utils/authHelpers';
import { Modal } from './Modal';

interface AccountModalProps {
  user: User;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onRequestDeleteAccount: () => void;
}

export function AccountModal({
  user,
  onClose,
  onSignOut,
  onRequestDeleteAccount,
}: AccountModalProps) {
  const displayName = normalizeDisplayName(user.displayName, user.email);
  const usesGoogle = user.providerData.some((p) => p.providerId === 'google.com');
  const usesPassword = user.providerData.some((p) => p.providerId === 'password');
  const providerSummary = [usesGoogle && 'Google', usesPassword && 'Correo y contraseña']
    .filter(Boolean)
    .join(' · ');

  const [telegramStatus, setTelegramStatus] = useState<{ linked: boolean; chatId?: string } | null>(null);
  const [linkingCode, setLinkingCode] = useState<string | null>(null);
  const [loadingTelegram, setLoadingTelegram] = useState(false);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [activationCodeInput, setActivationCodeInput] = useState('');
  const [activationMessage, setActivationMessage] = useState<string | null>(null);
  const [activationSuccess, setActivationSuccess] = useState(false);
  const [loadingActivation, setLoadingActivation] = useState(false);

  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCodesList, setAdminCodesList] = useState<string[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function fetchStatusAndAdmin() {
      try {
        const token = await user.getIdToken();
        const [statusRes, adminRes] = await Promise.all([
          fetch('/api/telegram/status', { headers: { Authorization: `Bearer ${token}` } }),
          fetch('/api/admin/status', { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (statusRes.ok) {
          const data = await statusRes.json();
          if (mounted) setTelegramStatus(data);
        }
        if (adminRes.ok) {
          const adminData = await adminRes.json();
          if (mounted) setIsAdmin(Boolean(adminData.isAdmin));
        }
      } catch {
        // ignore
      }
    }
    void fetchStatusAndAdmin();
    return () => {
      mounted = false;
    };
  }, [user]);

  async function handleGenerateCode() {
    setLoadingTelegram(true);
    setTelegramError(null);
    try {
      const code = 'TB' + Math.random().toString(36).slice(2, 6).toUpperCase();
      const expiresAt = Date.now() + 15 * 60 * 1000;
      await setDoc(doc(db, 'telegramLinkCodes', code), {
        code,
        userId: user.uid,
        expiresAt,
        used: false,
      });
      setLinkingCode(code);
    } catch (err) {
      console.error('Client-side code generation failed:', err);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/telegram/generate-code', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setLinkingCode(data.code);
        } else {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Error al generar código en el servidor.');
        }
      } catch (innerErr: any) {
        setTelegramError(
          innerErr?.message?.includes('PERMISSION_DENIED') || innerErr?.message?.includes('Missing or insufficient')
            ? 'Permiso denegado. Otorga el rol "Usuario de Datastore" (roles/datastore.user) a la cuenta de servicio en IAM de Google Cloud.'
            : 'No se pudo generar el código. Verifica los permisos de Firestore.'
        );
      }
    } finally {
      setLoadingTelegram(false);
    }
  }

  async function handleUnlink() {
    setLoadingTelegram(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/telegram/unlink', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setTelegramStatus({ linked: false });
        setLinkingCode(null);
      }
    } catch {
      // ignore
    } finally {
      setLoadingTelegram(false);
    }
  }

  function handleCopyCommand() {
    if (!linkingCode) return;
    const command = `/vincular ${linkingCode}`;
    void navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  async function handleRedeemCode(e: React.FormEvent) {
    e.preventDefault();
    if (!activationCodeInput.trim()) return;
    setLoadingActivation(true);
    setActivationMessage(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/activate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: activationCodeInput.trim() }),
      });
      const data = await res.json();
      setActivationSuccess(Boolean(data.success));
      setActivationMessage(data.message || (data.success ? '¡Cuenta activada con éxito!' : 'Código inválido o ya usado.'));
      if (data.success) {
        setActivationCodeInput('');
      }
    } catch {
      setActivationSuccess(false);
      setActivationMessage('Error al procesar el código de activación.');
    } finally {
      setLoadingActivation(false);
    }
  }

  async function handleGenerateAdminCodes() {
    setLoadingAdmin(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/generate-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ count: 3 }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.codes)) {
        setAdminCodesList(data.codes);
      }
    } catch {
      // ignore
    } finally {
      setLoadingAdmin(false);
    }
  }

  return (
    <Modal
      titleId="account-modal-title"
      title="Configuración de cuenta"
      subtitle="Administra tu sesión, asistente, activación y preferencias."
      maxWidthClass="max-w-md"
      onClose={onClose}
    >
      <div data-testid="account-modal" className="space-y-6">
        <div className="flex items-center gap-3.5 rounded-xl border border-slate-200/80 bg-[#F4F7FE]/70 p-4 dark:border-slate-800 dark:bg-[#0F172A]">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2B62F6] text-white">
            <UserIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {displayName}
            </p>
            {user.email && (
              <p className="truncate text-sm text-slate-600 dark:text-slate-300">
                {user.email}
              </p>
            )}
            {providerSummary && (
              <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                Acceso con {providerSummary}
              </p>
            )}
          </div>
        </div>

        {/* Activation Code Section */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Activación de Asistente IA
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Ingresa tu código de activación para desbloquear el uso ilimitado del Asistente IA.
          </p>
          <form onSubmit={handleRedeemCode} className="mt-3 space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={activationCodeInput}
                onChange={(e) => setActivationCodeInput(e.target.value)}
                placeholder="Ej. TUBIL-XYZ123"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={loadingActivation || !activationCodeInput.trim()}
                className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {loadingActivation ? 'Canjeando...' : 'Canjear'}
              </button>
            </div>
            {activationMessage && (
              <p
                className={`rounded-lg p-2.5 text-xs font-medium ${
                  activationSuccess
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                }`}
              >
                {activationMessage}
              </p>
            )}
          </form>
        </div>

        {/* Admin Panel (if admin) */}
        {isAdmin && (
          <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4 dark:border-purple-900/60 dark:bg-purple-950/30">
            <p className="text-sm font-bold text-purple-900 dark:text-purple-200">
              Panel de Administrador
            </p>
            <p className="mt-0.5 text-xs text-purple-700 dark:text-purple-300">
              Genera códigos únicos de activación de un solo uso para cuentas.
            </p>
            <button
              type="button"
              disabled={loadingAdmin}
              onClick={() => void handleGenerateAdminCodes()}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-purple-700 disabled:opacity-50"
            >
              <span>{loadingAdmin ? 'Generando...' : 'Generar 3 códigos nuevos'}</span>
            </button>
            {adminCodesList.length > 0 && (
              <div className="mt-3 space-y-1.5 rounded-lg bg-white p-3 shadow-sm dark:bg-slate-900">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Códigos generados:
                </p>
                {adminCodesList.map((c) => (
                  <div key={c} className="flex items-center justify-between rounded bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                    <span>{c}</span>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(c)}
                      className="text-[10px] font-semibold text-purple-600 hover:text-purple-700 dark:text-purple-400"
                    >
                      Copiar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Telegram Integration Section */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900/60 dark:bg-sky-950/30">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500 text-white">
              <Send className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Asistente de Telegram
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {telegramStatus?.linked
                  ? 'Tu cuenta está conectada con Telegram.'
                  : 'Registra tus gastos por texto o nota de voz en Telegram.'}
              </p>
            </div>
          </div>

          <div className="mt-3">
            {telegramStatus?.linked ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-lg bg-white/80 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-slate-900 dark:text-emerald-300">
                  <span>Vinculado correctamente</span>
                  <button
                    type="button"
                    disabled={loadingTelegram}
                    onClick={() => void handleUnlink()}
                    className="inline-flex items-center gap-1 font-semibold text-red-600 hover:text-red-700 dark:text-red-400"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    <span>Desvincular</span>
                  </button>
                </div>
              </div>
            ) : linkingCode ? (
              <div className="space-y-2.5 rounded-lg bg-white p-3 shadow-sm dark:bg-slate-900">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Envía este comando a nuestro bot de Telegram:
                </p>
                <div className="flex items-center justify-between rounded-md bg-slate-100 px-3 py-2 font-mono text-xs font-bold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                  <span>/vincular {linkingCode}</span>
                  <button
                    type="button"
                    onClick={handleCopyCommand}
                    className="inline-flex items-center gap-1 rounded bg-[#2B62F6] px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copied ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  El código caduca en 15 minutos.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {telegramError && (
                  <p className="rounded-lg bg-red-100 p-2.5 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                    {telegramError}
                  </p>
                )}
                <button
                  type="button"
                  disabled={loadingTelegram}
                  onClick={() => void handleGenerateCode()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-50"
                >
                  <span>{loadingTelegram ? 'Generando...' : 'Generar código de vinculación'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onSignOut()}
          data-testid="sign-out-button"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2B62F6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Cerrar sesión</span>
        </button>

        <div className="border-t border-slate-200/80 pt-5 dark:border-slate-800">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Zona de peligro
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Elimina permanentemente tu cuenta de autenticación, tu configuración, presupuestos y todos tus gastos guardados.
          </p>
          <button
            type="button"
            onClick={onRequestDeleteAccount}
            data-testid="open-delete-account-button"
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/80 px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-600 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Eliminar cuenta</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
