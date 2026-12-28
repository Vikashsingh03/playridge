/* Kart thumbnail tap: fullscreen + landscape lock.
   Browser rule: fullscreen/orientation lock only work from a user gesture
   (the thumbnail click itself is that gesture) and may still be refused
   (iOS Safari has no element fullscreen / orientation lock) — the Kart
   page then retries on its first tap and shows a rotate hint in portrait. */
export function goLandscapeFromTap() {
  try {
    if (Math.min(window.innerWidth, window.innerHeight) > 1200) return;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const lock = () => {
      try {
        void (
          window.screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
          }
        )
          .lock?.("landscape")
          ?.catch(() => {});
      } catch {}
    };
    if (document.fullscreenElement) {
      lock();
      return;
    }
    const r = (
      el.requestFullscreen
        ? el.requestFullscreen({ navigationUI: "hide" } as FullscreenOptions)
        : el.webkitRequestFullscreen?.()
    ) as Promise<void> | undefined;
    if (r?.then) r.then(lock).catch(lock);
    else setTimeout(lock, 80);
    setTimeout(lock, 600);
  } catch {}
}
