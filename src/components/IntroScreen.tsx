"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { onWorldReady } from "@/lib/portraitProgress";
import { INTRO_FADE_MS, INTRO_MIN_MS } from "@/lib/intro";
import { SITE_HOST } from "@/lib/site";
import Veil from "./Veil";

// On the server there is no layout to run before; React would warn about it there.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The screen over the home page until its world is there: the name in carved capitals in the mist, and a hairline
 * under it that creeps along while the page loads and fills when the 3D world has drawn its first frame. Then it thins
 * away like fog, and the hero's entrance plays as it goes.
 *
 * BOOT_SCRIPT in <head> puts it up before the first paint; coming to the home page from another page puts it up here.
 * It stays as long as it is needed, however slow the connection: what is under it is an empty stage.
 */
export default function IntroScreen() {
    const pathname = usePathname();

    useBeforePaint(() => {
        const html = document.documentElement;
        // The app is running. If the boot script had given up on it (a very slow load), the page is the stage again.
        html.dataset.hydrated = "";
        html.dataset.js = "";
        if (pathname !== "/") {
            html.dataset.intro = "skip";
            return;
        }
        html.dataset.intro = "show";

        const timers: ReturnType<typeof setTimeout>[] = [];
        const unsubscribe = onWorldReady((ready) => {
            if (!ready || timers.length) return;
            const lift = () => {
                html.dataset.intro = "leaving";
                timers.push(setTimeout(() => (html.dataset.intro = "done"), INTRO_FADE_MS));
            };
            // performance.now() counts from the start of the page load.
            timers.push(setTimeout(lift, Math.max(0, INTRO_MIN_MS - performance.now())));
        });
        return () => {
            unsubscribe();
            timers.forEach(clearTimeout);
        };
    }, [pathname]);

    return (
        <Veil role="status" className="intro" title="Fadhlan Bani" corner={SITE_HOST} status="Entering the world…">
            <span aria-hidden="true" className="intro-track">
                <span className="intro-creep" />
                <span className="intro-fill" />
            </span>
            <p className="veil-text intro-slow">Still loading. Your connection seems slow.</p>
        </Veil>
    );
}
