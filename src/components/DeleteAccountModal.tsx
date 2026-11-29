import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { mapFirebaseAuthError } from '../utils/authHelpers';
import { Modal } from './Modal';

interface DeleteAccountModalProps {
  user: User;
  expenseCount: number;
  onCancel: () => void;
  onConfirmDeleteAccount: (passwordForReauth?: string) => Promise<void>;
}

const CONFIRM_WORD = 'ELIMINAR';

export function DeleteAccountModal({
  user,
  expenseCount,
  onCancel,
  onConfirmDeleteAccount,
}: DeleteAccountModalProps) {
  const usesPassword = user.providerData.some((p) => p.providerId === 'password');
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (confirmText.trim().toUpperCase() !== CONFIRM_WORD) {
      setError(`Escribe ${CONFIRM_WORD} para confirmar que deseas eliminar tu cuenta y todos tus datos.`);
      return;
    }

    if (usesPassword && !password) {
      setError('Ingresa tu contraseña actual para confirmar la eliminación definitiva.');
      return;
    }

    setIsDeleting(true);
    try {
      await onConfirmDeleteAccount(usesPassword ? password : undefined);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('La contraseña ingresada es incorrecta.');
      } else if (code) {
        setError(mapFirebaseAuthError(code).message);
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'No pudimos eliminar la cuenta en este momento. Intenta de nuevo.'
        );
      }
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      titleId="delete-account-modal-title"
      title="¿Eliminar tu cuenta?"
      subtitle="Esta acción es irreversible. Se eliminará tu cuenta y todos tus datos."
      maxWidthClass="max-w-md"
      role="alertdialog"
      onClose={isDeleting ? () => {} : onCancel}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="delete-account-modal"
        className="space-y-5"
      >
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/80 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
          <div className="space-y-1.5">
            <p className="font-bold">
              Esta acción es irreversible. Se eliminará tu cuenta y todos tus datos:
            </p>
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-red-800 dark:text-red-300">
              <li>
                {expenseCount === 1
                  ? 'Todos tus gastos en Firestore (1 movimiento).'
                  : `Todos tus gastos en Firestore (${expenseCount} movimientos).`}
              </li>
              <li>Toda la configuración y presupuestos mensuales de tu cuenta.</li>
              <li>
                Tu cuenta de autenticación ({user.email ?? 'usuario actual'}): no podrás volver a iniciar sesión con ella a menos que crees una cuenta nueva desde cero.
              </li>
            </ul>
          </div>
        </div>

        <div>
          <label
            htmlFor="delete-account-confirm-word"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Escribe <span className="font-mono font-bold">{CONFIRM_WORD}</span> para confirmar
          </label>
          <input
            id="delete-account-confirm-word"
            type="text"
            autoComplete="off"
            value={confirmText}
            onChange={(e) => {
              setConfirmText(e.target.value);
              if (error) setError(null);
            }}
            placeholder={CONFIRM_WORD}
            data-testid="delete-account-confirm-input"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        {usesPassword && (
          <div>
            <label
              htmlFor="delete-account-password"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
            >
              Ingresa tu contraseña actual para confirmar
            </label>
            <input
              id="delete-account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Tu contraseña actual"
              data-testid="delete-account-password-input"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isDeleting}
            data-testid="confirm-delete-account-button"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(220,38,38,0.22)] transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{isDeleting ? 'Eliminando cuenta...' : 'Eliminar cuenta y datos'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
