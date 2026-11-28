import type { CSSProperties } from "react";
import CopyEmail from "./CopyEmail";
import ContactForm from "./ContactForm";
import { Chars } from "./motion/Split";
import { EMAIL, SOCIALS } from "@/lib/site";
import "./contact.css";

/*
 * The last station of the 3D world (World.tsx): the globe turning beside the words, signals arcing out from
 * Indonesia; the words are the address in green, rising letter by letter, the links, and a short form that writes
 * the email for you and opens it in your mail app.
 */
export default function Contact() {
    const [name, host] = EMAIL.split("@");
    return (
        <section id="contact" aria-label="Contact" className="w-section shell">
            <div data-world="globe" data-side="right" data-label="CONTACT" data-name="INDONESIA · UTC+7" data-meta={"OPEN TO WORK\nREPLIES BY EMAIL"} className="w-block">
                <div className="w-text">
                    <p className="w-kicker label">Contact · open to work</p>
                    <h2 className="w-title display mt-4">Let’s build something</h2>
                    <p className="w-lead">Want to work together, or just ask something? Send me an email.</p>
                    <a
                        data-reveal
                        data-cursor="Write"
                        aria-label={EMAIL}
                        style={{ "--step": "0.9%" } as CSSProperties}
                        href={`mailto:${EMAIL}`}
                        // Sized to its column so the address fits on one line down to ~360px; below that it may break, but only after the "@".
                        className="contact-address display mt-6 inline-block leading-[1]"
                    >
                        <Chars text={`${name}@`} />
                        <wbr />
                        <Chars text={host} start={name.length + 1} />
                    </a>
                    <ul className="label mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                        <li>
                            <CopyEmail />
                        </li>
                        {SOCIALS.map((s) => (
                            <li key={s.label}>
                                <a href={s.href} target="_blank" rel="noopener noreferrer" className="link text-[var(--fg)]">
                                    {s.label} ↗
                                </a>
                            </li>
                        ))}
                    </ul>
                    <div className="contact-form-box mt-8">
                        <ContactForm />
                    </div>
                </div>
            </div>
        </section>
    );
}
