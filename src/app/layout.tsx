import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/layout/Providers";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://atlas-prime-three.vercel.app"),
  title: {
    default: "ATLAS PRIME — Global Intelligence & Analytics Network",
    template: "%s | ATLAS PRIME",
  },
  description:
    "Discover. Analyze. Understand. Explore Earth in interactive 3D with verified global datasets covering countries, economics, live weather, natural events, orbital satellites, news, and AI-assisted analysis.",
  openGraph: {
    title: "ATLAS PRIME — Global Intelligence & Analytics Network",
    description:
      "Discover. Analyze. Understand. Interactive 3D Earth, precision village/PIN/street search, and live verified global intelligence.",
    siteName: "ATLAS PRIME",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ATLAS PRIME — Global Intelligence & Analytics Network",
    description: "Discover. Analyze. Understand. Interactive 3D Earth and verified global intelligence.",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  keywords: [
    "ATLAS PRIME",
    "global intelligence",
    "3D Earth",
    "world analytics",
    "live weather",
    "satellite telemetry",
    "geopolitical data",
  ],
};

export const viewport: Viewport = {
  themeColor: "#03060d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased bg-[#03060d] text-[#f0f6ff] selection:bg-cyan-400/30 selection:text-white">
        <a href="#main-content" className="skip-link visually-hidden">
          Skip to main content
        </a>
        <Providers>
          <div className="min-h-screen flex flex-col">
            <SiteHeader />
            <main id="main-content" className="flex-1">
              {children}
            </main>
            <SiteFooter />
          </div>
        </Providers>
      </body>
    </html>
  );
}
