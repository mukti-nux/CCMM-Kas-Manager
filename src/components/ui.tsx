"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";

export {
  BrandMark,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Label,
  MonoBadge,
  PageHeader,
  RoleBadge,
  Select,
  Skeleton,
  SourceBadge,
  StatusBadge,
  Textarea,
  TypeBadge,
  type ButtonProps,
} from "./ui-static";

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
      toast: () => {},
    };
  }
  return ctx;
}
