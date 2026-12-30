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
  Zap,
  Shuffle,
  Clapperboard,
  X,
} from "lucide-react";
import { artwork, games, url, type Game } from "@/lib/games";
import { useArcade, Daily, Timer } from "./Arcade";
import { goLandscapeFromTap } from "@/lib/landscape";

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
              poster={ludo ? "/art/ludo-ridge.webp?v=2" : candy ? "/art/candy-blast.webp" : fruit ? "/art/fruit-slice.webp" : blocks ? "/art/blocks-v2.webp" : artwork(game)}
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
  // 6 slides: earlier 3 + Blocks/Fruit Slice/Candy Blast, video preview each.
  const slides = [
    { id: "chappal-se-bach", gameIdx: 0, title: "Slipper", span: "Dodge", tagline: "Dodge the flying slippers. How long can you last?", href: "/games/chappal-se-bach", poster: "/art/chappal.webp", video: "/plays/chappal.mp4" },
    { id: "hostel-heist", gameIdx: 1, title: "Hostel", span: "Heist", tagline: "Sneak past the wardens. Grab the loot, get out!", href: "/games/hostel-heist", poster: "/art/hostel.webp", video: "/plays/hostel.mp4" },
    { id: "auto-rickshaw-madness", gameIdx: 2, title: "Rickshaw", span: "Rush", tagline: "Race through rush hour. Beat Rani and Sultan!", href: "/games/auto-rickshaw-madness", poster: "/art/auto.webp", video: "/plays/auto.mp4" },
    { id: "blocks", gameIdx: 0, title: "Blocks", span: "", tagline: "Fill rows, columns and squares to clear the board.", href: "/games/blocks", poster: "/art/blocks-v2.webp", video: "/plays/blocks-v2.mp4" },
    { id: "fruit-slice", gameIdx: 0, title: "Fruit", span: "Slice", tagline: "Swipe. Slice. Smile! Avoid the bombs.", href: "/games/fruit-slice", poster: "/art/fruit-slice.webp", video: "/plays/fruit-slice.mp4" },
    { id: "candy-blast", gameIdx: 0, title: "Candy", span: "Blast", tagline: "Match. Blast. Win! Swap candies and chain combos.", href: "/games/candy-blast", poster: "/art/candy-blast.webp", video: "/plays/candy-blast.mp4" },
  ] as const;
  const [idx, set] = useState(0),
    [paused, setPaused] = useState(false);
  const slide = slides[idx % slides.length];
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => set((i) => (i + 1) % slides.length), 4500);
    return () => clearInterval(t);
  }, [paused, idx, slides.length]);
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
      <video
        key={slide.id}
        className="keyart"
        src={slide.video}
        poster={slide.poster}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={slide.title + " " + slide.span + " gameplay preview"}
        style={{ objectFit: "cover" }}
      />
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
          {slide.title} <span>{slide.span}</span>
        </h1>
        <p>{slide.tagline}</p>
        <div className="actions">
          <Link className="btn play" href={slide.href}>
            <Play fill="currentColor" />
            Play Now
          </Link>
        </div>
      </div>
      <Watch
        game={games.find((g) => g.id === slide.id) ?? games[0]}
        blocks={slide.id === "blocks"}
        fruit={slide.id === "fruit-slice"}
        candy={slide.id === "candy-blast"}
      />
      <div className="pager">
        {slides.map((sl, i) => (
          <button
            key={sl.id}
            aria-label={"Feature " + sl.title + " " + sl.span}
            aria-current={i === idx}
            onClick={() => set(i)}
          />
        ))}
      </div>
      <div className="arrows">
        <button
          className="round"
          aria-label="Previous game"
          onClick={() => set((idx + slides.length - 1) % slides.length)}
        >
          <ArrowLeft />
        </button>
        <button
          className="round"
          aria-label="Next game"
          onClick={() => set((idx + 1) % slides.length)}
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
                    ? "3D Â· NEW"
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
            <img className="ludo-thumb-img" src="/art/ludo-ridge.webp?v=2" srcSet="/art/sizes/384-ludo-ridge.webp?v=2 384w, /art/sizes/768-ludo-ridge.webp?v=2 768w, /art/ludo-ridge.webp?v=2 1672w" sizes="(max-width:760px) 50vw, 400px" alt="Ludo Ridge" style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", background: "linear-gradient(100deg,#1b0b8f,#5b21b6 55%,#7e2a8e)" }} />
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
      <article className="card">
        <Link href="/games/kart-smash" onClick={goLandscapeFromTap}>
          <div className="thumb">
            <img className="kart-thumb-img" src="/art/kart-smash.webp?v=4" srcSet="/art/sizes/384-kart-smash.webp?v=4 384w, /art/sizes/768-kart-smash.webp?v=4 768w, /art/kart-smash.webp?v=4 1672w" sizes="(max-width:760px) 50vw, 400px" alt="Kart Smash Ridge" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>Kart Smash Ridge</h3>
              <span>Racing</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("kart-smash" as never)}
          aria-label="Add to favorites: Kart Smash Ridge" onClick={() => toggle("kart-smash" as never)}>
          <Heart fill={favorites.includes("kart-smash" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
      <article className="card">
        <Link href="/games/mountain-rush" onClick={goLandscapeFromTap}>
          <div className="thumb">
            <img className="mountain-thumb-img" src="/art/mountain-rush.webp?v=1" srcSet="/art/sizes/384-mountain-rush.webp?v=1 384w, /art/sizes/768-mountain-rush.webp?v=1 768w, /art/mountain-rush.webp?v=1 1280w" sizes="(max-width:760px) 50vw, 400px" alt="Mountain Rush 3D" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>Mountain Rush 3D</h3>
              <span>Racing</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("mountain-rush" as never)}
          aria-label="Add to favorites: Mountain Rush 3D" onClick={() => toggle("mountain-rush" as never)}>
          <Heart fill={favorites.includes("mountain-rush" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
      <article className="card">
        <Link href="/games/akgec-campus-ride" onClick={goLandscapeFromTap}>
          <div className="thumb">
            <img src="/art/akgec-campus-ride.jpg" alt="AKGEC Campus Ride" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>AKGEC Campus Ride</h3>
              <span>Explore</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("akgec-campus-ride" as never)}
          aria-label="Add to favorites: AKGEC Campus Ride" onClick={() => toggle("akgec-campus-ride" as never)}>
          <Heart fill={favorites.includes("akgec-campus-ride" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
    </div>
  );
}
export default function Home() {
  const { favorites, show, profile, ranks } = useArcade();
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
      <div className="mt-9">
        <Daily />
      </div>
      <section className="topstrip" aria-label="Your top scores">
        <h3>ðŸ† Top Scores</h3>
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
          View Leaderboard â†’
        </button>
      </section>
      <div id="after-library" hidden aria-hidden="true" />
    </>
  );
}

