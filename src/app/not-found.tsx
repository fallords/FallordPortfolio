import type { Metadata } from "next";
import Link from "next/link";
import Veil from "@/components/Veil";

// Otherwise the tab carries the home page's title over a page that isn't it.
export const metadata: Metadata = { title: "Page not found · Fadhlan Bani" };

/*
 * Essay routes are built with `dynamicParams = false`, so every slug not in
 * the content file lands here — including old links after a slug is renamed.
 */
export default function NotFound() {
    return (
        <main>
            <Veil titleAs="h1" label="404" title="No road this way" status="Page not found" mark="404">
                <p className="veil-text">The link might be old, or there’s a typo in the address.</p>
                <nav aria-label="Elsewhere" className="veil-actions">
                    <Link href="/" className="veil-btn label">
                        Home
                    </Link>
                    <Link href="/#work" className="veil-btn label">
                        Work
                    </Link>
                    <Link href="/#writing" className="veil-btn label">
                        Writing
                    </Link>
                    <Link href="/#contact" className="veil-btn label">
                        Contact
                    </Link>
                </nav>
            </Veil>
        </main>
    );
}
