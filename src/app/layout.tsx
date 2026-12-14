import "./globals.css";
import "leaflet/dist/leaflet.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "MtaaMove — Flood Early Warning & Mobility",
  description: "Urban flood detection, early warning and mobility assistance for the Nairobi Metropolitan Area (prototype).",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f1d38" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
