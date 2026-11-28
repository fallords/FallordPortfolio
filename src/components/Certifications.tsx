"use client";

import { useCallback, useState } from "react";
import CertificateLightbox from "./CertificateLightbox";
import { certifications, type Certification } from "@/content/certifications";

/*
 * Fields grouped into the four areas they actually cover. Anything with a
 * field not listed here still shows up, under "Other", so adding a
 * certificate never makes one silently disappear.
 */
const GROUPS = [
    { label: "Cloud & AI", fields: ["AI Engineering", "Generative AI", "Artificial Intelligence", "Cloud Infrastructure"] },
    { label: "Computer science", fields: ["Computer Science", "Programming"] },
    { label: "Earth observation", fields: ["Remote Sensing"] },
    { label: "Psychology & society", fields: ["Psychology", "Political Science", "Safeguarding"] },
];
const groupOf = (cert: Certification) => GROUPS.find((g) => g.fields.includes(cert.field ?? ""))?.label ?? "Other";

/* Ordered by area; the order they are listed is the order the numbers and the full-size view step through. */
const ORDERED: Certification[] = [...GROUPS.map((g) => g.label), "Other"].flatMap((label) => certifications.filter((c) => groupOf(c) === label));
const TOTAL = ORDERED.length;
const ISSUERS = new Set(ORDERED.map((c) => c.issuer)).size;
const YEARS = ORDERED.map((c) => Number(c.year)).filter(Boolean);
const IMAGES = ORDERED.map((c) => c.image);
const SPAN = YEARS.length ? `${Math.min(...YEARS)}–${Math.max(...YEARS)}` : "";

/**
 * The certificates as one station of the 3D world (World.tsx): their scans fanned out on cards beside the words,
 * and every one listed large, grouped by area. Pressing one opens it full size (the arrow keys step through all of
 * them from there); the issuer's own check is beside it.
 */
export default function Certifications() {
    const [open, setOpen] = useState(false);
    const [cur, setCur] = useState(0);
    const onClose = useCallback(() => setOpen(false), []);
    const step = useCallback((d: 1 | -1) => setCur((i) => (i + d + TOTAL) % TOTAL), []);
    if (TOTAL === 0) return null;

    return (
        <section id="certificates" aria-label="Certificates" className="w-section shell">
            <div
                data-world="certs"
                data-images={JSON.stringify(IMAGES.filter(Boolean))}
                data-side="right"
                data-label="CERTIFICATES"
                data-name={`${TOTAL} FROM ${ISSUERS} INSTITUTIONS`}
                data-meta={`${SPAN}
CLICK A NAME TO VIEW`}
                className="w-block"
            >
                <div className="w-text">
                    <p className="w-kicker label">
                        Certificates · {TOTAL} from {ISSUERS} institutions · {SPAN}
                    </p>
                    <h2 className="w-title display mt-4">Kept learning</h2>
                    <ul className="w-list">
                        {ORDERED.map((cert, i) => (
                            <li key={cert.name}>
                                <span className="w-list-head">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCur(i);
                                            setOpen(true);
                                        }}
                                        className="text-left text-[1.0625rem] transition-colors hover:text-[var(--accent)]"
                                        data-cursor="View"
                                    >
                                        {cert.name}
                                    </button>
                                    {cert.url && (
                                        <a href={cert.url} target="_blank" rel="noopener noreferrer" className="link label text-[var(--fg-dim)]">
                                            Verify ↗
                                        </a>
                                    )}
                                </span>
                                <span className="label text-[var(--fg-dim)]">
                                    {groupOf(cert)} · {cert.issuer} · {cert.year}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            <CertificateLightbox cert={ORDERED[cur]} open={open} index={cur} total={TOTAL} onClose={onClose} onStep={step} />
        </section>
    );
}
