"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, X } from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { clearToasts } from "@/lib/notifications";

const AUTO_DISMISS_MS = 6000;

interface ToastData {
  id: number;
  title: string;
  body: string;
}

/** One notification card with its own timer (paused while hovered). */
function NotificationToast({
  toast,
  onDismiss,
}: {
  toast: ToastData;
  onDismiss: (id: number) => void;
}) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(AUTO_DISMISS_MS);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const timer = setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(
        1000,
        remaining.current - (Date.now() - startedAt.current),
      );
    };
  }, [paused, toast.id, onDismiss]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 60, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 60, scale: 0.95, transition: { duration: 0.2 } }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="toast-panel pointer-events-auto relative w-full rounded-2xl shadow-2xl border backdrop-blur-md"
      style={{
        backgroundColor: "var(--bg-card)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="w-full flex items-start gap-3 p-4 pr-12">
        <span
          className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: "var(--bg-info)" }}
        >
          <Bell size={16} style={{ color: "#2563eb" }} />
        </span>
        <div className="flex-1 min-w-0">
          <p
            className="text-sm font-semibold leading-tight break-words"
            style={{ color: "var(--text-primary)" }}
          >
            {toast.title}
          </p>
          {toast.body && (
            <p
              className="text-xs mt-0.5 leading-relaxed line-clamp-3 break-words"
              style={{ color: "var(--text-secondary)" }}
            >
              {toast.body}
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="absolute top-2 right-2 w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
        aria-label="Cerrar notificación"
        title="Cerrar"
      >
        <X size={15} />
      </button>
    </motion.div>
  );
}

export default function ToastOverlay() {
  const { toasts, dismissToast } = useNotifications();
  // Newest first, right under the top edge.
  const ordered = [...toasts].reverse();

  return (
    <div
      className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-4 left-4 sm:left-auto z-[100000] flex flex-col items-stretch gap-2.5 pointer-events-none sm:w-[360px]"
      aria-live="polite"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {ordered.map((toast) => (
          <NotificationToast
            key={toast.id}
            toast={toast}
            onDismiss={dismissToast}
          />
        ))}
        {ordered.length > 1 && (
          <motion.button
            key="clear-all"
            layout
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => clearToasts()}
            className="pointer-events-auto self-end px-3 h-7 rounded-full text-xs font-medium shadow-md border transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: "var(--bg-card)",
              borderColor: "var(--border-color)",
              color: "var(--text-secondary)",
            }}
          >
            Cerrar todas
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
