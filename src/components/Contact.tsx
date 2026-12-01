"use client";

import { useEffect, useState } from "react";
import { EMAIL, SOCIALS } from "@/lib/site";
import "./contact.css";

/*
 * The last station of the 3D world (World.tsx), reached by coming down through a portal of stone rings: motes of light
 * standing on a plinth in the mark of one way to reach me, which the arrows round it change (world/stations/contact.ts
 * listens for the "contact-logo" event). The one link is the way in view, under the mark; the words beside it only say
 * what it is for.
 */
const WAYS = [{ label: "Email", href: `mailto:${EMAIL}` }, ...SOCIALS];

export default function Contact() {
    const [way, setWay] = useState(0);
    const step = (d: number) => setWay((w) => (w + d + WAYS.length) % WAYS.length);
    useEffect(() => {
        window.dispatchEvent(new CustomEvent("contact-logo", { detail: way }));
    }, [way]);
    const current = WAYS[way]!;
    const external = !current.href.startsWith("mailto:");
    return (
        <section id="contact" aria-label="Contact" className="w-section shell">
            <div data-world="motes" data-side="right" data-label="Through the gate" className="w-block">
                <div className="w-text">
                    <p className="w-kicker label">Contact · open to work</p>
                    <h2 className="w-title display mt-4">Let’s build something</h2>
                    <p className="w-lead">Want to work together, or just ask something? Pick a way below.</p>
                </div>
                {/* Round the mark of motes, as igloo's end: an arrow either side, and under it the way in view between its neighbours. */}
                <div role="group" aria-label="Ways to reach me" className="contact-dial">
                    <button type="button" aria-label="Previous contact" onClick={() => step(-1)} className="contact-dial-arrow" data-dir="prev">
                        <span aria-hidden="true" />
                    </button>
                    <button type="button" aria-label="Next contact" onClick={() => step(1)} className="contact-dial-arrow" data-dir="next">
                        <span aria-hidden="true" />
                    </button>
                    <div className="contact-dial-names label">
                        <span aria-hidden="true" className="contact-dial-side">
                            {WAYS[(way + WAYS.length - 1) % WAYS.length]!.label}
                        </span>
                        <a
                            aria-live="polite"
                            data-logo={current.label.toLowerCase()}
                            href={current.href}
                            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                            className="contact-dial-current"
                        >
                            {current.label}
                            {external ? " ↗" : ""}
                        </a>
                        <span aria-hidden="true" className="contact-dial-side">
                            {WAYS[(way + 1) % WAYS.length]!.label}
                        </span>
                    </div>
                </div>
            </div>
        </section>
    );
}
