import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Newby Site",
    short_name: "Newby Site",
    description: "Drawings, RAMS, sign-offs and timesheets for Newby Decking Services Ltd.",
    start_url: "/",
    display: "standalone",
    background_color: "#eef0f4",
    theme_color: "#0d0f12",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
