export default function Loading() {
  return (
    <main className="loading-screen">
      <div className="loading-logo">
        <img src="/icon.svg" alt="" />
        <span>
          Play<b>Ridge</b>
        </span>
      </div>
      <div className="loading-bar">
        <i />
      </div>
      <p>Loading your game...</p>
    </main>
  );
}
