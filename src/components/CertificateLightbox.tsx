"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import type { Certification } from "@/content/certifications";
import useSwipe from "@/lib/useSwipe";
import inertOthers from "@/lib/inertOthers";

interface CertificateLightboxProps {
    /**
     * The certificate to paint. The parent keeps this set after closing, so
     * there is still something on screen while the dialog fades out.
     */
    cert: Certification | null;
    open: boolean;
    /** Zero-based position, for the "3 / 11" counter. */
    index: number;
    total: number;
    onClose: () => void;
    onStep: (direction: 1 | -1) => void;
}

const noopSubscribe = () => () => {};
const ZOOM = 2.5; // how far a click magnifies: enough to read the small print on a full-page scan

/**
 * Full-size certificate viewer.
 *
 * It renders through a portal and stays mounted when closed; CSS drives the
 * fade. An earlier AnimatePresence version played its exit and then never
 * removed the node, leaving an invisible full-screen layer that swallowed
 * every click on the page. `visibility` is the load-bearing half: it takes the
 * closed dialog out of hit-testing, which `opacity` alone does not.
 */
export default function CertificateLightbox({
    cert,
    open,
    index,
    total,
    onClose,
    onStep,
}: CertificateLightboxProps) {
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const viewRef = useRef<HTMLDivElement>(null);
    // The picture zoomed in, by its path: stepping to another certificate or closing leaves it zoomed out.
    const [zoomedSrc, setZoomedSrc] = useState<string | null>(null);
    const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
    // Touch: swipe sideways to step through, drag down to put it away.
    const swipe = useSwipe({ onLeft: () => onStep(1), onRight: () => onStep(-1), onDown: onClose });

    // Portals need a DOM to aim at, which does not exist during SSR.
    const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

    useEffect(() => {
        if (!open) return;

        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowRight") onStep(1);
            else if (e.key === "ArrowLeft") onStep(-1);
        };

        // Whatever opened the viewer gets focus back when it closes; otherwise
        // focus falls to <body> and a keyboard user loses their place.
        // The page behind goes inert so Tab can't leave the dialog: after the
        // opener is noted (inert would blur it), and back before it gets focus.
        const opener = document.activeElement as HTMLElement | null;
        const restorePage = inertOthers(dialogRef.current);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        document.addEventListener("keydown", onKey);
        closeButtonRef.current?.focus();

        return () => {
            restorePage();
            document.body.style.overflow = previousOverflow;
            document.removeEventListener("keydown", onKey);
            opener?.focus({ preventScroll: true });
        };
    }, [open, onClose, onStep]);

    if (!mounted || !cert?.image) return null;
    const zoomed = open && zoomedSrc === cert.image;

    // Click to zoom in on the spot clicked, click again to zoom out; a drag in between pans.
    const toggleZoom = (e: React.MouseEvent) => {
        e.stopPropagation();
        const moved = drag.current?.moved;
        drag.current = null;
        if (moved) return;
        if (zoomed) return setZoomedSrc(null);
        const el = viewRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const fx = (e.clientX - r.left) / r.width;
        const fy = (e.clientY - r.top) / r.height;
        setZoomedSrc(cert.image!);
        requestAnimationFrame(() => {
            el.scrollLeft = fx * el.scrollWidth - el.clientWidth / 2;
            el.scrollTop = fy * el.scrollHeight - el.clientHeight / 2;
        });
    };

    const control =
        "flex h-[44px] w-[44px] items-center justify-center border border-[var(--rule-strong)] text-[var(--fg-soft)] transition-colors hover:border-[var(--fg-muted)] hover:text-[var(--fg)]";

    return createPortal(
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-hidden={!open}
            inert={!open}
            aria-label={cert.name}
            onClick={onClose}
            // Inline, not utility classes: whether this layer swallows clicks
            // must not depend on Tailwind's content scan having seen the file.
            // Opening, it turns visible at once, or focusing the Close button
            // in the same frame fails and focus stays behind the dialog.
            // Closing, it stays visible until the fade has finished.
            style={{
                opacity: open ? 1 : 0,
                visibility: open ? "visible" : "hidden",
                transition: open ? "opacity 200ms ease-out" : "opacity 200ms ease-out, visibility 0s linear 200ms",
            }}
            className="fixed inset-0 z-[60] flex flex-col bg-[var(--surface)]/95 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] backdrop-blur-sm"
        >
            <div className="shell flex h-14 shrink-0 items-center justify-between" onClick={(e) => e.stopPropagation()}>
                <span className="font-mono text-xs tabular-nums text-[var(--fg-dim)]">
                    {index + 1} / {total}
                </span>
                <button
                    ref={closeButtonRef}
                    type="button"
                    onClick={onClose}
                    className="-mr-3 flex h-11 items-center px-3 text-sm text-[var(--fg-soft)] underline decoration-[var(--rule-strong)] underline-offset-[0.3em] transition-colors hover:text-[var(--fg)] hover:decoration-[var(--gold)]"
                >
                    Close
                </button>
            </div>

            {/*
             * Zoomed out, `pinch-zoom` keeps two-finger zoom and hands every
             * one-finger movement to the swipe. Zoomed in, the picture is
             * larger than its box and scrolls: fingers pan it, a mouse drags it.
             */}
            <div
                ref={viewRef}
                className={`relative min-h-0 flex-1 ${zoomed ? "cursor-grab overflow-auto [scrollbar-width:none] active:cursor-grabbing" : "cursor-zoom-in"}`}
                onClick={toggleZoom}
                {...(zoomed ? {} : swipe.handlers)}
                onPointerDown={(e) => {
                    const el = viewRef.current;
                    if (zoomed && el && e.pointerType === "mouse") drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false };
                }}
                onPointerMove={(e) => {
                    const d = drag.current;
                    const el = viewRef.current;
                    if (!d || !el || e.buttons !== 1) return;
                    const dx = e.clientX - d.x;
                    const dy = e.clientY - d.y;
                    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
                    el.scrollLeft = d.left - dx;
                    el.scrollTop = d.top - dy;
                }}
                style={{ touchAction: zoomed ? "auto" : "pinch-zoom" }}
            >
                <div className={zoomed ? "relative" : "absolute inset-0"} style={zoomed ? { width: `${ZOOM * 100}%`, height: `${ZOOM * 100}%` } : undefined}>
                    <Image
                        src={cert.image}
                        alt={`Certificate: ${cert.name}, issued by ${cert.issuer}`}
                        fill
                        draggable={false}
                        sizes={zoomed ? "250vw" : "(max-width: 1024px) 96vw, 1400px"}
                        className={`select-none object-contain ${zoomed ? "" : "p-2 md:p-5"}`}
                    />
                </div>
            </div>

            {/* Touch screens have no arrow keys and no obvious way out; say what the fingers do. */}
            <p aria-hidden="true" className="shrink-0 text-balance px-5 pt-3 text-center text-xs leading-relaxed text-[var(--fg-dim)] [@media(hover:hover)]:hidden">
                ← swipe → · tap to zoom · drag down to close
            </p>

            <div className="shell flex shrink-0 items-center justify-between gap-6 py-5" onClick={(e) => e.stopPropagation()}>
                <div className="min-w-0">
                    <p className="text-sm leading-snug text-[var(--fg)]">{cert.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--fg-dim)]">
                        {cert.issuer} · <span className="font-mono">{cert.year}</span>
                        {cert.url && (
                            <>
                                {" · "}
                                <a href={cert.url} target="_blank" rel="noopener noreferrer" className="link text-[var(--fg-muted)]">
                                    Verify ↗
                                </a>
                            </>
                        )}
                    </p>
                </div>
                <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => onStep(-1)} aria-label="Previous certificate" className={control}>
                        ←
                    </button>
                    <button type="button" onClick={() => onStep(1)} aria-label="Next certificate" className={control}>
                        →
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
