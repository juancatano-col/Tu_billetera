import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, LogOut, Send, Trash2, Unlink, User as UserIcon } from 'lucide-react';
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
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function fetchStatus() {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/telegram/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (mounted) setTelegramStatus(data);
        }
      } catch {
        // Ignore network errors
      }
    }
    void fetchStatus();
    return () => {
      mounted = false;
    };
  }, [user]);

  async function handleGenerateCode() {
    setLoadingTelegram(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/telegram/generate-code', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setLinkingCode(data.code);
      }
    } catch {
      // ignore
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

  return (
    <Modal
      titleId="account-modal-title"
      title="Configuración de cuenta"
      subtitle="Administra tu sesión, asistente de Telegram y preferencias."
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
              <button
                type="button"
                disabled={loadingTelegram}
                onClick={() => void handleGenerateCode()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-sky-500"
              >
                <span>Generar código de vinculación</span>
              </button>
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
