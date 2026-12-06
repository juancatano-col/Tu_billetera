import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BotMessageSquare,
  Check,
  FileAudio,
  ImagePlus,
  Maximize2,
  Mic,
  Minus,
  Send,
  Square,
  X,
} from 'lucide-react';
import {
  MAX_MEDIA_BYTES,
  formatCopOrUsdCurrency,
  normalizeAttachmentMimeType,
  resolveAccountDisplayName,
  type AssistantMediaKind,
} from '../utils/assistantLogic';
import { buildApiUrl } from '../utils/authHelpers';
import { CATEGORIES, type CategoryId, type Expense } from '../utils/budget';

interface PendingProposal {
  proposalId: string;
  amount: number;
  description: string;
  category: CategoryId;
  date: string;
  displayDateEs: string;
  monthKey: string;
  viability: {
    status: 'viable' | 'exceeds_budget' | 'worsens_negative';
    purchaseAmount: number;
    budget: number;
    spent: number;
    currentAvailable: number;
    projectedAvailable: number;
    excessAmount: number;
    requiresExplicitConfirmation: boolean;
  };
  needsYearConfirmation: boolean;
  needsOverBudgetConfirmation: boolean;
}

interface PendingAttachment {
  kind: AssistantMediaKind;
  mimeType: string;
  dataBase64: string;
  fileName: string;
  previewUrl: string;
  durationSec?: number;
}

interface MessageMediaPreview {
  kind: AssistantMediaKind;
  fileName: string;
  previewUrl: string;
  durationSec?: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
  mediaPreview?: MessageMediaPreview;
  transcript?: string | null;
}

interface AssistantPanelProps {
  user: User;
  profileDisplayName: string;
  selectedMonthKey: string;
  onExpenseRegistered: (expense: Expense) => void;
}

const EXTENSION_MIME_FALLBACK: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  mp3: 'audio/mp3',
  mpeg: 'audio/mpeg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
};

function inferMimeFromFile(kind: AssistantMediaKind, file: File): string | null {
  if (file.type) {
    const normalized = normalizeAttachmentMimeType(kind, file.type);
    if (normalized) return normalized;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const fallback = EXTENSION_MIME_FALLBACK[ext];
  return fallback ? normalizeAttachmentMimeType(kind, fallback) : null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx >= 0) {
        resolve(result.slice(commaIdx + 1));
      } else {
        reject(new Error('No fue posible leer el archivo adjunto.'));
      }
    };
    reader.onerror = () => reject(new Error('Error al procesar el archivo adjunto.'));
    reader.readAsDataURL(blob);
  });
}

async function resizeImageIfNeeded(
  file: File,
  normalizedMime: string
): Promise<{ mimeType: string; blob: Blob }> {
  const canUseCanvas =
    normalizedMime === 'image/jpeg' ||
    normalizedMime === 'image/png' ||
    normalizedMime === 'image/webp';

  if (!canUseCanvas || file.size <= 1_200_000) {
    return { mimeType: normalizedMime, blob: file };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ mimeType: normalizedMime, blob: file });
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob(
        (outBlob) => {
          if (outBlob && outBlob.size < file.size) {
            resolve({ mimeType: 'image/jpeg', blob: outBlob });
          } else {
            resolve({ mimeType: normalizedMime, blob: file });
          }
        },
        'image/jpeg',
        0.88
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ mimeType: normalizedMime, blob: file });
    };
    img.src = objectUrl;
  });
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function pickSupportedAudioRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function createInitialGreeting(accountName: string | null): ChatMessage {
  const greetingPrefix = accountName ? `Hola, ${accountName}.` : 'Hola.';
  return {
    id: 'assistant-welcome',
    role: 'assistant',
    text: `${greetingPrefix} Soy el asistente financiero de Tu billetera. Puedes escribirme, subir la foto de un recibo o grabar una nota de voz para registrar gastos, consultar tu saldo disponible o evaluar una compra.`,
  };
}

export function AssistantPanel({
  user,
  profileDisplayName,
  selectedMonthKey,
  onExpenseRegistered,
}: AssistantPanelProps) {
  const accountName = resolveAccountDisplayName(profileDisplayName, user.displayName);

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createInitialGreeting(accountName),
  ]);
  const [pendingProposal, setPendingProposal] = useState<PendingProposal | null>(null);
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingAttachment | null>(null);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendingStage, setSendingStage] = useState<'text' | 'image' | 'audio'>('text');
  const [isConfirmingAction, setIsConfirmingAction] = useState(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingCancelRef = useRef(false);
  const recordingDurationRef = useRef(0);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const trackObjectUrl = (url: string) => {
    objectUrlsRef.current.add(url);
    return url;
  };

  const revokeAllTrackedUrls = () => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current.clear();
  };

  const stopActiveRecordingStream = () => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  const resetEphemeralSession = () => {
    recordingCancelRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    stopActiveRecordingStream();
    setIsRecording(false);
    setRecordingSeconds(0);
    setPendingAttachment(null);
    setAttachmentNotice(null);
    setPendingProposal(null);
    setInputText('');
    setMessages([createInitialGreeting(accountName)]);
    revokeAllTrackedUrls();
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      recordingCancelRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopActiveRecordingStream();
      revokeAllTrackedUrls();
    };
  }, []);

  // Reset ephemeral session conversation if authenticated user changes
  useEffect(() => {
    setIsOpen(false);
    setIsMinimized(false);
    resetEphemeralSession();
  }, [user.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recording timer & 90s safety limit
  useEffect(() => {
    if (!isRecording) return;
    recordingDurationRef.current = 0;
    const timer = window.setInterval(() => {
      setRecordingSeconds((prev) => {
        const next = prev + 1;
        recordingDurationRef.current = next;
        if (next >= 90 && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, pendingProposal, pendingAttachment, isOpen, isMinimized]);

  useEffect(() => {
    if (isOpen && !isMinimized && !isRecording) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen, isMinimized, isRecording]);

  const handleOpen = () => {
    resetEphemeralSession();
    setIsMinimized(false);
    setIsOpen(true);
  };

  // Closing the panel completely discards ephemeral session history & media URLs
  const handleClose = () => {
    setIsOpen(false);
    setIsMinimized(false);
    resetEphemeralSession();
  };

  const handleClearPendingAttachment = () => {
    if (pendingAttachment) {
      // Only revoke if not already referenced in a sent chat message
      const usedInHistory = messages.some(
        (m) => m.mediaPreview?.previewUrl === pendingAttachment.previewUrl
      );
      if (!usedInHistory) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
        objectUrlsRef.current.delete(pendingAttachment.previewUrl);
      }
    }
    setPendingAttachment(null);
    setAttachmentNotice(null);
  };

  const handleImageFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachmentNotice(null);
    const detectedMime = inferMimeFromFile('image', file);
    if (!detectedMime) {
      setAttachmentNotice(
        'Formato de imagen no compatible. Usa JPG, PNG, WebP o HEIC.'
      );
      return;
    }

    try {
      const processed = await resizeImageIfNeeded(file, detectedMime);
      if (processed.blob.size > MAX_MEDIA_BYTES) {
        setAttachmentNotice('La imagen supera el máximo permitido (6 MB).');
        return;
      }
      const dataBase64 = await blobToBase64(processed.blob);
      const previewUrl = trackObjectUrl(URL.createObjectURL(processed.blob));

      if (pendingAttachment) {
        handleClearPendingAttachment();
      }

      setPendingAttachment({
        kind: 'image',
        mimeType: processed.mimeType,
        dataBase64,
        fileName: file.name || 'comprobante.jpg',
        previewUrl,
      });
    } catch {
      setAttachmentNotice('No pudimos cargar la imagen seleccionada.');
    }
  };

  const handleAudioFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachmentNotice(null);
    const detectedMime = inferMimeFromFile('audio', file);
    if (!detectedMime) {
      setAttachmentNotice(
        'Formato de audio no compatible. Usa MP3, WAV, WebM, OGG, M4A o AAC.'
      );
      return;
    }

    if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
      setAttachmentNotice('El archivo de audio debe pesar menos de 6 MB.');
      return;
    }

    try {
      const dataBase64 = await blobToBase64(file);
      const previewUrl = trackObjectUrl(URL.createObjectURL(file));

      if (pendingAttachment) {
        handleClearPendingAttachment();
      }

      setPendingAttachment({
        kind: 'audio',
        mimeType: detectedMime,
        dataBase64,
        fileName: file.name || 'nota-de-voz',
        previewUrl,
      });
    } catch {
      setAttachmentNotice('No pudimos procesar el archivo de audio.');
    }
  };

  const handleStartRecording = async () => {
    if (isRecording || isSending || isConfirmingAction) return;
    setAttachmentNotice(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setAttachmentNotice(
        'Tu navegador no permite grabar audio aquí. Puedes cargar un archivo de audio.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordingChunksRef.current = [];
      recordingCancelRef.current = false;

      const preferredMime = pickSupportedAudioRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopActiveRecordingStream();
        mediaRecorderRef.current = null;
        setIsRecording(false);
        const durationSec = recordingDurationRef.current;
        setRecordingSeconds(0);

        if (recordingCancelRef.current) {
          recordingChunksRef.current = [];
          return;
        }

        const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
        const normalizedMime = normalizeAttachmentMimeType('audio', rawMime) || 'audio/webm';
        const audioBlob = new Blob(recordingChunksRef.current, { type: rawMime });
        recordingChunksRef.current = [];

        if (audioBlob.size <= 0) {
          setAttachmentNotice('No se grabó audio. Inténtalo nuevamente.');
          return;
        }
        if (audioBlob.size > MAX_MEDIA_BYTES) {
          setAttachmentNotice('La nota de voz supera el máximo permitido (6 MB).');
          return;
        }

        try {
          const dataBase64 = await blobToBase64(audioBlob);
          const previewUrl = trackObjectUrl(URL.createObjectURL(audioBlob));
          if (pendingAttachment) {
            handleClearPendingAttachment();
          }
          setPendingAttachment({
            kind: 'audio',
            mimeType: normalizedMime,
            dataBase64,
            fileName: 'Nota de voz',
            previewUrl,
            durationSec: Math.max(1, durationSec),
          });
        } catch {
          setAttachmentNotice('No pudimos preparar el audio grabado.');
        }
      };

      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start();
    } catch {
      stopActiveRecordingStream();
      setIsRecording(false);
      setAttachmentNotice(
        'No pudimos acceder al micrófono. Revisa los permisos o carga un archivo de audio.'
      );
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      recordingCancelRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const handleCancelRecording = () => {
    recordingCancelRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopActiveRecordingStream();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    const attachmentToSend = pendingAttachment;

    if ((!trimmed && !attachmentToSend) || isSending || isConfirmingAction || isRecording) {
      return;
    }

    const fallbackUserLabel =
      attachmentToSend?.kind === 'image'
        ? 'Imagen adjunta'
        : attachmentToSend?.kind === 'audio'
          ? 'Nota de voz enviada'
          : '';

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed || fallbackUserLabel,
      mediaPreview: attachmentToSend
        ? {
            kind: attachmentToSend.kind,
            fileName: attachmentToSend.fileName,
            previewUrl: attachmentToSend.previewUrl,
            durationSec: attachmentToSend.durationSec,
          }
        : undefined,
    };

    const nextHistory = messages
      .filter((m) => m.id !== 'assistant-welcome' && !m.isError)
      .slice(-14)
      .map((m) => ({
        role: m.role,
        text: m.transcript
          ? `${m.text}\n[Transcripción previa: "${m.transcript}"]`
          : m.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setPendingAttachment(null);
    setAttachmentNotice(null);
    setSendingStage(attachmentToSend?.kind ?? 'text');
    setIsSending(true);

    try {
      const idToken = await user.getIdToken();
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Bogota';

      const apiChatUrl = buildApiUrl('/api/chat', {
        envApiBaseUrl: import.meta.env.VITE_API_BASE_URL,
        hostname: typeof window !== 'undefined' ? window.location.hostname : '',
      });
      const response = await fetch(apiChatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'chat',
          message: trimmed,
          history: nextHistory,
          selectedMonthKey,
          timeZone,
          activeProposalId: pendingProposal?.proposalId ?? null,
          media: attachmentToSend
            ? {
                kind: attachmentToSend.kind,
                mimeType: attachmentToSend.mimeType,
                dataBase64: attachmentToSend.dataBase64,
                fileName: attachmentToSend.fileName,
              }
            : null,
        }),
      });

      const payload = (await response.json()) as {
        reply?: string;
        error?: string;
        pendingProposal?: PendingProposal | null;
        registeredExpense?: Expense | null;
        transcript?: string | null;
      };

      if (!response.ok) {
        throw new Error(payload.error || 'No pudimos consultar al asistente.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: payload.reply || 'Listo.',
          transcript: payload.transcript ?? null,
        },
      ]);

      setPendingProposal(payload.pendingProposal ?? null);

      if (payload.registeredExpense) {
        onExpenseRegistered(payload.registeredExpense);
      }
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          isError: true,
          text:
            error instanceof TypeError
              ? 'No pudimos conectar con el servidor del asistente. Verifica tu conexión o intenta de nuevo.'
              : error instanceof Error
                ? error.message
                : 'No fue posible consultar la información en este momento.',
        },
      ]);
    } finally {
      setIsSending(false);
      setSendingStage('text');
    }
  };

  const handleConfirmProposal = async () => {
    if (!pendingProposal || isConfirmingAction || isSending) return;
    setIsConfirmingAction(true);

    try {
      const idToken = await user.getIdToken();
      const apiChatUrl = buildApiUrl('/api/chat', {
        envApiBaseUrl: import.meta.env.VITE_API_BASE_URL,
        hostname: typeof window !== 'undefined' ? window.location.hostname : '',
      });
      const response = await fetch(apiChatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'confirm',
          proposalId: pendingProposal.proposalId,
          explicitOverBudgetConfirmed: pendingProposal.needsOverBudgetConfirmation,
        }),
      });

      const payload = (await response.json()) as {
        saved?: boolean;
        reply?: string;
        error?: string;
        expense?: Expense;
        pendingProposal?: PendingProposal | null;
      };

      if (!response.ok) {
        throw new Error(payload.error || 'No fue posible guardar el movimiento.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: payload.reply || 'Movimiento registrado correctamente.',
        },
      ]);

      if (payload.saved && payload.expense) {
        setPendingProposal(null);
        onExpenseRegistered(payload.expense);
      } else {
        setPendingProposal(payload.pendingProposal ?? null);
      }
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          isError: true,
          text:
            error instanceof TypeError
              ? 'No pudimos conectar con el servidor para guardar el gasto. Verifica tu conexión o intenta de nuevo.'
              : error instanceof Error
                ? error.message
                : 'No fue posible guardar el gasto.',
        },
      ]);
    } finally {
      setIsConfirmingAction(false);
    }
  };

  const handleCancelProposal = async () => {
    if (!pendingProposal || isConfirmingAction) return;
    const cancelledId = pendingProposal.proposalId;
    setPendingProposal(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-cancel-${Date.now()}`,
        role: 'assistant',
        text: 'De acuerdo, cancelé el registro y no se guardó ningún movimiento.',
      },
    ]);

    try {
      const idToken = await user.getIdToken();
      const apiChatUrl = buildApiUrl('/api/chat', {
        envApiBaseUrl: import.meta.env.VITE_API_BASE_URL,
        hostname: typeof window !== 'undefined' ? window.location.hostname : '',
      });
      await fetch(apiChatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'cancel',
          proposalId: cancelledId,
        }),
      });
    } catch {
      // Ignore cleanup failures
    }
  };

  if (!isOpen) {
    return (
      <div className="fixed bottom-4 right-4 z-40 sm:bottom-6 sm:right-6">
        <button
          type="button"
          onClick={handleOpen}
          data-testid="assistant-launcher-button"
          aria-label="Abrir ASISTENTE financiero"
          className="group inline-flex items-center gap-2.5 rounded-2xl border border-indigo-400/35 bg-[#111827] px-4 py-3 text-xs font-bold tracking-wide text-white shadow-[0_12px_30px_rgba(15,23,42,0.28)] transition-all hover:-translate-y-0.5 hover:border-[#2B62F6] hover:bg-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B62F6] dark:border-indigo-500/40 dark:bg-[#111827] dark:hover:border-blue-400 sm:px-5 sm:py-3 sm:text-sm"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-[#2B62F6] via-[#6366F1] to-[#16A34A] text-white shadow-xs">
            <BotMessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>ASISTENTE</span>
        </button>
      </div>
    );
  }

  if (isMinimized) {
    return (
      <div
        data-testid="assistant-minimized-bar"
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-[0_14px_34px_rgba(15,23,42,0.18)] dark:border-slate-700 dark:bg-[#111827] dark:shadow-[0_18px_42px_rgba(0,0,0,0.65)] sm:bottom-6 sm:right-6"
      >
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          data-testid="assistant-restore-button"
          className="inline-flex items-center gap-2 text-left text-xs font-bold tracking-wide text-slate-900 hover:text-[#2B62F6] dark:text-slate-100 dark:hover:text-blue-400 sm:text-sm"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#2B62F6] via-[#6366F1] to-[#16A34A] text-white">
            <BotMessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>ASISTENTE</span>
          <Maximize2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar asistente"
          data-testid="assistant-close-button"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const loadingText =
    sendingStage === 'image'
      ? 'Analizando imagen...'
      : sendingStage === 'audio'
        ? 'Transcribiendo audio...'
        : 'Consultando tus datos...';

  return (
    <aside
      aria-label="Asistente financiero de Tu billetera"
      data-testid="assistant-panel"
      className="fixed bottom-4 right-4 z-40 flex max-h-[min(580px,calc(100vh-5.5rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_22px_55px_rgba(15,23,42,0.22)] dark:border-slate-700/90 dark:bg-[#111827] dark:shadow-[0_24px_65px_rgba(0,0,0,0.7)] sm:bottom-6 sm:right-6 sm:w-[410px]"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-[#0F172A] px-4 py-3 text-white dark:border-slate-800 dark:bg-[#0B1120]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2B62F6] via-[#6366F1] to-[#16A34A] text-white">
            <BotMessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold tracking-wide text-white">
              ASISTENTE
            </p>
            <p className="truncate text-[11px] font-medium text-slate-300">
              {accountName ? `Cuenta: ${accountName}` : 'Sesión privada en tu cuenta'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            aria-label="Minimizar asistente"
            data-testid="assistant-minimize-button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#2B62F6]"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar asistente"
            data-testid="assistant-close-button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#2B62F6]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Ephemeral Messages Area */}
      <div
        aria-live="polite"
        data-testid="assistant-messages"
        className="flex-1 space-y-3 overflow-y-auto bg-[#F4F7FE]/60 px-4 py-4 dark:bg-[#0F172A]/80"
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                  isUser
                    ? 'rounded-br-md bg-[#2B62F6] text-white shadow-xs'
                    : msg.isError
                      ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300'
                      : 'rounded-bl-md border border-slate-200/80 bg-white text-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100'
                }`}
              >
                {msg.mediaPreview && msg.mediaPreview.kind === 'image' && (
                  <div className="mb-2 overflow-hidden rounded-xl bg-black/15">
                    <img
                      src={msg.mediaPreview.previewUrl}
                      alt={msg.mediaPreview.fileName}
                      className="max-h-40 w-full object-cover"
                    />
                  </div>
                )}

                {msg.mediaPreview && msg.mediaPreview.kind === 'audio' && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white">
                    <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{msg.mediaPreview.fileName}</span>
                    {msg.mediaPreview.durationSec !== undefined && (
                      <span className="tabular-nums opacity-90">
                        · {formatDuration(msg.mediaPreview.durationSec)}
                      </span>
                    )}
                  </div>
                )}

                {msg.transcript && (
                  <p className="mb-2 rounded-lg border border-slate-200/80 bg-[#F4F7FE]/70 px-2.5 py-1.5 text-xs italic text-slate-600 dark:border-slate-700/80 dark:bg-[#0F172A] dark:text-slate-300">
                    Audio transcrito: &laquo;{msg.transcript}&raquo;
                  </p>
                )}

                <span>{msg.text}</span>
              </div>
            </div>
          );
        })}

        {pendingProposal && (
          <div
            data-testid="assistant-pending-proposal"
            className="rounded-xl border border-indigo-200/90 bg-white p-3.5 shadow-xs dark:border-indigo-800/70 dark:bg-[#111827]"
          >
            <p className="text-xs font-bold text-[#4F46E5] dark:text-indigo-300">
              Resumen por confirmar
            </p>
            <dl className="mt-2 space-y-1 text-xs text-slate-700 dark:text-slate-300">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Monto</dt>
                <dd className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatCopOrUsdCurrency(pendingProposal.amount)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Concepto</dt>
                <dd className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {pendingProposal.description}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Categoría</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {CATEGORIES[pendingProposal.category]?.label ?? pendingProposal.category}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Fecha</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {pendingProposal.displayDateEs}
                </dd>
              </div>
            </dl>

            {pendingProposal.needsOverBudgetConfirmation && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  {pendingProposal.viability.status === 'worsens_negative'
                    ? `Tu saldo ya es negativo (${formatCopOrUsdCurrency(pendingProposal.viability.currentAvailable)}) y bajaría a ${formatCopOrUsdCurrency(pendingProposal.viability.projectedAvailable)}.`
                    : `Supera tu saldo disponible (${formatCopOrUsdCurrency(pendingProposal.viability.currentAvailable)}) por ${formatCopOrUsdCurrency(pendingProposal.viability.excessAmount)}.`}
                </span>
              </div>
            )}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={isConfirmingAction || isSending}
                onClick={() => void handleConfirmProposal()}
                data-testid="assistant-confirm-expense-button"
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                  pendingProposal.needsOverBudgetConfirmation
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-[#16A34A] hover:bg-[#15803D]'
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isConfirmingAction
                    ? 'Guardando...'
                    : pendingProposal.needsOverBudgetConfirmation
                      ? 'Confirmar de todas formas'
                      : 'Confirmar y guardar'}
                </span>
              </button>
              <button
                type="button"
                disabled={isConfirmingAction || isSending}
                onClick={() => void handleCancelProposal()}
                data-testid="assistant-cancel-expense-button"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {isSending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              {loadingText}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Attachment Preview & Inline Validation Notice */}
      {(attachmentNotice || pendingAttachment) && (
        <div className="border-t border-slate-100 bg-[#F8FAFC] px-3 py-2 dark:border-slate-800 dark:bg-[#0B1120]">
          {attachmentNotice && (
            <p
              role="alert"
              data-testid="assistant-attachment-error"
              className="text-xs font-medium text-red-600 dark:text-red-400"
            >
              {attachmentNotice}
            </p>
          )}

          {pendingAttachment && (
            <div
              data-testid="assistant-attachment-preview"
              className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#111827]"
            >
              {pendingAttachment.kind === 'image' ? (
                <div className="flex min-w-0 items-center gap-2.5">
                  <img
                    src={pendingAttachment.previewUrl}
                    alt={pendingAttachment.fileName}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {pendingAttachment.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Imagen lista para analizar
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300">
                    <FileAudio className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {pendingAttachment.fileName}
                      {pendingAttachment.durationSec !== undefined
                        ? ` (${formatDuration(pendingAttachment.durationSec)})`
                        : ''}
                    </p>
                    <audio
                      controls
                      preload="metadata"
                      src={pendingAttachment.previewUrl}
                      className="mt-1 h-7 w-full"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleClearPendingAttachment}
                aria-label="Quitar archivo adjunto"
                data-testid="assistant-remove-attachment"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        onChange={handleImageFileSelected}
        data-testid="assistant-image-file-input"
        className="hidden"
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.webm,.ogg,.m4a,.aac,.flac"
        onChange={handleAudioFileSelected}
        data-testid="assistant-audio-file-input"
        className="hidden"
      />

      {/* Input Footer */}
      <form
        onSubmit={handleSendMessage}
        className="border-t border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-[#111827]"
      >
        {isRecording ? (
          <div
            data-testid="assistant-recording-bar"
            className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/90 px-3 py-2 dark:border-red-900/60 dark:bg-red-950/40"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600 dark:bg-red-400" />
              <span>Grabando nota de voz</span>
              <span className="tabular-nums">{formatDuration(recordingSeconds)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleStopRecording}
                data-testid="assistant-stop-recording-button"
                className="inline-flex items-center gap-1 rounded-lg bg-[#2B62F6] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                <span>Detener</span>
              </button>
              <button
                type="button"
                onClick={handleCancelRecording}
                aria-label="Cancelar grabación"
                data-testid="assistant-cancel-recording-button"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-red-100 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-900/50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSending || isConfirmingAction}
              onClick={() => imageInputRef.current?.click()}
              aria-label="Subir imagen de recibo o gasto"
              title="Subir imagen"
              data-testid="assistant-upload-image-button"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FE]/70 text-slate-600 transition-colors hover:border-[#2B62F6]/40 hover:text-[#2B62F6] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:text-blue-400"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={isSending || isConfirmingAction}
              onClick={() => void handleStartRecording()}
              aria-label="Grabar nota de voz"
              title="Grabar nota de voz"
              data-testid="assistant-record-audio-button"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FE]/70 text-slate-600 transition-colors hover:border-[#6366F1]/50 hover:text-[#4F46E5] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:text-indigo-400"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={isSending || isConfirmingAction}
              onClick={() => audioInputRef.current?.click()}
              aria-label="Cargar archivo de audio"
              title="Cargar audio"
              data-testid="assistant-upload-audio-button"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FE]/70 text-slate-600 transition-colors hover:border-[#16A34A]/50 hover:text-[#16A34A] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:text-emerald-400"
            >
              <FileAudio className="h-4 w-4" aria-hidden="true" />
            </button>

            <label htmlFor="assistant-chat-input" className="sr-only">
              Escribe tu mensaje al asistente
            </label>
            <input
              ref={inputRef}
              id="assistant-chat-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                pendingAttachment
                  ? 'Agrega un comentario opcional...'
                  : 'Escribe, sube foto o audio'
              }
              maxLength={600}
              disabled={isSending || isConfirmingAction}
              data-testid="assistant-input"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-[#F4F7FE]/50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2B62F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={
                (!inputText.trim() && !pendingAttachment) ||
                isSending ||
                isConfirmingAction
              }
              data-testid="assistant-send-button"
              aria-label="Enviar mensaje"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2B62F6] px-3 text-xs font-semibold text-white shadow-[0_4px_12px_rgba(43,98,246,0.24)] transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-[#2B62F6] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </div>
        )}
      </form>
    </aside>
  );
}
