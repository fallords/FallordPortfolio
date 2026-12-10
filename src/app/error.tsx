"use client";

import Link from "next/link";
import { useEffect } from "react";
import Veil from "@/components/Veil";

/*
 * Error boundary: a retry and a way home, in the same mist as the intro, instead of Next's unstyled screen.
 */
export default function Error({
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
        <main>
            <Veil role="alert" titleAs="h1" label="Error" title="Lost in the mist" status="Something went wrong" mark="!">
                <p className="veil-text">Try loading it again. If that doesn’t work, the homepage should.</p>
                {error.digest && <p className="veil-code label">Reference {error.digest}</p>}
                <div className="veil-actions">
                    <button type="button" onClick={reset} className="veil-btn label">
                        Try again
                    </button>
                    <Link href="/" className="veil-btn label">
                        Home
                    </Link>
                </div>
            </Veil>
        </main>
    );
}
