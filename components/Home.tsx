"use client";
import { GameArt } from "./GameArt";
import { canPreload, loadScene } from "@/lib/warmup";
import { useRef, useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Heart,
  Star,
  Play,
  ArrowRight,
  ArrowLeft,
  Flame,
  LayoutGrid,
  Joystick,
  CarFront,
  Ghost,
  Footprints,
  History,
  Zap,
  Shuffle,
  Clapperboard,
  X,
} from "lucide-react";
import { artwork, games, url, type Game, findGame } from "@/lib/games";
import { useArcade, Daily, Timer } from "./Arcade";

function preloadGame(game: Game) {
  void loadScene(game.art === "bhoot").catch(() => {});
}

const filters = [
  ["All Games", LayoutGrid, "white"],
  ["Arcade", Joystick, "#ffbd19"],
  ["Stealth", Ghost, "#be99ff"],
  ["Racing", CarFront, "#72dfff"],
  ["Platformer", Footprints, "#ff9072"],
  ["Favorites", Heart, "#ff7895"],
] as const;
export function Like({ game }: { game: Game }) {
  const { favorites, toggle } = useArcade();
  const active = favorites.includes(game.id);
  return (
    <button
      className="round like"
      aria-pressed={active}
      aria-label={
        (active ? "Remove from favorites: " : "Add to favorites: ") + game.name
      }
      onClick={() => toggle(game.id)}
    >
      <Heart fill={active ? "#ff668f" : "none"} />
    </button>
  );
}
export function Watch({ game, onStart, blocks, fruit, candy, ludo }: { game: Game; onStart?: () => void; blocks?: boolean; fruit?: boolean; candy?: boolean; ludo?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="watch"
        aria-label={"Preview " + game.name}
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
      >
        <Clapperboard size={19} />
        Gameplay
      </button>
      <dialog
        className="preview"
        aria-label={game.name + " gameplay"}
        ref={ref}
        onClick={(e) => {
          if (e.target === ref.current) ref.current.close();
        }}
        onClose={() => setOpen(false)}
      >
        {open && (
          <section>
            <div className="preview-header">
              <h2>{ludo ? "Ludo Ridge" : candy ? "Candy Blast" : fruit ? "Fruit Slice" : blocks ? "Blocks" : game.name}</h2>
              <button
                className="round"
                aria-label="Close preview"
                onClick={() => ref.current?.close()}
              >
                <X />
              </button>
            </div>
            <video
              autoPlay
              muted
              playsInline
              loop
              controls
              poster={ludo ? "/art/ludo-ridge.webp" : candy ? "/art/candy-blast.webp" : fruit ? "/art/fruit-slice.webp" : blocks ? "/art/blocks-v2.webp" : artwork(game)}
              aria-label={"Recorded gameplay of " + (ludo ? "Ludo Ridge" : candy ? "Candy Blast" : fruit ? "Fruit Slice" : blocks ? "Blocks" : game.name)}
              src={ludo ? "/plays/ludo-ridge.mp4" : candy ? "/plays/candy-blast.mp4" : fruit ? "/plays/fruit-slice.mp4" : blocks ? "/plays/blocks-v2.mp4" : "/plays/" + game.art + ".mp4"}
            />
            <div className="preview-footer">
              <span>{ludo ? "Roll the dice, race your tokens home, capture rivals!" : candy ? "Swap candies to match 3. Blast the board!" : fruit ? "Swipe to slice the fruit. Avoid the bombs!" : blocks ? "Drag blocks onto the board. Fill rows, columns or squares to clear them." : game.controls}</span>
              {onStart ? (
                <button
                  className="btn"
                  onClick={() => {
                    ref.current?.close();
                    onStart();
                  }}
                >
                  <Play size={17} fill="currentColor" />
                  Start Game
                </button>
              ) : (
                <Link
                  href={ludo ? "/games/ludo-ridge" : candy ? "/games/candy-blast" : fruit ? "/games/fruit-slice" : blocks ? "/games/blocks" : url(game)}
                  className="btn"
                  onClick={() => ref.current?.close()}
                >
                  <Play size={17} fill="currentColor" />
                  Play Now
                </Link>
              )}
            </div>
          </section>
        )}
      </dialog>
    </>
  );
}
function Featured() {
  const [idx, set] = useState(0),
    [paused, setPaused] = useState(false),
    game = games[Math.min(idx, games.length - 1)];
  const isBlocks = idx === games.length;
  const isFruit = idx === games.length + 1;
  const isCandy = idx === games.length + 2;
  const isLudo = idx === games.length + 3;
  useEffect(() => {
    if (paused) return;
    const t = setInterval(
      () => set((i) => (i + 1) % (games.length + 4)),
      1500,
    );
    return () => clearInterval(t);
  }, [paused, idx]);
  return (
    <section
      className={"hero slide" + idx}
      aria-label="Featured games"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      {isLudo ? <img key={idx} className="keyart" src="/art/ludo-ridge.webp" alt="Ludo Ridge" style={{objectFit:"cover"}} /> : isCandy ? <img key={idx} className="keyart" src="/art/candy-blast.webp" alt="Candy Blast" style={{objectFit:"cover"}} /> : isFruit ? <img key={idx} className="keyart" src="/art/fruit-slice.webp" alt="Fruit Slice" style={{objectFit:"cover"}} /> : isBlocks ? <img key={idx} className="keyart" src="/art/blocks-v2.webp" alt="Blocks" style={{objectFit:"cover"}} /> : <GameArt key={idx} className="keyart" game={game} featured />}
      <div className="burst" />
      <div className="dotscreen" />
      <svg className="doodle" viewBox="0 0 100 100" aria-hidden>
        <path d="m27 55 15-43 9 4-19 41ZM41 67l42-39 7 10-46 34Zm11 15 42-15 3 9-43 11Z" />
      </svg>
      <div className="herotext" aria-live="polite">
        <div className="eyebrow">
          <Star fill="#ffdf38" color="#ffdf38" size={17} />
          Featured Game
        </div>
        <h1>
          {["Slipper", "Hostel", "Rickshaw", "Ghost", "", "Fruit", "Candy", "Ludo"][idx]}{" "}
          <span>{["Dodge", "Heist", "Rush", "Escape", "Blocks", "Slice", "Blast", "Ridge"][idx]}</span>
        </h1>
        <p>{isLudo ? "Roll 6, race home, capture rivals!" : isCandy ? "Match. Blast. Win! Swap candies and chain combos." : isFruit ? "Swipe. Slice. Smile! Avoid the bombs." : isBlocks ? "Fill rows, columns and squares to clear the board." : game.tagline}</p>
        <div className="actions">
          <Link
            className="btn play"
            href={isLudo ? "/games/ludo-ridge" : isCandy ? "/games/candy-blast" : isFruit ? "/games/fruit-slice" : isBlocks ? "/games/blocks" : url(game)}
            onPointerDown={() => preloadGame(game)}
          >
            <Play fill="currentColor" />
            Play Now
          </Link>
          <Like game={game} />
        </div>
      </div>
      <Watch game={game} blocks={isBlocks} fruit={isFruit} candy={isCandy} ludo={isLudo} />
      <div className="pager">
        {[...games, null, null, null, null].map((g, i) => (
          <button
            key={g ? g.id : i === games.length ? "blocks" : i === games.length + 1 ? "fruit-slice" : i === games.length + 2 ? "candy-blast" : "ludo-ridge"}
            aria-label={"Feature " + (g ? g.name : i === games.length ? "Blocks" : i === games.length + 1 ? "Fruit Slice" : i === games.length + 2 ? "Candy Blast" : "Ludo Ridge")}
            aria-current={i === idx}
            onClick={() => set(i)}
          />
        ))}
      </div>
      <div className="arrows">
        <button
          className="round"
          aria-label="Previous game"
          onClick={() => set((idx + games.length + 2) % (games.length + 3))}
        >
          <ArrowLeft />
        </button>
        <button
          className="round"
          aria-label="Next game"
          onClick={() => set((idx + 1) % (games.length + 3))}
        >
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
export function Cards({ list }: { list: readonly Game[] }) {
  const { favorites, toggle } = useArcade();
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pending.current), []);
  const [clip, setClip] = useState<Game | null>(null);
  return (
    <div className={list.length === 4 ? "cards four" : "cards"}>
      {list.map((game) => (
        <article
          className="card"
          key={game.id}
          onPointerEnter={(e) => {
            if (
              e.pointerType === "mouse" &&
              canPreload() &&
              matchMedia(
                "(hover:hover) and (prefers-reduced-motion: no-preference)",
              ).matches
            )
              pending.current = window.setTimeout(() => setClip(game), 180);
          }}
          onPointerLeave={() => {
            window.clearTimeout(pending.current);
            setClip(null);
          }}
        >
          <Link href={url(game)} onPointerDown={() => preloadGame(game)}>
            <div className="thumb">
              <GameArt game={game} />
              {clip === game && (
                <video
                  aria-hidden
                  muted
                  autoPlay
                  loop
                  playsInline
                  poster={"/art/sizes/384-" + game.art + ".webp?v=4"}
                  src={"/plays/" + game.art + ".mp4"}
                />
              )}
              <span className="badge3d">
                {clip === game
                  ? "GAMEPLAY"
                  : game.art === "bhoot"
                    ? "3D · NEW"
                    : "3D"}
              </span>
            </div>
            <div className="caption">
              <div>
                <h3>{game.name}</h3>
                <span>{game.category}</span>
              </div>
              <span className="round">
                <Play size={19} fill="currentColor" />
              </span>
            </div>
          </Link>
          <Like game={game} />
        </article>
      ))}
      <article className="card">
        <Link href="/games/blocks">
          <div className="thumb">
            <img src="/art/blocks-v2.webp" alt="Wood Blocks" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>Blocks</h3>
              <span>Puzzle</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("blocks" as never)}
          aria-label="Add to favorites: Blocks" onClick={() => toggle("blocks" as never)}>
          <Heart fill={favorites.includes("blocks" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
      <article className="card">
        <Link href="/games/fruit-slice">
          <div className="thumb">
            <img src="/art/fruit-slice.webp" alt="Fruit Slice" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>Fruit Slice</h3>
              <span>Arcade</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("fruit-slice" as never)}
          aria-label="Add to favorites: Fruit Slice" onClick={() => toggle("fruit-slice" as never)}>
          <Heart fill={favorites.includes("fruit-slice" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
      <article className="card">
        <Link href="/games/candy-blast">
          <div className="thumb">
            <img src="/art/candy-blast.webp" alt="Candy Blast" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>Candy Blast</h3>
              <span>Puzzle</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("candy-blast" as never)}
          aria-label="Add to favorites: Candy Blast" onClick={() => toggle("candy-blast" as never)}>
          <Heart fill={favorites.includes("candy-blast" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
      <article className="card">
        <Link href="/games/ludo-ridge">
          <div className="thumb">
            <img src="/art/ludo-ridge.webp" alt="Ludo Ridge" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>Ludo Ridge</h3>
              <span>Board</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("ludo-ridge" as never)}
          aria-label="Add to favorites: Ludo Ridge" onClick={() => toggle("ludo-ridge" as never)}>
          <Heart fill={favorites.includes("ludo-ridge" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
    </div>
  );
}
export default function Home() {
  const { favorites, recent, show, profile, ranks } = useArcade();
  const [filter, change] = useState("All Games");
  const router = useRouter();
  const all = filter === filters[0][0];
  const list = games.filter(
    (g) =>
      all ||
      filter === g.category ||
      (filter === "Favorites" && favorites.includes(g.id)),
  );
  return (
    <>
      <Featured />
      <div className="tools">
        <div role="group" aria-label="Filter games" className="filters">
          {filters.map(([label, Icon, color]) => (
            <button
              key={label}
              aria-pressed={label === filter}
              onClick={() => change(label)}
            >
              <Icon fill={color} />
              {label}
            </button>
          ))}
        </div>
        <button className="daily" onClick={() => show("daily")}>
          <Zap fill="#ffcf03" />
          Daily Challenge
          <span>
            <Timer />
          </span>
        </button>
      </div>
      <section aria-live="polite">
        <div className="heading">
          <h2>
            <Flame fill="#ff6639" />
            {all
              ? "Popular Games"
              : filter === "Favorites"
                ? filter
                : filter + " Games"}
          </h2>
          <button
            className="shuffle"
            onClick={() =>
              router.push(url(games[Math.floor(Math.random() * games.length)]))
            }
          >
            <Shuffle size={19} />
            Surprise Me
          </button>
        </div>
        {list.length ? (
          <Cards list={list} />
        ) : (
          <p className="panel">Tap the heart on a game to save it here.</p>
        )}
      </section>
      {recent.length > 0 && (
        <section>
          <div className="heading">
            <h2>
              <History />
              Recently Played
            </h2>
          </div>
          <div className="recents">
            {recent.map(findGame).map(
              (g) =>
                g && (
                  <Link className="result" href={url(g)} key={g ? g.id : "blocks"}>
                    <GameArt game={g} small />
                    {g.name}
                  </Link>
                ),
            )}
          </div>
        </section>
      )}
      <div className="mt-9">
        <Daily />
      </div>
      <section className="topstrip" aria-label="Your top scores">
        <h3>🏆 Top Scores</h3>
        {[...games]
          .sort((a, b) => (profile.best[b.id] ?? 0) - (profile.best[a.id] ?? 0))
          .slice(0, 3)
          .map((g, i) => (
            <div className="toprow" key={g ? g.id : "blocks"}>
              <span className={"medal m" + (i + 1)}>{i + 1}</span>
              <div>
                <b>{g.name}</b>
                <span>{(profile.best[g.id] ?? 0).toLocaleString("en-IN")} pts</span>
              </div>
            </div>
          ))}
        <button className="shuffle" onClick={() => ranks(games[0])}>
          View Leaderboard →
        </button>
      </section>
      <div id="after-library" hidden aria-hidden="true" />
    </>
  );
}
