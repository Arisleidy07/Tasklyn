"use client";

// ============================================
// TASKLYN — Compact 3-dot contextual menu
// Rendered in a portal with fixed positioning so it is never clipped by
// card overflow or stacking contexts, and never overflows the viewport.
// ============================================

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { MoreVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export interface RowMenuItem {
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onSelect: () => void;
}

interface RowMenuProps {
  items: RowMenuItem[];
  /** Accessible label for the trigger button. */
  label?: string;
  className?: string;
}

const MENU_WIDTH = 200;
const MENU_ITEM_HEIGHT = 38;

export default function RowMenu({
  items,
  label = "Más acciones",
  className,
}: RowMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const toggle = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const menuHeight = items.length * MENU_ITEM_HEIGHT + 12;
      const opensUp = r.bottom + menuHeight + 8 > window.innerHeight;
      setPos({
        top: opensUp ? Math.max(8, r.top - menuHeight - 6) : r.bottom + 6,
        left: Math.max(
          8,
          Math.min(r.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8),
        ),
      });
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        btnRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        className={cn("tl-icon-btn tl-icon-btn-sm", className)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreVertical size={17} />
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.div
                ref={menuRef}
                role="menu"
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.12 }}
                className="tl-menu fixed z-[100000]"
                style={{ top: pos.top, left: pos.left, minWidth: MENU_WIDTH }}
                onClick={(e) => e.stopPropagation()}
              >
                {items.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    className={cn(
                      "tl-menu-item",
                      item.danger && "tl-menu-item-danger",
                    )}
                    onClick={() => {
                      setOpen(false);
                      item.onSelect();
                    }}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
