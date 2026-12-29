export default function Loading() {
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999,
        background:
          "radial-gradient(ellipse at 50% 68%, rgba(124,58,237,.5), transparent 55%), linear-gradient(180deg,#05081C,#0B1233 58%,#160B33)",
        fontFamily: "'Lilita One', sans-serif",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "3.2%",
          bottom: "6.5%",
          display: "flex",
          alignItems: "flex-end",
          gap: 16,
          color: "#fff",
          maxWidth: "72vw",
        }}
      >
        <svg
          width="78"
          height="78"
          viewBox="0 0 100 100"
          aria-hidden="true"
          style={{
            flex: "none",
            animation: "ksloadspin 0.9s linear infinite",
            filter: "drop-shadow(6px 8px 0 rgba(125,211,252,.55))",
          }}
        >
          <circle cx="50" cy="50" r="47" fill="#0B1220" />
          <circle cx="50" cy="50" r="38" fill="#1E293B" />
          <circle cx="50" cy="50" r="24" fill="#334155" />
          <circle cx="50" cy="50" r="13" fill="#E2E8F0" />
          <circle cx="50" cy="50" r="6" fill="#F8FAFC" />
        </svg>
        <span style={{ minWidth: 0, paddingBottom: 2 }}>
          <span
            style={{
              display: "block",
              fontSize: "clamp(26px, 7vh, 38px)",
              fontStyle: "italic",
              letterSpacing: ".02em",
              whiteSpace: "nowrap",
              textShadow: "0 3px 0 rgba(4,32,96,.55)",
            }}
          >
            Loading the arena…
          </span>
          <span
            style={{
              display: "block",
              width: "min(48vw, 430px)",
              height: 15,
              marginTop: 8,
              borderRadius: 999,
              border: "3px solid rgba(125,211,252,.95)",
              background: "rgba(7,28,63,.85)",
              overflow: "hidden",
            }}
          >
            <span
              style={{
                display: "block",
                height: "100%",
                borderRadius: 999,
                background: "linear-gradient(90deg,#22D3EE,#A3E635,#FDE047)",
                animation: "ksloadbar 1.6s ease-in-out infinite",
              }}
            />
          </span>
        </span>
      </div>
      <div
        style={{
          position: "absolute",
          right: 26,
          bottom: 20,
          color: "#fff",
          textAlign: "left",
          lineHeight: 1,
          textShadow: "0 3px 0 rgba(4,32,96,.55)",
        }}
      >
        <svg width="72" height="28" viewBox="0 0 86 34" aria-hidden="true">
          <path
            d="M4 30 L26 8 L38 20 L50 4 L82 30"
            fill="none"
            stroke="#fff"
            strokeWidth="5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <div style={{ fontSize: 25 }}>PlayRidge</div>
      </div>
      <a
        href="/"
        style={{
          position: "absolute", left: "50%", top: "38%", transform: "translateX(-50%)",
          color: "#fff", background: "rgba(10,16,34,.85)", border: "2px solid #38E8FF",
          borderRadius: 999, padding: "10px 22px", fontSize: 16, fontWeight: 900,
          textDecoration: "none", opacity: 0, pointerEvents: "none",
          animation: "ksloadescape .4s ease 6s forwards",
        }}
      >
        Taking long? Tap to open PlayRidge home
      </a>
      <style>
        {
          "@keyframes ksloadspin{to{transform:rotate(360deg)}}@keyframes ksloadbar{0%{width:18%}55%{width:62%}100%{width:88%}}@keyframes ksloadescape{to{opacity:1;pointer-events:auto}}"
        }
      </style>
    </main>
  );
}
