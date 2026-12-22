import React from 'react';
import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';
import {
  ELECTION_STATUS_LABELS,
  SCHOOL_LOGO_URL,
  type ElectionStatus,
} from '../../types/evoting';

export function SchoolLogo({
  className = 'w-10 h-10',
  alt = 'Logo Resmi SMK IT Lampung Qur\'anic Bilingual School',
}: {
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src={SCHOOL_LOGO_URL}
      alt={alt}
      referrerPolicy="no-referrer"
      className={`${className} object-contain rounded-lg bg-white shrink-0`}
    />
  );
}

export function CandidateAvatar({
  fotoUrl,
  namaKetua,
  nomorUrut,
  className = 'w-full h-56',
}: {
  fotoUrl?: string;
  namaKetua: string;
  nomorUrut: number;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  const initials = namaKetua
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (fotoUrl && !failed) {
    return (
      <div className={`${className} relative overflow-hidden bg-slate-100`}>
        <img
          src={fotoUrl}
          alt={`Foto kandidat nomor urut ${nomorUrut} - ${namaKetua}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  const gradients = [
    'from-[#003366] via-[#074A82] to-[#0B7C82]',
    'from-[#0B7C82] via-[#065E6F] to-[#003366]',
    'from-[#002B54] via-[#003366] to-[#9A6E14]',
  ];
  const gradient = gradients[(Math.max(1, nomorUrut) - 1) % gradients.length];

  return (
    <div
      className={`${className} relative bg-gradient-to-br ${gradient} flex flex-col items-center justify-center text-white select-none`}
    >
      <div className="w-20 h-20 rounded-full border-2 border-[#C99020]/70 bg-white/10 flex items-center justify-center text-2xl font-bold tracking-wide font-display">
        {initials || nomorUrut}
      </div>
      <span className="mt-3 text-xs tracking-wide text-white/80 font-medium">
        Kandidat No. {String(nomorUrut).padStart(2, '0')}
      </span>
    </div>
  );
}

export function StatusText({ status }: { status: ElectionStatus }) {
  const styles: Record<ElectionStatus, string> = {
    draft: 'text-slate-600',
    dijadwalkan: 'text-[#0B7C82]',
    berlangsung: 'text-emerald-700',
    ditutup: 'text-[#B27B12]',
    diumumkan: 'text-[#003366]',
  };
  return (
    <span className={`text-xs font-semibold ${styles[status] || 'text-slate-600'}`}>
      {ELECTION_STATUS_LABELS[status] || status}
    </span>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
      <div className="min-w-0">
        <h2 className="text-xl sm:text-2xl font-bold text-[#003366] tracking-tight">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-[#5A6C80] max-w-2xl">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  sublabel,
  accent = 'navy',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: 'navy' | 'teal' | 'gold' | 'emerald';
}) {
  const valueColors = {
    navy: 'text-[#003366]',
    teal: 'text-[#0B7C82]',
    gold: 'text-[#A87512]',
    emerald: 'text-emerald-700',
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
      <p className="text-xs font-semibold text-[#5A6C80]">{label}</p>
      <p className={`mt-2 text-2xl sm:text-3xl font-bold tabular-nums font-display ${valueColors[accent]}`}>
        {value}
      </p>
      {sublabel && <p className="mt-1.5 text-xs text-slate-500">{sublabel}</p>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center">
      <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-[#F0F4F8] text-[#003366] flex items-center justify-center">
        {icon}
      </div>
      <h3 className="text-base font-bold text-[#003366]">{title}</h3>
      <p className="mt-1 text-sm text-[#5A6C80] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ToastBanner({
  tone,
  message,
  onClose,
}: {
  tone: 'success' | 'error' | 'info';
  message: string;
  onClose?: () => void;
}) {
  const palette = {
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    info: 'bg-[#E6F4F5] border-[#0B7C82]/25 text-[#084D51]',
  }[tone];

  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info;

  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-lg border text-sm ${palette}`}>
      <Icon className="w-4 h-4 mt-0.5 shrink-0" />
      <p className="flex-1 leading-relaxed">{message}</p>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="text-current/70 hover:text-current cursor-pointer shrink-0"
          aria-label="Tutup pesan"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#001D3A]/60 backdrop-blur-[2px]">
      <div
        className={`w-full ${maxWidth} bg-white rounded-xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 id="modal-title" className="text-lg font-bold text-[#003366]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`px-4 py-2 text-sm font-semibold text-white rounded-lg cursor-pointer disabled:opacity-60 ${
            danger
              ? 'bg-red-600 hover:bg-red-700'
              : 'bg-[#003366] hover:bg-[#002347]'
          }`}
        >
          {loading ? 'Memproses...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
