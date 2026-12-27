export const dynamic = "force-dynamic";
import type { Metadata, Viewport } from "next";
import "@fontsource/lilita-one/latin-400.css";
import "@fontsource-variable/outfit";
import "./globals.css";
import { site } from "@/lib/games";
import { Arcade } from "@/components/Arcade";
export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: {
    default: "Playridge – Free 3D Browser Games",
    template: "%s | Playridge",
  },
  description:
    "Play original 3D arcade games on mobile or desktop. Dodge flying slippers, outsmart hostel wardens, race a rickshaw through rush hour and outrun a ghost.",
  alternates: { canonical: "/" },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    title: "PlayRidge",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    siteName: "Playridge",
    title: "Playridge – Play at the Top",
    type: "website",
    images: ["/art/feature.jpg"],
  },
};
export const viewport: Viewport = {
  themeColor: "#0B1026",
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Arcade>{children}</Arcade>
      </body>
    </html>
  );
}
