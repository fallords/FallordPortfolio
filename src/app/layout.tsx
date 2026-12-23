import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import "@/components/motion/motion.css";
import { SITE_URL } from "@/lib/site";
import CommandPalette from "@/components/CommandPalette";
import IntroScreen from "@/components/IntroScreen";
import PageLoading from "@/components/PageLoading";
import ErrorBoundary from "@/components/ErrorBoundary";
import { BOOT_SCRIPT } from "@/lib/intro";

// The one face of the site, for headings and text alike, as on igloo.inc.
const text = IBM_Plex_Mono({
  variable: "--font-text",
  subsets: ["latin"],
  weight: ["400", "500"],
});

// Pinch-zoom stays enabled (WCAG 1.4.4) — no maximumScale, no userScalable.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#37425a",
};

const TITLE = "Fadhlan Bani · Developer & designer";
const DESCRIPTION =
  "Fadhlan Bani is a developer and designer in Indonesia. He builds software for the web, AI and small hardware, and designs what he builds.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "Fadhlan Bani",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The boot script sets data-* on <html> before React hydrates it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body
        className={`${text.variable} font-sans antialiased`}
      >
        <IntroScreen />
        <ErrorBoundary>
          <PageLoading />
        </ErrorBoundary>
        {children}
        {/* Extras: if one of them breaks, the page goes on without it. */}
        <ErrorBoundary>
          <CommandPalette />
        </ErrorBoundary>
      </body>
    </html>
  );
}
