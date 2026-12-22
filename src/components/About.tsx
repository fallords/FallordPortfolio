import Explore from "./Explore";

/*
 * Each capability carries the tools it is done with, so there is no separate
 * "Tools I use" list to cross-reference. All sixteen tools are here, each
 * under the one place it is used. `work` is where it was done, read off the
 * Work and Experience entries; nothing here is claimed that is not there.
 */
const services: { title: string; desc: string; tools: string[]; work: [string, string][] }[] = [
    {
        title: "Code",
        desc: "I write software in TypeScript, Python and C++: web apps and the servers behind them, tools built on AI models, and firmware for small boards.",
        tools: ["Next.js", "React", "TypeScript", "Tailwind CSS"],
        work: [
            ["Free AI CV Maker", "A Next.js app that lays a CV out on A4 pages as you type, saved as a PDF with selectable text."],
            ["S.E.R.A.", "A Flask app that reads pasted chats and screenshots and writes up the patterns in them."],
        ],
    },
    {
        title: "Design",
        desc: "Before I write any code, I work out the layout, the screens and what happens between them, usually in Figma.",
        tools: ["Figma"],
        work: [
            ["LMS Jabar", "Prototyped in Figma before it was built and deployed in Next.js."],
            ["Ministry of Transportation", "A redesign of the public website: new content, the agency's colours, a layout for every screen size."],
        ],
    },
    {
        title: "Systems",
        desc: "Behind the screens, I plan APIs and databases (with DFDs and ERDs), set up Linux servers, and test things properly before they go live.",
        tools: ["PHP", "MySQL", "Linux (Ubuntu, Apache)", "Vercel"],
        work: [
            ["LMS Jabar and Sipalawa", "Documented with DFDs and use case diagrams, built with cross-functional teams for government use."],
            ["Fall Alert Wearable", "The receiver posts every event to a PHP and MySQL server, and the staff see it on a web page."],
        ],
    },
    {
        title: "AI",
        desc: "Adding AI to a product: chat, text generation, reading images, and connecting to LLM APIs like Gemini.",
        tools: ["Python", "LLM APIs", "Google Gemini"],
        work: [
            ["S.E.R.A.", "Gemini reads both text and screenshots; if one model fails, it tries the next of four."],
            ["AI Evaluator, Outlier", "Tested AI models' responses for accuracy, relevance, instruction following and reasoning."],
        ],
    },
    {
        title: "Hardware",
        desc: "I program ESP32 boards in C++, wire up sensors, and send their data over LoRa to a server and a web dashboard. I’ve put this together and tested it on real hardware.",
        tools: ["ESP32", "Arduino (C++)", "LoRa", "MPU6050"],
        work: [
            ["Fall Alert Wearable", "An ESP32-C3 with an MPU6050 and a LoRa radio at 922 MHz; a fall over 23.1 m/s² raises the alarm."],
            ["Drop test", "Built and tested on real hardware: the drop test peaked at 58.25 m/s²."],
        ],
    },
];

/**
 * What I do, as one station of the 3D world (World.tsx): a device taken apart into the five capabilities beside the words,
 * which name the layer in front, and each set large in a list: what it is, where it was done, the tools.
 */
export default function About() {
    return (
        <section id="about" aria-label="What I do" className="w-section shell">
            <div data-world="stack" data-count={services.length} data-side="left" data-label="The layers" className="w-block">
                <div className="w-text">
                    <p className="w-kicker label">What I do · {services.length} areas</p>
                    <h2 className="w-title display mt-4">From the screen down to the board</h2>
                    <div className="w-lead w-each">
                        {services.map((s, i) => (
                            <p key={s.title} data-piece="" data-on={i === 0 ? "" : undefined}>
                                <strong>{s.title}</strong>
                                <br />
                                {s.tools.join(" · ")}
                            </p>
                        ))}
                    </div>
                    <div className="w-actions">
                        <Explore title="What I do">
                            <p className="label text-[var(--accent)]">What I do · {services.length} areas</p>
                            <h3 className="display explore-title">From the screen down to the board</h3>
                            <dl className="explore-list">
                                {services.map((service) => (
                                    <div key={service.title}>
                                        <dt className="display">{service.title}</dt>
                                        <dd>
                                            {service.desc}
                                            <span className="explore-chain label">{service.tools.join(" · ")}</span>
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </Explore>
                    </div>
                </div>
            </div>
        </section>
    );
}
