"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Veil from "./Veil";

/** Where a click is headed, for the label. */
const labelFor = (pathname: string) => (pathname.startsWith("/writing/") ? "Writing" : pathname === "/" ? "Home" : "Page");

/**
 * The screen between pages: the name and a gold line running along a rule,
 * under the header, while the next page is on its way.
 *
 * It starts on the click of an internal link to another page and ends when
 * the address changes to it, so it needs nothing from the server. (Next's
 * loading.tsx would have meant wrapping every page in a Suspense boundary,
 * and a page served that way is blank without JavaScript.) It fades in after
 * a beat, and pages are static and prefetched, so on most clicks it is
 * never seen at all.
 *
 * Any change of address ends it, not only the one clicked for: going Back
 * (the edge swipe on an iPhone) after a page has arrived must not bring the
 * screen back over the page it returns to.
 */
export default function PageLoading() {
    const pathname = usePathname();
    // The address a click is waiting for; null when nothing is on its way.
    const [target, setTarget] = useState<URL | null>(null);
    const [slow, setSlow] = useState(false);
    // The address changed: the page arrived, or the visitor went somewhere
    // else. Either way nothing is pending. (Reset during render: React's
    // pattern for state that follows a changing value.)
    const [shownPath, setShownPath] = useState(pathname);
    if (pathname !== shownPath) {
        setShownPath(pathname);
        setTarget(null);
        setSlow(false);
    }
    const pending = target !== null;

    useEffect(() => {
        const onClick = (e: MouseEvent) => {
            // Opening in a new tab or window, or a download: nothing to wait for here.
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
            const url = new URL(link.href, window.location.href);
            // Other sites, and jumps within this page, don't load a page.
            if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
            setTarget(url);
            setSlow(false);
        };
        // Back or Forward before the page arrived, or a page brought back from
        // the browser's back-forward cache: whatever was on its way is not.
        const clear = () => setTarget(null);
        const onPageShow = (e: PageTransitionEvent) => {
            if (e.persisted) clear();
        };
        // Capture: Next's <Link> handles the click (and prevents its default) on the way up.
        document.addEventListener("click", onClick, true);
        window.addEventListener("popstate", clear);
        window.addEventListener("pageshow", onPageShow);
        return () => {
            document.removeEventListener("click", onClick, true);
            window.removeEventListener("popstate", clear);
            window.removeEventListener("pageshow", onPageShow);
        };
    }, []);

    // A navigation that is slow to land, or never does (the connection dropped): the reader decides.
    useEffect(() => {
        if (target === null) return;
        const id = setTimeout(() => setSlow(true), 8000);
        return () => clearTimeout(id);
    }, [target]);

    if (!pending) return null;

    return (
        // A quick fade: the page behind shows through while it runs.
        <Veil
            role="status"
            className="page-loading fade-in"
            label={labelFor(target.pathname)}
            title="Fadhlan Bani"
            status="Loading…"
        >
            <span aria-hidden="true" className="intro-track overflow-hidden">
                <span className="loading-bar absolute inset-y-0 left-0 w-1/3 bg-[var(--accent)]" />
            </span>
            {slow && (
                <>
                    <p className="veil-text">This is taking longer than it should. Your connection may have dropped.</p>
                    <div className="veil-actions">
                        <button type="button" className="veil-btn label" onClick={() => window.location.assign(target.href)}>
                            Try again
                        </button>
                        <button type="button" className="veil-btn label" onClick={() => setTarget(null)}>
                            Stay here
                        </button>
                    </div>
                </>
            )}
        </Veil>
    );
}
