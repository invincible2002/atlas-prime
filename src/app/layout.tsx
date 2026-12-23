import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/layout/Providers";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";

export const metadata: Metadata = {
  title: {
    default: "ATLAS PRIME — Global Intelligence & Analytics Network",
    template: "%s | ATLAS PRIME",
  },
  description:
    "Discover. Analyze. Understand. Explore Earth in interactive 3D with verified global datasets covering countries, economics, live weather, natural events, orbital satellites, news, and AI-assisted analysis.",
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
