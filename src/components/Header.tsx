"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Nothing from content/: this runs in the browser, and importing writing.ts would ship every essay with it.
const links = [
    { label: "Work", id: "work" },
    { label: "About", id: "about" },
    { label: "Writing", id: "writing" },
    { label: "Contact", id: "contact" },
];

/** Sections that don't have their own link light up the one before them. */
const OWNER: Record<string, string> = { experience: "work", certificates: "about" };

/**
 * The top bar: the name and the four destinations.
 *
 * On the home page the link for the section you're reading is marked. The
 * active section is the last one whose top has passed a line a third of the
 * way down the screen — cheaper and steadier than juggling observer ratios,
 * and it is only computed once per frame while scrolling.
 */
export default function Header() {
    const pathname = usePathname();
    const [active, setActive] = useState<string | null>(null);
    // Over the hero the bar has no ground of its own: the stage runs up under it.
    const [atHero, setAtHero] = useState(true);
    const overHero = pathname === "/" && atHero;

    useEffect(() => {
        const home = pathname === "/";
        const sections = home ? [...document.querySelectorAll<HTMLElement>("main section[id]")] : [];
        let frame = 0;

        const update = () => {
            frame = 0;
            const root = document.documentElement;
            if (!home) return;

            const line = window.innerHeight / 3;
            let current: string | null = null;
            for (const section of sections) {
                if (section.getBoundingClientRect().top <= line) current = section.id;
            }
            // The last section is short; at the very bottom it can never reach the line.
            if (window.innerHeight + window.scrollY >= root.scrollHeight - 2) {
                current = sections.at(-1)?.id ?? current;
            }
            setActive(current ? (OWNER[current] ?? current) : null);
            // Clear only while the hero's stage is still in place at the top; once it moves, its words would pass under the links.
            const stage = document.querySelector("[data-turn-track] > *");
            setAtHero(stage ? stage.getBoundingClientRect().top > -1 : false);
        };

        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };

        update();
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("resize", onScroll);
        };
    }, [pathname]);

    // On the home page the frame round the stage carries the name and the links (Hero.tsx).
    if (pathname === "/") return null;
    // A piece of writing is read in the veil's mist, with its own way back in its corner: no bar over it.
    if (pathname.startsWith("/writing/")) return null;
    const prefetch = undefined;

    return (
        <header
            className={`sticky top-0 z-40 border-b transition-colors duration-300 ${
                overHero ? "border-transparent bg-transparent" : "border-[var(--rule)] bg-[var(--surface)]"
            }`}
        >
            <div className="shell flex h-[var(--bar-h)] items-center gap-4 md:gap-6">
                <Link href="/" prefetch={prefetch} className="display flex h-full shrink-0 items-center text-[15px] tracking-[0.08em] text-[var(--fg)]">
                    Fadhlan Bani
                </Link>

                <div className="ml-auto flex min-w-0 flex-col justify-center">
                    <nav aria-label="Primary">
                        {/* Tighter and a step smaller under 380px, so all four fit on a 320px screen too. */}
                        <ul className="label flex items-center gap-2.5 max-md:text-[0.6rem] max-md:tracking-[0.08em] min-[360px]:gap-3 min-[400px]:gap-4 md:gap-5">
                            {links.map((link, i) => {
                                const isActive = pathname === "/" && active === link.id;
                                return (
                                    // From md the last destination is the button at the far end of the bar.
                                    <li key={link.id} className={i === links.length - 1 ? "md:hidden" : undefined}>
                                        <Link
                                            href={`/#${link.id}`}
                                            prefetch={prefetch}
                                            aria-current={isActive ? "location" : undefined}
                                            // On a phone the full height of the bar is the hit area, not the ~16px of the text.
                                            className={`flex h-[var(--bar-h)] items-center transition-colors hover:text-[var(--accent)] md:h-6 ${
                                                isActive ? "text-[var(--accent)]" : "text-[var(--fg)]"
                                            }`}
                                        >
                                            {link.label}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </nav>
                </div>

                <Link href="/#contact" prefetch={prefetch} className="action hidden !min-h-9 shrink-0 md:inline-flex">
                    Contact
                </Link>
            </div>
        </header>
    );
}
