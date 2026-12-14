import { Fragment } from "react";
import Link from "next/link";
import { essaysByYear, type Essay } from "@/content/writing";

/**
 * A title page, set the way a printed preprint's is: paper stock, the
 * status line along the top, title and author on the page. It is the one
 * light surface on the site, which is the point — it is a different kind of
 * work from everything around it.
 */
export function Cover({ essay }: { essay: Essay }) {
    /*
     * Type and margins are sized in container units (cqw), as fractions of the
     * cover's own width, so it scales like a printed page and the title can
     * never overflow the sheet at any column width.
     *
     * From 12rem wide the small print keeps a legible floor. Narrower than
     * that (the thumbnail beside the title on a phone) the floor would push
     * the page past its own bottom edge, so the cover simply shrinks, like a
     * page seen from further away, and drops its subtitle and ORCID line; the
     * title and details sit right beside it anyway.
     *
     * It is only the page, with no link; the piece's own page shows it beside
     * the title.
     */
    return (
        <span className="@container block">
            <span className="flex aspect-[3/4] flex-col overflow-hidden bg-[var(--paper)] p-[8.5cqw] text-[var(--ink)] shadow-[0_16px_32px_-10px_rgba(0,0,0,0.7)] transition-transform duration-500 ease-out group-hover:-translate-y-1.5 @min-[12rem]:shadow-[0_24px_48px_-12px_rgba(0,0,0,0.7)]">
                <span className="flex justify-between border-b border-[var(--ink)]/25 pb-[2.5cqw] font-mono text-[3.5cqw] text-[var(--ink)]/70 @min-[12rem]:text-[max(9px,3.5cqw)]">
                    <span>{essay.label ?? "Essay"}</span>
                    <span>{essay.year}</span>
                </span>

                <span className="mt-[8cqw] text-[3.9cqw] text-[var(--ink)]/60 @min-[12rem]:text-[max(9px,3.9cqw)]">{essay.field}</span>
                <span className="mt-[2.5cqw] font-display text-[8.4cqw] font-bold leading-[1.08] tracking-[-0.02em]">{essay.title}</span>
                {essay.subtitle && (
                    <span className="mt-[4cqw] hidden text-[4.6cqw] leading-snug text-[var(--ink)]/75 @min-[12rem]:block">
                        {essay.subtitle}
                    </span>
                )}

                <span className="mt-auto border-t border-[var(--ink)]/25 pt-[4cqw]">
                    <span className="block text-[4.2cqw] font-medium @min-[12rem]:text-[max(10px,4.2cqw)]">Fadhlan Bani Nugraha</span>
                    {essay.orcid && (
                        <span className="mt-0.5 hidden font-mono text-[max(9px,3.5cqw)] text-[var(--ink)]/60 @min-[12rem]:block">ORCID {essay.orcid}</span>
                    )}
                </span>
            </span>
        </span>
    );
}
const readLabel = (essay: Essay) => (essay.label === "Case study" ? "Read the case study" : "Read the essay");


/** The opening of a piece, a paragraph a line, as much as the book's five open pages hold. */
const opening = (essay: Essay) =>
    (essay.inside ?? essay.body)
        .map((p) => p.replace(/^(## |> )/, ""))
        .join("\n")
        .slice(0, 4500);

/** One piece's words: its facts in one line, its title (the link), its one sentence and the two ways in. */
function PieceText({ essay }: { essay: Essay }) {
    const href = `/writing/${essay.slug}`;
    const facts = [essay.year, essay.field, `${essay.readingTime} read`];
    return (
        <>
            {/* One line, broken only between the facts; the dot goes down with the fact after it, never left hanging. */}
            <p className="label text-[var(--fg-dim)]">
                {facts.map((fact, i) => (
                    <Fragment key={fact}>
                        {i > 0 && " "}
                        <span className="whitespace-nowrap">
                            {i > 0 && <span aria-hidden="true">· </span>}
                            {fact}
                        </span>
                    </Fragment>
                ))}
            </p>
            <h2 className="w-title w-title-long display mt-3 min-w-0 wrap-anywhere">
                <Link href={href} className="transition-colors hover:text-[var(--accent)]">
                    {essay.title}
                </Link>
            </h2>
            <p className="w-lead">{essay.summary}</p>
            <p className="mt-6 flex items-center gap-x-5">
                <Link href={href} aria-label={`${readLabel(essay)}: ${essay.title}`} className="action" data-solid data-press>
                    {readLabel(essay)} →
                </Link>
                {essay.pdfUrl && (
                    <a
                        href={essay.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Download the PDF of ${essay.title}`}
                        className="label link flex min-h-11 items-center whitespace-nowrap text-[var(--fg-soft)]"
                    >
                        PDF ↗
                    </a>
                )}
            </p>
        </>
    );
}

/**
 * The pieces as stations of the 3D world (World.tsx), newest first: one block each, a book open at
 * its first pages beside the words, the camera gliding to it as the page scrolls.
 */
export default function Writing() {
    if (essaysByYear.length === 0) return null;
    return (
        <section id="writing" aria-label="Writing" className="w-section shell">
            {essaysByYear.map((essay, i) => (
                <div
                    key={essay.slug}
                    data-world="tome"
                    data-seed={i + 1}
                    data-side={i % 2 ? "left" : "right"}
                    data-label={essay.title}
                    // What the book in the 3D world is printed with (world/stations/writing.ts): its title page and first pages.
                    data-kind={essay.label ?? "Essay"}
                    data-year={essay.year}
                    data-subtitle={essay.subtitle}
                    data-text={opening(essay)}
                    className="w-block"
                >
                    <div className="w-text">
                        <p className="w-kicker label">
                            Writing {String(i + 1).padStart(2, "0")} / {String(essaysByYear.length).padStart(2, "0")} · {essay.label ?? "Essay"}
                        </p>
                        <div className="mt-4">
                            <PieceText essay={essay} />
                        </div>
                    </div>
                </div>
            ))}
        </section>
    );
}
