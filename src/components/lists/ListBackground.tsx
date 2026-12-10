"use client";

// ============================================
// TASKLYN — Full-screen list background
//
// Always behind the whole page, never stretched (object-fit: cover keeps
// the original proportions) and never visibly pixelated:
// - When the photo's shape is close to the screen's (e.g. a landscape
//   photo on a computer) it simply covers the screen.
// - When cover would have to blow the photo up a lot (a landscape photo on
//   a portrait phone), a blurred copy fills the screen and the sharp photo
//   sits on top at a moderate zoom, fading softly into the blur. This is
//   how premium apps show artwork on phones.
// ============================================

import React, { useEffect, useState } from "react";

/** Max extra zoom (vs. fitting the width) before switching to "showcase". */
const MAX_COVER_ZOOM = 1.45;

const FALLBACK = "linear-gradient(135deg, #667eea 0%, #764ba2 100%)";

export default function ListBackground({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [measured, setMeasured] = useState<{ src: string; ratio: number } | null>(null);
  const [viewRatio, setViewRatio] = useState<number | null>(null);
  const image = src && failed !== src ? src : null;
  const imgRatio = measured && measured.src === image ? measured.ratio : null;

  // Viewport shape (width / large-viewport height)
  useEffect(() => {
    const measure = () => {
      const h = Math.max(window.innerHeight, document.documentElement.clientHeight);
      setViewRatio(window.innerWidth / Math.max(1, h));
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, []);

  // Photo shape, read once it loads
  useEffect(() => {
    if (!image) return;
    const probe = new Image();
    probe.decoding = "async";
    probe.onload = () => {
      if (probe.naturalWidth && probe.naturalHeight) {
        setMeasured({ src: image, ratio: probe.naturalWidth / probe.naturalHeight });
      }
    };
    probe.onerror = () => setFailed(image);
    probe.src = image;
  }, [image]);

  // How much "cover" would enlarge the photo beyond fitting the width
  const coverZoom = imgRatio && viewRatio ? imgRatio / viewRatio : 1;
  const showcase = !!image && coverZoom > MAX_COVER_ZOOM;

  return (
    <div aria-hidden="true" className="tl-list-bg">
      {!image ? (
        <div className="absolute inset-0" style={{ background: FALLBACK }} />
      ) : showcase ? (
        <>
          {/* Blurred fill: covers every pixel, blur hides any enlargement */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" className="tl-list-bg-blur" decoding="async" />
          {/* Sharp photo, original proportions, fading into the blur */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt=""
            className="tl-list-bg-sharp"
            decoding="async"
            style={{
              // Fit the width, then allow a moderate zoom so it reaches
              // well below the header (still sharp at 1920–2560px).
              height: `min(100%, calc(100vw / ${imgRatio} * ${MAX_COVER_ZOOM}))`,
            }}
          />
        </>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          className="tl-list-bg-cover"
          decoding="async"
          onError={() => setFailed(image)}
        />
      )}
      <div className="tl-list-bg-scrim" />
    </div>
  );
}
