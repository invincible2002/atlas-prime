import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ATLAS PRIME — Global Intelligence Network",
    short_name: "ATLAS PRIME",
    description:
      "Discover. Analyze. Understand. Interactive 3D Earth, precision village/PIN/street search, and live global intelligence.",
    start_url: "/",
    display: "standalone",
    background_color: "#03060d",
    theme_color: "#03060d",
    orientation: "any",
    categories: ["navigation", "news", "education", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
