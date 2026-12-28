import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Kart Smash Ridge — 3D Kart Battle Arena",
  description:
    "Play Kart Smash Ridge free in your browser: smash rival karts with rockets, bombs and shields across Frost Ring, Canyon Cross and Sugar S-Curve. Solo vs bots or online rooms with friends — no download.",
  alternates: { canonical: "/games/kart-smash" },
  openGraph: {
    title: "Kart Smash Ridge | Playridge",
    description:
      "3D kart battle arena — grab mystery gift boxes for weapons, shields and boosts, and be first to 8 KOs. Solo vs bots or online rooms, free in the browser.",
    url: "/games/kart-smash",
    type: "website",
    images: ["/art/kart-smash.webp"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Kart Smash Ridge | Playridge",
    description:
      "Smash rival karts across Frost Ring, Canyon Cross and Sugar S-Curve. Solo vs bots or online rooms — free, no download.",
    images: ["/art/kart-smash.webp"],
  },
};

export default function KartSmashLayout({ children }: { children: React.ReactNode }) {
  return children;
}
