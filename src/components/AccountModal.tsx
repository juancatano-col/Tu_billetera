import type { User } from 'firebase/auth';
import { LogOut, Trash2, User as UserIcon } from 'lucide-react';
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

  return (
    <Modal
      titleId="account-modal-title"
      title="Configuración de cuenta"
      subtitle="Administra tu sesión y la configuración de tu billetera."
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
