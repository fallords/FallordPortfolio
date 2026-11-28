import { experience } from "@/content/experience";

/**
 * Where I have worked, as one station of the 3D world (World.tsx): the four kinds of work standing in a row beside
 * the words, and the roles as a list set large, newest first: when, the title and organisation, what was done.
 */
export default function Experience() {
    if (experience.length === 0) return null;
    const since = experience[experience.length - 1]!.start.slice(-4);
    return (
        <section id="experience" aria-label="Experience" className="w-section shell">
            <div data-world="roles" data-side="right" data-label="EXPERIENCE" data-name={`${experience.length} ROLES`} data-meta={`SINCE ${since}
REMOTE · ON-SITE`} className="w-block">
                <div className="w-text">
                    <p className="w-kicker label">
                        Experience · {experience.length} roles since {since}
                    </p>
                    <h2 className="w-title display mt-4">Where I’ve worked</h2>
                    <ol className="w-list">
                        {experience.map((role) => {
                            // A role that began and ended in one month shows that month once.
                            const dates = role.end === role.start ? role.start : `${role.start} – ${role.end ?? "now"}`;
                            return (
                                <li key={`${role.org}-${role.start}`}>
                                    <span className="w-list-head">
                                        <span>{role.title}</span>
                                        <span className="label tabular-nums text-[var(--fg-dim)]">{dates}</span>
                                    </span>
                                    <span className="text-sm text-[var(--fg-soft)]">
                                        {role.org} · {role.type} · {role.place}
                                    </span>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            </div>
        </section>
    );
}
