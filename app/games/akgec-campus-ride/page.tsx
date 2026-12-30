import Link from "next/link";
import Controls from "./Controls";

export const metadata = {
  title: "AKGEC Campus Ride — PlayRidge",
  description:
    "Explore the AKGEC campus in 3D — Sanchi Street, Main Gate, Library, hostels and more, right in your browser.",
};

export default function AkgecCampusRidePage() {
  return (
    <main style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#101c2b", zIndex: 999 }}>
      <iframe
        id="akgec-frame"
        title="PlayRidge AKGEC Campus Ride"
        src="/akgec-campus-ride/index.html"
        allow="fullscreen; autoplay"
        allowFullScreen
        autoFocus
        style={{ width: "100%", height: "100%", border: 0, display: "block" }}
      />
      <Controls />
      <Link
        href="/"
        aria-label="Exit to PlayRidge home"
        style={{
          position: "absolute", left: 14, bottom: 182, zIndex: 6, color: "#eaf6ff",
          background: "rgba(10,20,36,.82)", border: "1.5px solid rgba(163,230,53,.75)",
          borderRadius: 999, padding: "8px 18px", fontSize: 13, fontWeight: 900,
          letterSpacing: ".12em", textDecoration: "none",
        }}
      >
        EXIT
      </Link>
    </main>
  );
}
