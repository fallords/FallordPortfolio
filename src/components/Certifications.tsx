"use client";

import { useCallback, useState } from "react";
import CertificateLightbox from "./CertificateLightbox";
import Explore from "./Explore";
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
                data-world="seals"
                data-count={TOTAL}
                // The scans and names, in the order listed, for the frames in the 3D world (world/stations/certs.ts).
                data-images={JSON.stringify(ORDERED.map((c) => c.image ?? ""))}
                data-names={JSON.stringify(ORDERED.map((c) => c.name))}
                data-side="right"
                data-label="The archive"
                className="w-block"
            >
                <div className="w-text">
                    <p className="w-kicker label">
                        Certificates · {TOTAL} from {ISSUERS} institutions · {SPAN}
                    </p>
                    <h2 className="w-title display mt-4">Kept learning</h2>
                    <p className="w-lead">
                        {TOTAL} certificates from {ISSUERS} institutions, {SPAN}. Open one to see it full size.
                    </p>
                    <div className="w-actions">
                        <Explore title="Certificates" label="See them all">
                            <p className="label text-[var(--accent)]">
                                Certificates · {TOTAL} from {ISSUERS} institutions · {SPAN}
                            </p>
                            <h3 className="display explore-title">Kept learning</h3>
                    <ul className="w-list">
                        {ORDERED.map((cert, i) => (
                            <li key={cert.name}>
                                <span className="w-list-head">
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            // The full-size view is not in the top layer: the panel steps aside for it.
                                            e.currentTarget.closest("dialog")?.close();
                                            setCur(i);
                                            setOpen(true);
                                        }}
                                        className="text-left text-[1.0625rem] transition-colors hover:text-[var(--accent)]"
                                        data-cursor="View"
                                        data-pick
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
                        </Explore>
                    </div>
                </div>
            </div>

            <CertificateLightbox cert={ORDERED[cur]} open={open} index={cur} total={TOTAL} onClose={onClose} onStep={step} />
        </section>
    );
}
