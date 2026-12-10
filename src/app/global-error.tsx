"use client";

import { useEffect } from "react";
import Veil from "@/components/Veil";
import "./globals.css";

/*
 * The last resort: an error in the root layout itself, where app/error.tsx
 * can't help because the layout is what failed. It brings its own <html> and
 * <body>; the layout's fonts went down with it, so the veil's carved capitals
 * fall back to the system serif. Otherwise it is the error page.
 */
export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        // Nothing is wired to a reporting service; at least leave a trace.
        console.error(error);
    }, [error]);

    return (
        <html lang="en">
            <body className="antialiased">
                <main>
                    <Veil role="alert" titleAs="h1" label="Error" title="Lost in the mist" status="The site couldn’t load" mark="!">
                        <p className="veil-text">The site couldn’t load this time. Try again, or come back in a moment.</p>
                        {error.digest && <p className="veil-code label">Reference {error.digest}</p>}
                        <div className="veil-actions">
                            <button type="button" onClick={reset} className="veil-btn label">
                                Try again
                            </button>
                            {/* A full reload, not a client navigation: the app shell is what failed. */}
                            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                            <a href="/" className="veil-btn label">
                                Home
                            </a>
                        </div>
                    </Veil>
                </main>
            </body>
        </html>
    );
}
