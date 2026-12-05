"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";

/**
 * Startup animation — same experience on phones, tablets, desktop and the PWA.
 *
 * The overlay and its <video> are server-rendered, so the animation starts as
 * soon as the HTML is parsed (muted autoplay is allowed everywhere) — no white
 * screen while JavaScript loads. After hydration we try to turn the sound on;
 * if the browser's autoplay policy refuses, the animation keeps playing muted
 * and the first tap/key unmutes it without restarting.
 *
 * The app mounts underneath at the same time, so auth and data load in
 * parallel and are ready when the animation fades out.
 *
 * An inline script in the root layout adds `tl-intro-skip` to <html> before
 * first paint when the intro already played in this session (or on invite
 * links), so it never flashes on reloads or in-app navigation.
 */

export const INTRO_SHOWN_KEY = "tasklyn-intro-shown";
const INTRO_SRC = "/ANIMACION-TASKLYN-WHITE.mp4";
// Safety nets: never keep the user waiting on a stalled or slow video.
const STALL_TIMEOUT_MS = 2500;
const MAX_DURATION_MS = 7000;
const FADE_MS = 320;

const VIDEO_HTML = `<video class="tl-intro-video" src="${INTRO_SRC}" width="864" height="496" autoplay muted playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback aria-hidden="true"></video>`;

type Phase = "playing" | "leaving" | "done";

export default function StartupIntro() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("playing");
  const [soundBlocked, setSoundBlocked] = useState(false);
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    try {
      sessionStorage.setItem(INTRO_SHOWN_KEY, "true");
    } catch {
      // Private mode — ignore.
    }
    setPhase("leaving");
    window.setTimeout(() => {
      setPhase("done");
      document.documentElement.classList.add("tl-intro-done");
    }, FADE_MS);
  }, []);

  // Decide on mount whether the intro runs, then manage sound + safety nets.
  useEffect(() => {
    const video = hostRef.current?.querySelector("video") ?? null;
    videoRef.current = video;
    if (document.documentElement.classList.contains("tl-intro-skip")) {
      // Already played this session: the overlay is display:none via CSS.
      // Just release the video — no state change, no extra render.
      finishedRef.current = true;
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      return;
    }
    if (!video) return;

    let cancelled = false;
    video.addEventListener("ended", finish);
    video.addEventListener("error", finish);

    const ensurePlaying = () => {
      if (video.paused && !video.ended) {
        video.muted = true;
        video.play().catch(() => {
          // Even muted playback refused (e.g. data saver): skip the intro.
          if (!cancelled) finish();
        });
      }
    };

    const tryEnableSound = async () => {
      const nav = navigator as Navigator & {
        getAutoplayPolicy?: (type: string) => string;
      };
      const policy = nav.getAutoplayPolicy?.("mediaelement");
      if (policy === "disallowed" || policy === "allowed-muted") {
        ensurePlaying();
        setSoundBlocked(true);
        return;
      }
      const atStart = video.currentTime < 1;
      video.muted = false;
      try {
        await video.play();
        if (cancelled) return;
        // Sound allowed: restart from the top if we are still in the first
        // second (those frames are near-white, so the jump is invisible).
        if (atStart && video.currentTime > 0.05) video.currentTime = 0;
        // Some engines pause instead of rejecting when unmuting without a
        // gesture — verify on the next frame.
        requestAnimationFrame(() => {
          if (cancelled) return;
          if (video.paused || video.muted) {
            ensurePlaying();
            setSoundBlocked(true);
          }
        });
      } catch {
        if (cancelled) return;
        ensurePlaying();
        setSoundBlocked(true);
      }
    };

    void tryEnableSound();

    // Stall guard: if the video hasn't advanced shortly after start, let the
    // user into the app instead of staring at a still frame.
    const stallTimer = window.setTimeout(() => {
      if (!cancelled && video.currentTime < 0.2) finish();
    }, STALL_TIMEOUT_MS);
    const maxTimer = window.setTimeout(() => {
      if (!cancelled) finish();
    }, MAX_DURATION_MS);

    return () => {
      cancelled = true;
      video.removeEventListener("ended", finish);
      video.removeEventListener("error", finish);
      window.clearTimeout(stallTimer);
      window.clearTimeout(maxTimer);
    };
  }, [finish]);

  // First real user gesture unlocks the audio (autoplay-policy compliant).
  // Unmutes in place — never restarts, so it doesn't delay entry.
  const enableSound = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setSoundBlocked(false);
    video.muted = false;
    video.play().catch(() => {
      video.muted = true;
      void video.play().catch(() => {});
    });
  }, []);

  useEffect(() => {
    if (phase !== "playing" || !soundBlocked) return;
    const handler = () => enableSound();
    window.addEventListener("pointerdown", handler, { once: true });
    window.addEventListener("keydown", handler, { once: true });
    return () => {
      window.removeEventListener("pointerdown", handler);
      window.removeEventListener("keydown", handler);
    };
  }, [phase, soundBlocked, enableSound]);

  // Release the video's decoder and buffers once done.
  useEffect(() => {
    if (phase !== "done") return;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }, [phase]);

  if (phase === "done") return null;

  return (
    <div
      id="tl-intro"
      className="tl-intro"
      data-leaving={phase === "leaving" ? "true" : undefined}
    >
      {/* Raw HTML so the `muted` attribute is present in the server HTML —
          React only sets it as a property after hydration, which would block
          autoplay until JavaScript loads. */}
      <div
        ref={hostRef}
        className="tl-intro-frame"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: VIDEO_HTML }}
      />
      {soundBlocked && phase === "playing" && (
        <button type="button" onClick={enableSound} className="tl-intro-sound">
          <Volume2 size={14} className="text-blue-600" aria-hidden="true" />
          Toca para activar el sonido
        </button>
      )}
    </div>
  );
}
