"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type {
  OrgRole,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from "./types";

/* -------------------------------------------------------------------------- */
/*                                 Brand Mark                                 */
/* -------------------------------------------------------------------------- */

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#FACC15]/40 bg-[#FACC15] text-[#09090B] shadow-[0_0_20px_rgba(250,204,21,0.22)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" strokeLinejoin="round" />
          <path d="M8.5 12.2 11 14.5l4.8-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-bold tracking-tight text-zinc-100">
              CCMM
            </span>
            <span className="rounded bg-[#FACC15]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#FACC15] border border-[#FACC15]/30">
              KAS
            </span>
          </div>
          <p className="truncate font-mono text-[10px] uppercase tracking-widest text-zinc-500">
            Ledger Manager
          </p>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                    Card                                    */
/* -------------------------------------------------------------------------- */

export function Card({
  className,
  glow = false,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { glow?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#242429] bg-[#111114]",
        glow && "border-[#FACC15]/30 shadow-[0_0_32px_rgba(250,204,21,0.06)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Button                                   */
/* -------------------------------------------------------------------------- */

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg" | "icon";
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
        variant === "primary" &&
          "bg-[#FACC15] text-[#09090B] font-semibold hover:bg-[#FDE047] shadow-[0_0_18px_rgba(250,204,21,0.18)]",
        variant === "secondary" &&
          "border border-[#242429] bg-[#18181C] text-zinc-100 hover:border-[#32323A] hover:bg-[#202026]",
        variant === "outline" &&
          "border border-[#242429] bg-transparent text-zinc-200 hover:border-[#FACC15]/50 hover:text-[#FACC15]",
        variant === "ghost" &&
          "bg-transparent text-zinc-400 hover:bg-[#18181C] hover:text-zinc-100",
        variant === "danger" &&
          "border border-[#F43F5E]/40 bg-[#F43F5E]/15 text-[#FB7185] hover:bg-[#F43F5E] hover:text-white",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-9 px-3.5 text-sm",
        size === "lg" && "h-11 px-5 text-sm",
        size === "icon" && "h-9 w-9 p-0",
        className
      )}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                                Form Inputs                                 */
/* -------------------------------------------------------------------------- */

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("mb-1.5 block text-xs font-medium tracking-wide text-zinc-400", className)}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-9 w-full rounded-lg border border-[#242429] bg-[#0B0B0E] px-3 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-[#FACC15]/70 focus:outline-none focus:ring-2 focus:ring-[#FACC15]/15 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-lg border border-[#242429] bg-[#0B0B0E] px-3 text-sm text-zinc-100 transition-colors focus:border-[#FACC15]/70 focus:outline-none focus:ring-2 focus:ring-[#FACC15]/15 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-[84px] w-full rounded-lg border border-[#242429] bg-[#0B0B0E] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-[#FACC15]/70 focus:outline-none focus:ring-2 focus:ring-[#FACC15]/15 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Badges                                   */
/* -------------------------------------------------------------------------- */

export function MonoBadge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider",
        className
      )}
    >
      {children}
    </span>
  );
}

export function RoleBadge({ role }: { role: OrgRole }) {
  const styles: Record<OrgRole, string> = {
    OWNER: "border-[#FACC15]/40 bg-[#FACC15]/12 text-[#FACC15]",
    ADMIN: "border-sky-500/35 bg-sky-500/10 text-sky-300",
    TREASURER: "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]",
    VIEWER: "border-zinc-700 bg-zinc-800/70 text-zinc-300",
  };
  return <MonoBadge className={styles[role] ?? styles.VIEWER}>{role}</MonoBadge>;
}

export function StatusBadge({ status }: { status: TransactionStatus | string }) {
  if (status === "POSTED" || status === "ACTIVE") {
    return (
      <MonoBadge className="border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]">
        {status}
      </MonoBadge>
    );
  }
  if (status === "VOIDED" || status === "INACTIVE") {
    return (
      <MonoBadge className="border-[#F43F5E]/35 bg-[#F43F5E]/10 text-[#FB7185]">
        {status}
      </MonoBadge>
    );
  }
  return (
    <MonoBadge className="border-[#FACC15]/35 bg-[#FACC15]/10 text-[#FACC15]">
      {status}
    </MonoBadge>
  );
}

export function TypeBadge({ type }: { type: TransactionType }) {
  return type === "INCOME" ? (
    <MonoBadge className="border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]">
      INCOME
    </MonoBadge>
  ) : (
    <MonoBadge className="border-[#F43F5E]/30 bg-[#F43F5E]/10 text-[#F43F5E]">
      EXPENSE
    </MonoBadge>
  );
}

export function SourceBadge({ source }: { source: TransactionSource | string }) {
  return (
    <MonoBadge className="border-[#242429] bg-[#18181C] text-zinc-400">
      {source}
    </MonoBadge>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Modal & Drawer                               */
/* -------------------------------------------------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "relative z-10 w-full rounded-xl border border-[#242429] bg-[#111114] shadow-2xl",
          maxWidthClass
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#242429] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-zinc-100">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-zinc-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[#18181C] hover:text-zinc-100 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[80vh] overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#242429] bg-[#111114] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#242429] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold tracking-tight text-zinc-100">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate font-mono text-xs text-zinc-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[#18181C] hover:text-zinc-100 cursor-pointer"
            aria-label="Tutup panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                       Skeleton / Empty / Error States                      */
/* -------------------------------------------------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("animate-pulse rounded-lg bg-[#1C1C22]", className)} />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#242429] bg-[#0D0D10] px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-[#242429] bg-[#141418] text-zinc-400">
          {icon}
        </div>
      )}
      <p className="text-sm font-medium text-zinc-200">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-zinc-500">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#F43F5E]/30 bg-[#F43F5E]/5 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#F43F5E]/30 bg-[#F43F5E]/10 text-[#FB7185]">
        <AlertCircle className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium text-zinc-100">Gagal memuat data</p>
      <p className="mt-1 max-w-md text-xs text-zinc-400">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          Coba Lagi
        </Button>
      )}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-[#FACC15]">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-zinc-400">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Toast System                                 */
/* -------------------------------------------------------------------------- */

interface ToastItem {
  id: string;
  variant: "success" | "error" | "info";
  message: string;
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastItem["variant"]) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, variant: ToastItem["variant"] = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev.slice(-3), { id, variant, message }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 3500);
  }, []);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex max-w-sm flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "pointer-events-auto flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md",
              item.variant === "success" &&
                "border-[#22C55E]/40 bg-[#111114]/95 text-[#4ADE80]",
              item.variant === "error" &&
                "border-[#F43F5E]/40 bg-[#111114]/95 text-[#FB7185]",
              item.variant === "info" &&
                "border-[#FACC15]/40 bg-[#111114]/95 text-[#FACC15]"
            )}
          >
            {item.variant === "success" && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {item.variant === "error" && <AlertCircle className="h-4 w-4 shrink-0" />}
            {item.variant === "info" && <Info className="h-4 w-4 shrink-0" />}
            <span className="text-zinc-100">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="ml-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: (_message: string, _variant?: "success" | "error" | "info") => {},
    };
  }
  return ctx;
}
