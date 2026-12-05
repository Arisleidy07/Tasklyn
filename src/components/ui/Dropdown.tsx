"use client";

// ============================================
// TASKLYN — Dropdown (custom select)
// Rendered in a portal with fixed positioning: it is never clipped by
// cards, modals or overflow containers, flips upwards when there is no
// room below, clamps to the viewport horizontally and scrolls internally
// when the list is taller than the available space.
// ============================================

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  /** Secondary line shown under the label inside the menu. */
  description?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface DropdownProps<T extends string> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name (required when there is no visible label). */
  ariaLabel?: string;
  /** Visible label rendered above the trigger. */
  label?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  /** Trigger stretches to its container width. */
  fullWidth?: boolean;
  /** Minimum menu width in px (defaults to the trigger width). */
  menuMinWidth?: number;
  className?: string;
  /** Prefix shown before the selected label in the trigger (e.g. an icon). */
  leading?: React.ReactNode;
}

const VIEWPORT_MARGIN = 8;
const GAP = 6;
const MAX_MENU_HEIGHT = 320;

export default function Dropdown<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  label,
  size = "md",
  disabled = false,
  fullWidth = false,
  menuMinWidth,
  className,
  leading,
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: "down" | "up";
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const labelId = useId();

  const selected = options.find((o) => o.value === value);

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(
      Math.max(r.width, menuMinWidth ?? 0),
      vw - VIEWPORT_MARGIN * 2,
    );
    // Natural height: ~40px per option (+ description) + padding.
    const natural =
      options.reduce((h, o) => h + (o.description ? 52 : 38), 0) + 10;
    const spaceBelow = vh - r.bottom - GAP - VIEWPORT_MARGIN;
    const spaceAbove = r.top - GAP - VIEWPORT_MARGIN;
    const wanted = Math.min(natural, MAX_MENU_HEIGHT);
    const placement: "down" | "up" =
      spaceBelow >= wanted || spaceBelow >= spaceAbove ? "down" : "up";
    const maxHeight = Math.max(
      120,
      Math.min(MAX_MENU_HEIGHT, placement === "down" ? spaceBelow : spaceAbove),
    );
    const height = Math.min(wanted, maxHeight);
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, r.left),
      vw - width - VIEWPORT_MARGIN,
    );
    const top =
      placement === "down"
        ? r.bottom + GAP
        : Math.max(VIEWPORT_MARGIN, r.top - GAP - height);
    setPos({ top, left, width, maxHeight, placement });
  }, [menuMinWidth, options]);

  const openMenu = () => {
    if (disabled) return;
    computePosition();
    setActiveIndex(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
  };

  const close = useCallback((focusTrigger = false) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  const choose = (option: DropdownOption<T>) => {
    if (option.disabled) return;
    close(true);
    if (option.value !== value) onChange(option.value);
  };

  // Keep the menu glued to the trigger while open.
  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => computePosition();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

  // Scroll the active option into view inside the menu.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = menuRef.current?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const moveActive = (delta: number) => {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i++) {
      next = (next + delta + options.length) % options.length;
      if (!options[next].disabled) break;
    }
    setActiveIndex(next);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveActive(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveActive(-1);
        break;
      case "Home":
        e.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        e.preventDefault();
        setActiveIndex(options.length - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (options[activeIndex]) choose(options[activeIndex]);
        break;
      case "Escape":
        e.preventDefault();
        close(true);
        break;
      case "Tab":
        close();
        break;
    }
  };

  return (
    <div
      className={cn(
        fullWidth ? "flex w-full" : "inline-flex",
        "min-w-0 flex-col gap-1.5",
        className,
      )}
    >
      {label && (
        <span
          id={labelId}
          className="text-xs font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? labelId : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        className={cn(
          "tl-dropdown-trigger",
          size === "sm" ? "tl-dropdown-trigger-sm" : "",
          fullWidth && "w-full",
        )}
        data-open={open || undefined}
      >
        {leading ?? selected?.icon}
        <span className="flex-1 min-w-0 truncate text-left">
          {selected?.label ?? "Seleccionar"}
        </span>
        <ChevronDown
          size={size === "sm" ? 13 : 15}
          className={cn(
            "flex-shrink-0 transition-transform duration-150",
            open && "rotate-180",
          )}
          style={{ color: "var(--text-tertiary)" }}
        />
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.div
                ref={menuRef}
                id={listId}
                role="listbox"
                aria-label={label ?? ariaLabel}
                initial={{
                  opacity: 0,
                  y: pos.placement === "down" ? -4 : 4,
                  scale: 0.98,
                }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.12 }}
                className="tl-menu tl-dropdown-menu fixed z-[2147483647] overflow-y-auto overscroll-contain"
                style={{
                  top: pos.top,
                  left: pos.left,
                  width: pos.width,
                  minWidth: 0,
                  maxHeight: pos.maxHeight,
                  transformOrigin:
                    pos.placement === "down" ? "top center" : "bottom center",
                }}
                onKeyDown={onKeyDown}
              >
                {options.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      data-index={index}
                      data-active={index === activeIndex || undefined}
                      tabIndex={-1}
                      disabled={option.disabled}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(option)}
                      className="tl-menu-item tl-dropdown-option"
                    >
                      {option.icon && (
                        <span className="flex-shrink-0 flex items-center">
                          {option.icon}
                        </span>
                      )}
                      <span className="flex-1 min-w-0 py-1.5">
                        <span
                          className={cn(
                            "block truncate",
                            isSelected && "font-semibold",
                          )}
                        >
                          {option.label}
                        </span>
                        {option.description && (
                          <span
                            className="block text-[11.5px] leading-snug mt-0.5 whitespace-normal"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {option.description}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <Check
                          size={14}
                          className="flex-shrink-0"
                          style={{ color: "var(--text-link)" }}
                        />
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
