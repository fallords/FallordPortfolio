import Explore from "./Explore";
import { experience, type Role } from "@/content/experience";

/** A role that began and ended in one month shows that month once. */
const dates = (role: Role) => (role.end === role.start ? role.start : `${role.start} – ${role.end ?? "now"}`);

/**
 * Where I have worked, as one station of the 3D world (World.tsx): a winding stair with a landing for each role beside the
 * words, which name the role whose landing is in front, and the roles as a list set large, newest first: when, the title and organisation, what was done.
 */
export default function Experience() {
    if (experience.length === 0) return null;
    const since = experience[experience.length - 1]!.start.slice(-4);
    return (
        <section id="experience" aria-label="Experience" className="w-section shell">
            <div data-world="stair" data-count={experience.length} data-dates={experience.map((r) => r.start).join("|")} data-side="right" data-label="The stair" className="w-block">
                <div className="w-text">
                    <p className="w-kicker label">
                        Experience · {experience.length} roles since {since}
                    </p>
                    <h2 className="w-title display mt-4">Where I’ve worked</h2>
                    <div className="w-lead w-each">
                        {experience.map((role, i) => (
                            <p key={`${role.org}-${role.start}`} data-piece="" data-on={i === 0 ? "" : undefined}>
                                <strong>{role.title}</strong>
                                <br />
                                {role.org}
                                <br />
                                {dates(role)}
                            </p>
                        ))}
                    </div>
                    <div className="w-actions">
                        <Explore title="Experience">
                            <p className="label text-[var(--accent)]">
                                Experience · {experience.length} roles since {since}
                            </p>
                            <h3 className="display explore-title">Where I’ve worked</h3>
                    <ol className="w-list">
                        {experience.map((role) => (
                            <li key={`${role.org}-${role.start}`}>
                                <span className="w-list-head">
                                    <span>{role.title}</span>
                                    <span className="label tabular-nums text-[var(--fg-dim)]">{dates(role)}</span>
                                </span>
                                <span className="text-sm text-[var(--fg-soft)]">
                                    {role.org} · {role.type} · {role.place}
                                </span>
                            </li>
                        ))}
                    </ol>
                        </Explore>
                    </div>
                </div>
            </div>
        </section>
    );
}
