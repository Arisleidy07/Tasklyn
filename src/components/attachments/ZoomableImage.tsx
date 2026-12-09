"use client";

// ============================================
// TASKLYN — Zoomable image for the full-screen viewer
// Pinch (touch), wheel / trackpad and double click or double tap zoom
// around the pointer; drag to pan while zoomed. Aspect ratio is always kept
// (object-fit: contain). Pointer events only, so it works with mouse, pen
// and touch alike.
// ============================================

import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from "react";

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

export interface ZoomableImageHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
}

interface ZoomableImageProps {
  src: string;
  alt: string;
  /** Called whenever the image goes from fit to zoomed and back. */
  onZoomChange?: (zoomed: boolean) => void;
  onLoad?: () => void;
}

interface View {
  scale: number;
  x: number;
  y: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const ZoomableImage = forwardRef<ZoomableImageHandle, ZoomableImageProps>(function ZoomableImage(
  { src, alt, onZoomChange, onLoad },
  ref,
) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; scale: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const apply = useCallback(
    (next: View) => {
      const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);
      const box = boxRef.current?.getBoundingClientRect();
      // Keep the image within reach: at most half the box off-centre per
      // zoom step beyond 1.
      const limX = box ? (box.width * (scale - 1)) / 2 : 0;
      const limY = box ? (box.height * (scale - 1)) / 2 : 0;
      const v =
        scale <= 1.001
          ? { scale: 1, x: 0, y: 0 }
          : { scale, x: clamp(next.x, -limX, limX), y: clamp(next.y, -limY, limY) };
      const wasZoomed = viewRef.current.scale > 1.001;
      viewRef.current = v;
      setView(v);
      const isZoomed = v.scale > 1.001;
      if (wasZoomed !== isZoomed) onZoomChange?.(isZoomed);
    },
    [onZoomChange],
  );

  /** Zoom to `scale` keeping the screen point (cx, cy) fixed. */
  const zoomAt = useCallback(
    (scale: number, cx: number, cy: number) => {
      const box = boxRef.current?.getBoundingClientRect();
      const cur = viewRef.current;
      if (!box) return apply({ ...cur, scale });
      const px = cx - (box.left + box.width / 2);
      const py = cy - (box.top + box.height / 2);
      const s = clamp(scale, MIN_SCALE, MAX_SCALE);
      const k = s / cur.scale;
      apply({ scale: s, x: px - (px - cur.x) * k, y: py - (py - cur.y) * k });
    },
    [apply],
  );

  const centre = () => {
    const box = boxRef.current?.getBoundingClientRect();
    return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 };
  };

  useImperativeHandle(ref, () => ({
    zoomIn: () => {
      const c = centre();
      zoomAt(viewRef.current.scale * 1.5, c.x, c.y);
    },
    zoomOut: () => {
      const c = centre();
      zoomAt(viewRef.current.scale / 1.5, c.x, c.y);
    },
    reset: () => apply({ scale: 1, x: 0, y: 0 }),
  }));

  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: viewRef.current.scale };
    }
    if (viewRef.current.scale > 1.001 || pointers.current.size === 2) e.stopPropagation();
    // No easing while a finger/mouse is moving the image
    setDragging(viewRef.current.scale > 1.001 || pointers.current.size === 2);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const nextPt = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, nextPt);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current.dist > 0) {
        zoomAt((pinch.current.scale * dist) / pinch.current.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      e.stopPropagation();
      return;
    }
    if (viewRef.current.scale > 1.001) {
      const cur = viewRef.current;
      apply({ ...cur, x: cur.x + (nextPt.x - prev.x), y: cur.y + (nextPt.y - prev.y) });
      e.stopPropagation();
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) setDragging(false);
    // Double tap / double click toggles zoom at that point
    const now = Date.now();
    const lt = lastTap.current;
    if (lt && now - lt.t < 300 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 30) {
      lastTap.current = null;
      if (viewRef.current.scale > 1.001) apply({ scale: 1, x: 0, y: 0 });
      else zoomAt(DOUBLE_TAP_SCALE, e.clientX, e.clientY);
      e.stopPropagation();
    } else {
      lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    // Trackpad pinch arrives as wheel + ctrlKey; plain wheel zooms too.
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
    zoomAt(viewRef.current.scale * factor, e.clientX, e.clientY);
  };

  const zoomed = view.scale > 1.001;

  return (
    <div
      ref={boxRef}
      className="absolute inset-0 flex items-center justify-center overflow-hidden"
      style={{
        touchAction: "none",
        cursor: zoomed ? (dragging ? "grabbing" : "grab") : "zoom-in",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        onLoad={onLoad}
        decoding="async"
        draggable={false}
        className="max-w-full max-h-full w-auto h-auto"
        style={{
          objectFit: "contain",
          transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
          transition: dragging ? "none" : "transform 160ms ease-out",
          willChange: "transform",
        }}
      />
    </div>
  );
});

export default ZoomableImage;
