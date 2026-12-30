"use client";

const KEYS = [
  { code: "ArrowUp", label: "▲", style: { left: 64, bottom: 118 } },
  { code: "ArrowLeft", label: "◀", style: { left: 8, bottom: 62 } },
  { code: "ArrowDown", label: "▼", style: { left: 64, bottom: 62 } },
  { code: "ArrowRight", label: "▶", style: { left: 120, bottom: 62 } },
] as const;

function send(code: string, type: "keydown" | "keyup") {
  const frame = document.querySelector<HTMLIFrameElement>("#akgec-frame");
  frame?.contentWindow?.dispatchEvent(
    new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true })
  );
  if (type === "keydown") frame?.focus();
}

export default function Controls() {
  return (
    <>
      {KEYS.map((k) => (
        <button
          key={k.code}
          aria-label={k.code}
          onPointerDown={(e) => { e.preventDefault(); send(k.code, "keydown"); }}
          onPointerUp={() => send(k.code, "keyup")}
          onPointerLeave={() => send(k.code, "keyup")}
          onPointerCancel={() => send(k.code, "keyup")}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            position: "absolute", ...k.style, zIndex: 6, width: 52, height: 52,
            borderRadius: 14, border: "1.5px solid rgba(255,255,255,.55)",
            background: "rgba(10,20,36,.72)", color: "#fff", fontSize: 20,
            fontWeight: 900, touchAction: "none", userSelect: "none",
            WebkitUserSelect: "none", cursor: "pointer",
          }}
        >
          {k.label}
        </button>
      ))}
    </>
  );
}
