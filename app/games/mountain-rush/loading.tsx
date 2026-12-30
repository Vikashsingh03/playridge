export default function Loading() {
  return (
    <main
      aria-label="Loading Mountain Rush 3D"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999,
        overflow: "hidden",
        background: "#0a1424",
        color: "#fff",
        fontFamily: "'Outfit Variable', sans-serif",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/art/mountain-rush.webp"
        alt=""
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: "center",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg,rgba(7,14,24,.25) 0%,rgba(7,14,24,0) 40%,rgba(7,14,24,.78) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 44,
          textAlign: "center",
          fontWeight: 900,
          letterSpacing: ".28em",
          fontSize: 14,
          color: "#d9f99d",
          textShadow: "0 2px 14px rgba(0,0,0,.8)",
        }}
      >
        LOADING THE PASS…
      </div>
    </main>
  );
}
