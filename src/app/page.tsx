import Hero from "@/components/Hero";
import Works from "@/components/Works";
import Experience from "@/components/Experience";
import About from "@/components/About";
import Certifications from "@/components/Certifications";
import Writing from "@/components/Writing";
import Contact from "@/components/Contact";
import World from "@/components/World";
import ErrorBoundary from "@/components/ErrorBoundary";
import FallbackNotice from "@/components/FallbackNotice";
import WorldFailed from "@/components/WorldFailed";

export default function Home() {
    return (
        <>
            <main className="page-main">
                {/* One 3D world as a stage that does not scroll (igloo.inc): each block marked data-world is a station in it. */}
                <ErrorBoundary fallback={<WorldFailed />}>
                    <World />
                </ErrorBoundary>
                <Hero />
                <Works />
                <Experience />
                {/* The two sections run in the browser; if one fails, it says so in its place and the rest stays. */}
                <ErrorBoundary
                    fallback={
                        <section id="about" className="shell py-16">
                            <FallbackNotice message="This section couldn’t be shown just now." />
                        </section>
                    }
                >
                    <About />
                </ErrorBoundary>
                <ErrorBoundary
                    fallback={
                        <section id="certificates" className="shell py-16">
                            <FallbackNotice message="The certificates couldn’t be shown just now." />
                        </section>
                    }
                >
                    <Certifications />
                </ErrorBoundary>
                <Writing />
                <Contact />
            </main>
        </>
    );
}
