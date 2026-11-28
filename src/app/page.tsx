import Hero from "@/components/Hero";
import Works from "@/components/Works";
import Experience from "@/components/Experience";
import About from "@/components/About";
import Certifications from "@/components/Certifications";
import Writing from "@/components/Writing";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";
import SmoothScroll from "@/components/SmoothScroll";
import World from "@/components/World";
import ErrorBoundary from "@/components/ErrorBoundary";
import FallbackNotice from "@/components/FallbackNotice";

export default function Home() {
    return (
        <>
            <main className="page-main">
                <SmoothScroll />
                {/* One 3D world behind every section after the hero; each block marked data-world is a station in it. */}
                <World />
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
            <Footer />
        </>
    );
}
