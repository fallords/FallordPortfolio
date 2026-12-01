import Link from "next/link";
import Explore from "./Explore";

/*
 * Only real work belongs here: the two apps are live, and the wearable was
 * built and tested on real hardware for the thesis. Add an entry when a
 * project actually exists; placeholders read worse than a short list.
 *
 * Every feature below is read off the project's own source. For S.E.R.A.
 * (api/app.py), the limits, the summary rule, the follow-up memory and the
 * model chain are the values in the code, not marketing copy. For the CV
 * maker, the templates, the page guides, the local drafts and the AI being
 * off by default are what its lib/ and components/ do. For the wearable, the
 * threshold, the drop-test peak, the radio and the alarm are the thesis's
 * own numbers (see figures/lora/model.ts).
 *
 * In the 3D world (World.tsx) each project stands as a rune stone with its own sigil burning in it.
 *
 * A description's last two words are joined by a non-breaking space: on a
 * phone, text-pretty would otherwise still leave "Indonesian." on its own.
 */
type Project = {
    title: string;
    subtitle: string;
    description: string;
    href: string;
    /** What the button says; an external link gets ↗, a page of this site →. */
    action: string;
    year: string;
    type: string;
    /** A deployed app anyone can open now. */
    live?: boolean;
    stack: string[];
    features: { title: string; desc: string; chain?: string[] }[];
};

const projects: Project[] = [
    {
        title: "Free AI CV Maker",
        subtitle: "A CV builder that runs in the browser",
        description:
            "You fill in a form, and the preview lays your CV out on A4 pages as you type. Then you save it as a PDF from the print dialog, with selectable text and no watermark. It’s free and needs no account. The app is in English and Indonesian.",
        href: "https://fallord-cv-maker.vercel.app/",
        action: "Open the app",
        year: "2026",
        type: "Web app",
        live: true,
        stack: ["Next.js", "React", "TypeScript", "Tailwind CSS", "Vitest", "Playwright", "Vercel"],
        features: [
            {
                title: "Three templates",
                desc: "ATS Minimal, Modern Professional and Graduate. All three use the same details, so you can switch at any time.",
            },
            {
                title: "Page guides",
                desc: "Dashed lines in the preview show roughly where each printed page will end, next to a page count.",
            },
            {
                title: "Stays on your device",
                desc: "Drafts save to the browser as you type and come back after a refresh. There’s no server. Export to JSON to keep a copy.",
            },
            {
                title: "Optional AI",
                desc: "A summary rewrite, off by default. It asks before sending any text, and its prompts forbid inventing jobs, dates or numbers.",
            },
        ],
    },
    {
        title: "S.E.R.A.",
        subtitle: "Smart Emotional Relationship Adviser",
        description:
            "A web app for reading relationship chats. You paste in a conversation or upload screenshots of it, and it writes up the patterns it sees. After that you can keep asking it questions about the result. The app is in Indonesian.",
        href: "https://s-e-r-a-smart-emotional-relationshi.vercel.app/",
        action: "Open the app",
        year: "2026",
        type: "AI web app",
        live: true,
        stack: ["Python", "Flask", "Google Gemini API", "JavaScript", "Canvas", "Vercel"],
        features: [
            {
                title: "Text or screenshots",
                desc: "Paste up to 20,000 characters of chat, or upload up to five screenshots. Gemini reads both.",
            },
            {
                title: "Short summary",
                desc: "The full report can be cut down to two sentences: the main point, and the one thing to keep an eye on.",
            },
            {
                title: "Ask more questions",
                desc: "You can keep asking about the result. It remembers the last six questions and answers.",
            },
            {
                title: "Model fallback",
                desc: "If one Gemini model fails, it tries the next one instead of showing an error.",
                chain: ["2.5-flash", "2.0-flash", "2.5-pro", "2.0-flash-lite"],
            },
        ],
    },
    {
        title: "Fall Alert Wearable",
        subtitle: "My thesis: an emergency alert system for the elderly",
        description:
            "A device worn at the waist in an elderly care home. It detects a fall on its own, has a button for calling help, and reaches the staff over LoRa, so it needs no phone and no Wi-Fi on the wearer. I built it and tested it on real hardware.",
        href: "/writing/lora-emergency-alert-system",
        action: "Read the case study",
        year: "2026",
        type: "Thesis · hardware",
        stack: ["ESP32-C3", "Arduino (C++)", "MPU6050", "LoRa RFM95W", "PHP", "MySQL"],
        features: [
            {
                title: "Fall detection",
                desc: "An MPU6050 reads the acceleration. A magnitude over 23.1 m/s² counts as a fall; in the drop test it peaked at 58.25.",
            },
            {
                title: "Emergency button",
                desc: "A large red button on the front sends an alert by hand.",
            },
            {
                title: "LoRa at 922 MHz",
                desc: "The receiver sounds a buzzer: double beeps for 30 seconds on a fall, one long beep for the button.",
            },
            {
                title: "Dashboard",
                desc: "The receiver posts each event to a server, and the staff see it on a web page.",
            },
        ],
    },
];

/**
 * The projects as stations of the 3D world (World.tsx): one block a screen tall each, its rune stone standing on the
 * side across from its words (alternating), the camera gliding to it as the page scrolls. The words: which
 * project, its name set huge, what it is, what it does, the stack and the way in.
 */
export default function Works() {
    return (
        <section id="work" aria-label="Work" className="w-section shell">
            {projects.map((project, index) => {
                const external = project.href.startsWith("http");
                return (
                    <div
                        key={project.title}
                        data-world="relic"
                        data-seed={index + 1}
                        // All on one side, so a crystal rolls straight up out of the frame and the next straight up into it.
                        data-side="right"
                        data-label={project.title}
                        data-code={`RELIC_${["I", "II", "III", "IV", "V", "VI"][index] ?? index + 1}`}
                        data-meta={`${project.year} · ${project.type}${project.live ? "\nLive" : ""}`}
                        className="w-block"
                    >
                        <div className="w-text">
                            <p className="w-kicker label">
                                Work {String(index + 1).padStart(2, "0")} / {String(projects.length).padStart(2, "0")}
                            </p>
                            <h2 className="w-title display mt-4">{project.title}</h2>
                            <p className="w-lead">{project.subtitle}.</p>
                            <div className="w-actions">
                                {external ? (
                                    <a href={project.href} target="_blank" rel="noopener noreferrer" className="action" data-solid data-cursor="Open">
                                        {project.action} ↗
                                    </a>
                                ) : (
                                    <Link href={project.href} className="action" data-solid data-cursor="Read">
                                        {project.action} →
                                    </Link>
                                )}
                                {/* The whole of it, over the world: every feature with its detail, and what it is built with. */}
                                <Explore title={project.title}>
                                    <p className="label text-[var(--accent)]">
                                        Work {String(index + 1).padStart(2, "0")} · {project.year} · {project.type}
                                    </p>
                                    <h3 className="display explore-title">{project.title}</h3>
                                    <p className="explore-lead">{project.subtitle}.</p>
                                    <p className="explore-desc">{project.description}</p>
                                    <dl className="explore-list">
                                        {project.features.map((f) => (
                                            <div key={f.title}>
                                                <dt className="display">{f.title}</dt>
                                                <dd>
                                                    {f.desc}
                                                    {f.chain && <span className="explore-chain label">{f.chain.join(" → ")}</span>}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                    <p className="label explore-stack">Built with: {project.stack.join(" · ")}</p>
                                </Explore>
                                <p className="label text-[var(--fg-dim)]">
                                    {project.year} · {project.type}
                                    {project.live && <span className="ml-2 text-[var(--live)]">● Live</span>}
                                </p>
                            </div>
                        </div>
                    </div>
                );
            })}
        </section>
    );
}
