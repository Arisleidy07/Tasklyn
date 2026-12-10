"use client";

// ============================================
// TASKLYN — Fixed full-screen list background
//
// The layer is portalled straight into <body>, outside the page container
// that scrolls and animates. A `position: fixed` element is only fixed to
// the viewport when no ancestor has a transform/filter/contain; rendering
// it inside the page let the page's entry animation turn it into a normal
// scrolling element on phones. In <body> it can never be captured again.
//
// The photo keeps its proportions (object-fit: cover) and fills the large
// viewport, so no strip appears when mobile browser bars collapse.
// ============================================

import React, { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useUIStore } from "@/stores/uiStore";

const FALLBACK = "linear-gradient(135deg, #667eea 0%, #764ba2 100%)";

const noopSubscribe = () => () => {};

export default function ListBackground({ src }: { src?: string | null }) {
  // true on the client after hydration, false during SSR
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const [failed, setFailed] = useState<string | null>(null);
  const image = src && failed !== src ? src : null;

  if (!isClient) return null;

  return createPortal(
    <div
      aria-hidden="true"
      className="tl-list-bg"
      data-sidebar={collapsed ? "collapsed" : "expanded"}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          decoding="async"
          fetchPriority="high"
          draggable={false}
          onError={() => setFailed(image)}
        />
      ) : (
        <div className="tl-list-bg-fallback" style={{ background: FALLBACK }} />
      )}
      <div className="tl-list-bg-scrim" />
    </div>,
    document.body,
  );
}
