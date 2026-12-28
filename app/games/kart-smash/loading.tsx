const RACERS: [string, string][] = [
  ["NOVA", "#F5B921"], ["BLAZE", "#FF6A00"], ["PIXEL", "#00D5FF"],
  ["DASH", "#FFC400"], ["TURBO", "#FF7EB6"], ["VORTEX", "#39FF6A"],
];
const MODES = ["SOLO VS BOTS", "ONLINE ROOMS", "90 SEC / 3 MIN", "FIRST TO 8 KOs"];

export default function Loading() {
  return (
    <main
      aria-label="Loading Kart Smash Ridge"
      style={{
        position: "fixed", inset: 0, zIndex: 999, overflow: "hidden",
        background: "linear-gradient(180deg,#04122E,#0B2A5B 58%,#0A3D66)",
        fontFamily: "'Lilita One', sans-serif", color: "#fff",
        display: "flex", flexDirection: "column", justifyContent: "space-between",
        padding: "max(18px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left))",
        boxSizing: "border-box",
      }}
    >
      {/* Arena preview fills the whole screen — no empty top half. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/art/kart-smash.webp" alt="" aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 38%" }}
      />
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(4,18,46,.72) 0%,rgba(4,18,46,.08) 34%,rgba(4,18,46,.12) 55%,rgba(4,18,46,.88) 100%)" }} />

      <header style={{ position: "relative", textAlign: "center" }}>
        <div style={{ fontSize: "clamp(30px, 7vw, 58px)", lineHeight: 1, letterSpacing: ".02em", textShadow: "0 4px 0 rgba(4,32,96,.65)" }}>
          <span style={{ color: "#38BDF8" }}>KART</span>{" "}
          <span style={{ color: "#FF8A1E" }}>SMASH</span>{" "}
          <span style={{ color: "#E2E8F0" }}>RIDGE</span>
        </div>
        <div style={{ marginTop: 6, fontFamily: "'Outfit Variable', sans-serif", fontSize: "clamp(11px, 2.6vw, 14px)", fontWeight: 900, letterSpacing: ".32em", color: "#BAE6FD" }}>
          PLAY AT THE TOP
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 12 }}>
          {MODES.map((m) => (
            <span key={m} style={{ background: "rgba(8,32,84,.78)", border: "1.5px solid rgba(125,211,252,.8)", borderRadius: 999, padding: "4px 12px", fontFamily: "'Outfit Variable', sans-serif", fontSize: 12, fontWeight: 900, letterSpacing: ".08em" }}>{m}</span>
          ))}
        </div>
      </header>

      <section style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: 16, maxWidth: "100%" }}>
        <svg width="78" height="78" viewBox="0 0 100 100" aria-hidden="true"
          style={{ flex: "none", animation: "ksloadspin 0.9s linear infinite", filter: "drop-shadow(6px 8px 0 rgba(125,211,252,.55))" }}>
          <circle cx="50" cy="50" r="47" fill="#0B1220" /><circle cx="50" cy="50" r="38" fill="#1E293B" />
          <circle cx="50" cy="50" r="24" fill="#334155" /><circle cx="50" cy="50" r="13" fill="#E2E8F0" />
          <circle cx="50" cy="50" r="6" fill="#F8FAFC" />
        </svg>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
            <span style={{ fontSize: "clamp(22px, 6vw, 38px)", fontStyle: "italic", letterSpacing: ".02em", textShadow: "0 3px 0 rgba(4,32,96,.55)" }}>
              Loading the arena…
            </span>
            <span className="ks-load-pct" aria-hidden="true" style={{ fontSize: "clamp(20px, 5vw, 32px)", color: "#FDE047", textShadow: "0 3px 0 rgba(4,32,96,.55)" }} />
          </div>
          <div style={{ marginTop: 4, fontSize: 13, fontWeight: 900, letterSpacing: ".18em", color: "#7DD3FC" }}>
            FROST RING · CANYON CROSS · SUGAR S-CURVE
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {RACERS.map(([n, c]) => (
              <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(8,32,84,.72)", border: "1.5px solid rgba(255,255,255,.55)", borderRadius: 999, padding: "3px 11px 3px 5px", fontFamily: "'Outfit Variable', sans-serif", fontSize: 12.5, fontWeight: 900 }}>
                <i style={{ width: 14, height: 14, borderRadius: "50%", border: "2px solid #fff", background: c, flex: "none" }} />{n}
              </span>
            ))}
          </div>
          <div style={{ marginTop: 9, fontFamily: "'Outfit Variable', sans-serif", fontSize: 14, fontWeight: 700, color: "#DCEEFF" }}>
            Tip: Grab a mystery gift box — it may hold a weapon, shield, boost or repair.
          </div>
          <div style={{ width: "min(72vw, 560px)", height: 15, marginTop: 8, borderRadius: 999, border: "3px solid rgba(125,211,252,.95)", background: "rgba(7,28,63,.85)", overflow: "hidden" }}>
            <div style={{ height: "100%", borderRadius: 999, background: "linear-gradient(90deg,#22D3EE,#A3E635,#FDE047)", animation: "ksloadbar 2.6s ease-out forwards" }} />
          </div>
        </div>
        <div style={{ flex: "none", textAlign: "left", lineHeight: 1, textShadow: "0 3px 0 rgba(4,32,96,.55)" }}>
          <svg width="72" height="28" viewBox="0 0 86 34" aria-hidden="true">
            <path d="M4 30 L26 8 L38 20 L50 4 L82 30" fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          <div style={{ fontSize: 25 }}>PlayRidge</div>
        </div>
      </section>

      <a href="/"
        style={{
          position: "absolute", left: "50%", top: "46%", transform: "translateX(-50%)",
          color: "#fff", background: "rgba(10,16,34,.88)", border: "2px solid #38E8FF",
          borderRadius: 999, padding: "10px 22px", fontSize: 16, fontWeight: 900,
          textDecoration: "none", opacity: 0, pointerEvents: "none", whiteSpace: "nowrap",
          animation: "ksloadescape .4s ease 6s forwards",
        }}>
        Taking long? Tap to open PlayRidge home
      </a>
      <style>
        {"@keyframes ksloadspin{to{transform:rotate(360deg)}}" +
          "@keyframes ksloadbar{0%{width:4%}35%{width:42%}70%{width:74%}100%{width:92%}}" +
          ".ks-load-pct::after{content:'4%';animation:ksloadpct 2.6s steps(1,end) forwards}" +
          "@keyframes ksloadpct{0%{content:'4%'}18%{content:'24%'}35%{content:'42%'}52%{content:'58%'}70%{content:'74%'}86%{content:'85%'}100%{content:'92%'}}" +
          "@keyframes ksloadescape{to{opacity:1;pointer-events:auto}}"}
      </style>
    </main>
  );
}
