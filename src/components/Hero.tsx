import { Chars } from "./motion/Split";
import "./hero.css";

const NAV = [
    { label: "Work", href: "#work" },
    { label: "Experience", href: "#experience" },
    { label: "Crafts", href: "#about" },
    { label: "Writing", href: "#writing" },
    { label: "Contact", href: "#contact" },
];

/*
 * The frame round the whole stage, laid out the way igloo.inc frames its own: the name and the year in the upper
 * left, a short manifesto and the way round in the upper right, and the lower corners left to the world (World.tsx:
 * where along the path, the sound, the count). Under them, the first station: the keep on its hill, with nothing
 * written over it, so the picture is the first thing read. On a page that cannot draw the world, the frame stays and
 * the sections below simply scroll.
 */
export default function Hero() {
    return (
        <section id="top" className="hero" aria-label="Introduction">
            <header className="hud-tl">
                <h1 className="hud-name display">
                    <Chars text="Fadhlan Bani" />
                </h1>
                <p className="label hud-sub rise" style={{ "--rise-delay": "200ms" } as React.CSSProperties}>
                    © {new Date().getFullYear()} · Indonesia
                </p>
            </header>

            <div className="hud-tr rise" style={{ "--rise-delay": "320ms" } as React.CSSProperties}>
                <p className="label hud-kicker">Manifesto</p>
                <p className="hud-manifesto">
                    I build web apps, AI tools and firmware for small boards, and I design them first. Open to work.
                </p>
                <nav aria-label="Primary" className="hud-nav">
                    <ul>
                        {NAV.map((n, i) => (
                            <li key={n.href}>
                                <a href={n.href} className="label">
                                    <span aria-hidden="true" className="hud-num">
                                        {["I", "II", "III", "IV", "V"][i]}
                                    </span>
                                    {n.label}
                                </a>
                            </li>
                        ))}
                    </ul>
                </nav>
            </div>

            {/* The first station of the 3D world: the keep, raised block by block as the page opens. */}
            <div className="hero-stage w-block" data-world="castle" data-label="The keep" />
        </section>
    );
}
