"use client";

import { useEffect, useState } from "react";

const NAV = [
    { label: "Work", href: "#work" },
    { label: "Experience", href: "#experience" },
    { label: "Crafts", href: "#about" },
    { label: "Certificates", href: "#certificates" },
    { label: "Writing", href: "#writing" },
    { label: "Contact", href: "#contact" },
];
const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

/**
 * The way round, in the upper right. On a wide screen a short list under the manifesto; on a phone or a tablet one
 * "Menu" button, which opens the list over the whole screen in large type, the rows rising in one after another.
 * A link (or Escape, or the button again) closes it.
 */
export default function HudNav() {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);
    return (
        <>
            <button type="button" className="hud-menu label" aria-expanded={open} aria-controls="hud-nav" onClick={() => setOpen((o) => !o)}>
                {open ? "Close" : "Menu"}
            </button>
            <nav
                id="hud-nav"
                aria-label="Primary"
                className="hud-nav"
                data-open={open || undefined}
                // On pointer up, not click: the world takes the click of an in-page link for its own path (World.tsx).
                onPointerUp={(e) => {
                    if ((e.target as Element).closest("a")) setOpen(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.target as Element).closest("a")) setOpen(false);
                }}
            >
                <ul>
                    {NAV.map((n, i) => (
                        <li key={n.href} style={{ "--i": i } as React.CSSProperties}>
                            <a href={n.href} className="label">
                                <span aria-hidden="true" className="hud-num">
                                    {ROMAN[i]}
                                </span>
                                {n.label}
                            </a>
                        </li>
                    ))}
                </ul>
            </nav>
        </>
    );
}
