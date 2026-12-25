"use client";

import { useRef, type ReactNode } from "react";
import { decode } from "./motion/textfx";

/**
 * "Click to explore", as igloo has it under each piece: a quiet button that opens the whole of the thing over the
 * world in a modal <dialog> (Escape, the close button or a click outside closes it). The content is rendered on the
 * server and passed in; only the opening and closing run here. As it opens, its parts rise in one after another and
 * the short lines (titles, labels, names) settle out of random glyphs as igloo's do; running text only rises, so it
 * is never seen scrambled. Under the pointer, as on igloo, a row lights a line at its side and its name re-settles.
 */
function enter(body: HTMLElement) {
    [...body.children].forEach((c, i) => (c as HTMLElement).style.setProperty("--i", String(i)));
    // Each element that holds text directly, once (not again inside one already taken).
    const owners = new Set<Element>();
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const el = walker.currentNode.parentElement;
        if (el && walker.currentNode.nodeValue?.trim() && ![...owners].some((o) => o.contains(el))) owners.add(el);
    }
    owners.forEach((el) => {
        if ((el.textContent ?? "").length <= 60) decode(el, 1800, 0.4);
    });
}

/** The pointer over a row, a link or the title: its short words run through random glyphs again, briefly. */
function hover(target: EventTarget) {
    const row = (target as Element).closest?.(".explore-list > *, .explore-body a, .explore-close, .explore-title");
    if (!row) return;
    const name = row.matches(".explore-list > *") ? row.querySelector("dt") : row;
    if (name && (name.textContent ?? "").length <= 60) decode(name, 700, 0.3);
}

export default function Explore({ title, label, children }: { title: string; label?: string; children: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);
    return (
        <>
            <button
                type="button"
                className="explore-open label"
                data-press
                onClick={() => {
                    const d = dialog.current;
                    if (!d) return;
                    d.showModal();
                    enter(d.querySelector<HTMLElement>(".explore-body")!);
                }}
            >
                {label ?? (
                    <>
                        <span className="by-mouse">Click to explore</span>
                        <span className="by-touch">Tap for details</span>
                    </>
                )}{" "}
                <span aria-hidden="true">+</span>
            </button>
            <dialog
                ref={dialog}
                aria-label={title}
                className="explore"
                onPointerOver={(e) => {
                    // Once per row: only when the pointer comes in from outside it.
                    if (!(e.relatedTarget instanceof Node) || !(e.target as Element).closest(".explore-list > *, a, button, h3")?.contains(e.relatedTarget)) hover(e.target);
                }}
                onClick={(e) => {
                    if (e.target === e.currentTarget) e.currentTarget.close();
                }}
            >
                <div className="explore-body">
                    <button type="button" className="explore-close label" onClick={() => dialog.current?.close()}>
                        Close <span aria-hidden="true">×</span>
                    </button>
                    {children}
                </div>
            </dialog>
        </>
    );
}
