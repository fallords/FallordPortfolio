"use client";

import Link from "next/link";
import { useEffect } from "react";
import Veil from "@/components/Veil";

/*
 * Error boundary: a retry and a way home, in the same mist as the intro, instead of Next's unstyled screen.
 */
export default function Error({ error }: { error: Error & { digest?: string } }) {
    useEffect(() => {
        // Nothing is wired to a reporting service; at least leave a trace.
        console.error(error);
    }, [error]);

    return (
        <main>
            <Veil role="alert" titleAs="h1" label="Error" title="Lost in the mist" status="Something went wrong">
                <p className="veil-text">This page broke while opening. Reload it, or start again from the homepage.</p>
                {error.digest && <p className="veil-code label">Reference {error.digest}</p>}
                <div className="veil-actions">
                    {/* A full reload: after a new release the files this page was built from may be gone, and only that fetches the new ones. */}
                    <button type="button" onClick={() => window.location.reload()} className="veil-btn label">
                        Reload
                    </button>
                    <Link href="/" className="veil-btn label">
                        Home
                    </Link>
                </div>
            </Veil>
        </main>
    );
}
