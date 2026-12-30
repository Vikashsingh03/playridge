"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function resetOrientation() {
  try {
    (window.screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.();
  } catch {}
}

export default function ExitButton() {
  const router = useRouter();
  const [visible, setVisible] = useState(true);

  useEffect(() => resetOrientation, []);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin) return;
      if (e.data?.type === "mountain-rush-state") setVisible(e.data.state === "menu");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  async function exit() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {}
    resetOrientation();
    router.push("/");
  }

  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={exit}
      aria-label="Exit to PlayRidge home"
      style={{
        position: "absolute",
        right: 12,
        bottom: 10,
        zIndex: 5,
        color: "#eaf6ff",
        background: "rgba(10,20,36,.82)",
        border: "1.5px solid rgba(163,230,53,.75)",
        borderRadius: 999,
        padding: "6px 16px",
        fontSize: 12,
        fontWeight: 900,
        letterSpacing: ".12em",
        cursor: "pointer",
      }}
    >
      EXIT
    </button>
  );
}
