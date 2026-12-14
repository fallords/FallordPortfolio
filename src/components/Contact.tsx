"use client";

import { useState } from "react";
import { EMAIL, SOCIALS } from "@/lib/site";
import "./contact.css";

/*
 * The last station of the 3D world (World.tsx), reached by coming down through a portal of stone rings: the ways to
 * reach me, all in view at once, beside a mark of motes standing on a stone floor. The mark is the envelope until one
 * of the others is pointed at or focused (world/stations/contact.ts reads each link's data-logo). A touch screen has
 * nothing to point with: there an arrow either side of the mark changes it, and the row it stands for is lit.
 */
const WAYS = [
    { label: "Email", href: `mailto:${EMAIL}`, at: EMAIL },
    ...SOCIALS.map((s) => ({ ...s, at: new URL(s.href).pathname.split("/").filter(Boolean).at(-1)! })),
];

export default function Contact() {
    const [way, setWay] = useState(0);
    const step = (d: number) => {
        const next = (way + d + WAYS.length) % WAYS.length;
        setWay(next);
        window.dispatchEvent(new CustomEvent("contact-logo", { detail: next }));
    };
    return (
        <section id="contact" aria-label="Contact" className="w-section shell">
            <div data-world="motes" data-side="right" data-label="Through the gate" className="w-block">
                <div className="w-text">
                    <p className="w-kicker label">Contact · open to work</p>
                    <h2 className="w-title display mt-4">Let’s build something</h2>
                    <p className="w-lead">Want to work together, or just ask something? Write to me here.</p>
                    <ul className="contact-ways">
                        {WAYS.map((w, i) => (
                            <li key={w.label}>
                                <a
                                    href={w.href}
                                    data-logo={w.label.toLowerCase()}
                                    data-now={i === way || undefined}
                                    {...(w.href.startsWith("mailto:") ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                                >
                                    <span className="label">{w.label}</span>
                                    <span className="contact-at">{w.at}</span>
                                    <span aria-hidden="true">{w.href.startsWith("mailto:") ? "→" : "↗"}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="contact-turn">
                    <button type="button" aria-label="Previous logo" onClick={() => step(-1)} data-dir="prev" />
                    <button type="button" aria-label="Next logo" onClick={() => step(1)} data-dir="next" />
                </div>
            </div>
        </section>
    );
}
