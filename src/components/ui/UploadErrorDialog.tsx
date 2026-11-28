"use client";

// ============================================
// TASKLYN — Upload error modal
// Compact, centered, responsive. Shows what failed (per file, full text —
// never on top of the previews), with "Cerrar" and an optional "Reintentar".
// The selected files are kept by the caller, so retrying needs no re-pick.
// ============================================

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Loader2, RotateCcw, X } from "lucide-react";

export interface UploadFailure {
  name: string;
  message: string;
}

interface UploadErrorDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onRetry?: () => void | Promise<void>;
  title?: string;
  message?: React.ReactNode;
  failures?: UploadFailure[];
  retrying?: boolean;
}

/** Drop a leading "file.ext: " (the file name is already shown above). */
function stripFilePrefix(name: string, message: string) {
  return message.startsWith(`${name}: `) ? message.slice(name.length + 2) : message;
}

export default function UploadErrorDialog({
  isOpen,
  onClose,
  onRetry,
  title = "No se pudieron guardar los archivos",
  message = "Tus archivos siguen seleccionados. Puedes reintentar ahora o cerrar y hacerlo más tarde.",
  failures = [],
  retrying = false,
}: UploadErrorDialogProps) {
  const [mounted, setMounted] = useState(false);
  const titleId = useId();
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !retrying) {
        e.stopPropagation();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey, true);
    const t = setTimeout(() => primaryRef.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey, true);
    };
  }, [isOpen, retrying, onClose]);

  if (!mounted) return null;

  // Same reason for every file → say it once
  const reasons = failures.map((f) => stripFilePrefix(f.name, f.message));
  const sameReason = reasons.length > 1 && reasons.every((r) => r === reasons[0]);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[2147483647] flex items-center justify-center px-4"
          style={{
            paddingTop: "max(1rem, env(safe-area-inset-top))",
            paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
          }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={retrying ? undefined : onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[420px] max-h-[85vh] flex flex-col rounded-2xl p-5 shadow-[var(--shadow-modal)]"
            style={{
              backgroundColor: "var(--bg-modal)",
              border: "1px solid var(--border-color)",
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: "var(--bg-error)", color: "var(--text-error)" }}
              >
                <AlertTriangle size={18} />
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <h2
                  id={titleId}
                  className="text-base font-semibold leading-tight"
                  style={{ color: "var(--text-primary)" }}
                >
                  {title}
                </h2>
                <div className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {sameReason ? reasons[0] : message}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={retrying}
                className="flex-shrink-0 -mt-1 -mr-1 w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-secondary)] disabled:opacity-50"
                style={{ color: "var(--text-secondary)" }}
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            {failures.length > 0 && (
              <ul
                className="mt-3 overflow-y-auto overscroll-contain rounded-xl divide-y"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  border: "1px solid var(--border-color)",
                  borderColor: "var(--border-color)",
                }}
              >
                {failures.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="px-3 py-2 min-w-0" style={{ borderColor: "var(--border-color)" }}>
                    <p
                      className="text-xs font-medium truncate"
                      style={{ color: "var(--text-primary)" }}
                      title={f.name}
                    >
                      {f.name}
                    </p>
                    {!sameReason && (
                      <p
                        className="text-xs mt-0.5 leading-snug"
                        style={{ color: "var(--text-error)", overflowWrap: "anywhere" }}
                      >
                        {reasons[i]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {sameReason && (
              <p className="mt-2 text-xs" style={{ color: "var(--text-tertiary)" }}>
                {message}
              </p>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                ref={onRetry ? undefined : primaryRef}
                type="button"
                onClick={onClose}
                disabled={retrying}
                className="h-10 px-4 rounded-xl text-sm font-medium transition-colors hover:bg-[var(--bg-secondary)] disabled:opacity-50"
                style={{ color: "var(--text-primary)", border: "1px solid var(--border-color)" }}
              >
                Cerrar
              </button>
              {onRetry && (
                <button
                  ref={primaryRef}
                  type="button"
                  onClick={() => void onRetry()}
                  disabled={retrying}
                  className="h-10 px-4 min-w-[112px] rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-60"
                  style={{ backgroundColor: "var(--accent-primary, #2563eb)" }}
                >
                  {retrying ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
                  Reintentar
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
