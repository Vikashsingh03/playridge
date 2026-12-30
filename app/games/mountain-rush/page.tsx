import Link from "next/link";

export const metadata = {
  title: "Mountain Rush 3D — PlayRidge",
  description:
    "24 km of golden-hour mountain roads. Free Drive, Time Trial and Road Race against five rivals, right in your browser.",
};

export default function MountainRushPage() {
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        background: "#101c2b",
      }}
    >
      <iframe
        title="PlayRidge Mountain Rush 3D"
        src="/mountain-rush/index.html"
        allow="fullscreen; autoplay"
        allowFullScreen
        style={{ width: "100%", height: "100%", border: 0, display: "block" }}
      />
      <Link
        href="/"
        aria-label="Exit to PlayRidge home"
        style={{
          position: "absolute",
          left: 14,
          bottom: 14,
          zIndex: 5,
          color: "#eaf6ff",
          background: "rgba(10,20,36,.82)",
          border: "1.5px solid rgba(163,230,53,.75)",
          borderRadius: 999,
          padding: "8px 18px",
          fontSize: 13,
          fontWeight: 900,
          letterSpacing: ".12em",
          textDecoration: "none",
        }}
      >
        EXIT
      </Link>
    </main>
  );
}
