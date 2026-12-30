import ExitButton from "./ExitButton";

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
        zIndex: 999,
      }}
    >
      <iframe
        title="PlayRidge Mountain Rush 3D"
        src="/mountain-rush/index.html"
        allow="fullscreen; autoplay"
        allowFullScreen
        style={{ width: "100%", height: "100%", border: 0, display: "block" }}
      />
      <ExitButton />
    </main>
  );
}
