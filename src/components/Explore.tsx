"use client";

import { useRef, type ReactNode } from "react";

/**
 * "Click to explore", as igloo has it under each piece: a quiet button that opens the whole of the thing over the
 * world in a modal <dialog> (Escape, the close button or a click outside closes it). The content is rendered on the
 * server and passed in; only the opening and closing run here.
 */
export default function Explore({ title, label = "Click to explore", children }: { title: string; label?: string; children: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);
    return (
        <>
            <button type="button" className="explore-open label" onClick={() => dialog.current?.showModal()}>
                {label} <span aria-hidden="true">+</span>
            </button>
            <dialog
                ref={dialog}
                aria-label={title}
                className="explore"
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
