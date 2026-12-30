"use client";
import {
  useCallback,
  useContext,
  createContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Trophy,
  Search,
  UserRound,
  House,
  Heart,
  X,
  Coins,
  CalendarDays,
  LogOut,
  ChevronDown,
  Medal,
  Gamepad2,
  Zap,
  Clock3,
  Star,
  Check,
  Crown,
} from "lucide-react";
import { goLandscapeFromTap } from "@/lib/landscape";
import type { User } from "firebase/auth";
import { cloud } from "@/lib/config";
import {
  games,
  daily,
  url,
  findGame,
  type Id,
  type Game,
  skins,
} from "@/lib/games";
import {
  empty,
  reward,
  memoryKey,
  type Profile,
  type Run,
} from "@/lib/simulation";
import { GameArt } from "./GameArt";
import type { Habits } from "@/lib/opponents/model";

type Panel = "account" | "daily" | "board" | "search" | "favorites";
type Session = {
  id: string;
  seed: number;
  created: number;
  uid?: string;
  prior?: Habits | null;
};
function useStore() {
  const [profile, setProfile] = useState(empty);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");
  const [favorites, setFav] = useState<Id[]>([]);
  const [recent, setRecent] = useState<Id[]>([]);
  const [scores, setScores] = useState<Partial<Record<Id, number[]>>>({});
  const [panel, show] = useState<Panel | null>(null);
  const [now, tick] = useState(0);
  const [board, setBoard] = useState<Game>(games[0]);
  const ranks = (g: Game) => {
    setBoard(g);
    show("board");
  };
  function read<T>(key: string, fallback: T): T {
    try {
      return (
        JSON.parse(localStorage.getItem("kp:" + key) || "null") ?? fallback
      );
    } catch {
      return fallback;
    }
  }
  function write(key: string, v: unknown) {
    try {
      localStorage.setItem("kp:" + key, JSON.stringify(v));
    } catch {
      setProblem("Device storage unavailable. Progress lasts for this visit.");
    }
  }
  async function request<T>(u: User, body: object): Promise<T> {
    const res = await fetch("/api/play", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + (await u.getIdToken()),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(
        process.env.NEXT_PUBLIC_AUTH_EMULATOR ? 60000 : 18000,
      ),
    });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }
  useEffect(() => {
    let timer: number;
    function scheduleDaily() {
      clearTimeout(timer);
      const time = Date.now();
      tick(time);
      timer = window.setTimeout(scheduleDaily, daily(time).expires - time + 50);
    }
    scheduleDaily();
    document.addEventListener("visibilitychange", scheduleDaily);
    const extraIds = ["blocks", "fruit-slice", "candy-blast", "ludo-ridge", "kart-smash"];
    const currentIds = (key: string) => [
      ...new Set(
        read<string[]>(key, [])
          .map((id) =>
            extraIds.includes(id)
              ? (id as Id)
              : findGame(id === "shaadi-ka-lafda" ? "bhoot-se-bhaag" : id)?.id,
          )
          .filter((id): id is Id => !!id),
      ),
    ];
    setFav(currentIds("favorites"));
    setRecent(currentIds("recent"));
    setScores(read("scores", {}));
    let active = true,
      off: (() => void) | undefined,
      version = 0;
    async function change(u: User | null) {
      const seq = ++version;
      setUser(u);
      setReady(false);
      setProblem("");
      setProfile(empty());
      try {
        const p = u
          ? await request<Profile>(u, { action: "profile" })
          : read("guest", empty());
        if (active && seq === version) {
          setProfile(p);
          setReady(true);
        }
      } catch {
        if (active && seq === version)
          setProblem(
            "Couldnâ€™t load your account. Reload or sign out to play as a guest.",
          );
      }
    }
    if (cloud)
      import("@/lib/auth")
        .then((a) => {
          if (active) off = a.observe(change);
        })
        .catch(() => {
          change(null);
          setProblem("Google sign-in unavailable. Playing locally.");
        });
    else change(null);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", scheduleDaily);
      off?.();
    };
  }, []);
  const toggle = (id: Id) => {
    const list = favorites.includes(id)
      ? favorites.filter((i) => i !== id)
      : [id, ...favorites];
    setFav(list);
    write("favorites", list);
  };
  async function begin(game: Id, level: number): Promise<Session> {
    const session = user
      ? {
          ...(await request<Session>(user, { action: "begin", game, level })),
          uid: user.uid,
        }
      : {
          id: "guest",
          prior: profile.habits?.[memoryKey(game, level)],
          seed: crypto.getRandomValues(new Uint32Array(1))[0],
          created: Date.now(),
        };
    const list = [game, ...recent.filter((i) => i !== game)];
    setRecent(list);
    write("recent", list);
    return session;
  }
  async function finish(
    session: Session,
    run: Run,
    inputs: string,
    checkpoint = false,
  ) {
    if (session.uid !== user?.uid) throw new Error("Account changed");
    const next = user
      ? await request<Profile>(user, {
          action: checkpoint ? "checkpoint" : "finish",
          offset: run.tick - inputs.length,
          id: session.id,
          game: run.id,
          inputs,
        })
      : reward(profile, run, session.created);
    if (!user) {
      write("guest", next);
      const updated = {
        ...scores,
        [run.id]: [...(scores[run.id] ?? []), run.points]
          .sort((a, b) => b - a)
          .slice(0, 10),
      };
      write("scores", updated);
      setScores(updated);
    }
    setProfile(next);
    return next;
  }
  return {
    profile,
    user,
    ready,
    favorites,
    recent,
    scores,
    problem,
    setProblem,
    toggle,
    panel,
    show,
    board,
    ranks,
    now,
    begin,
    finish,
  };
}
const Context = createContext<ReturnType<typeof useStore> | null>(null);
export const useArcade = () => useContext(Context)!;
export function Logo() {
  return (
    <Link href="/" aria-label="Playridge home" className="brand">
      <img src="/icon.svg" alt="" />
      Play<span>Ridge</span>
    </Link>
  );
}
export function Arcade({ children }: { children: ReactNode }) {
  const s = useStore();
  const { show, panel, ranks, user } = s;
  const path = usePathname();
  const bare = path === "/games/mountain-rush" || path === "/games/akgec-campus-ride";
  const game = findGame(path.split("/").pop()) || games[0];
  const close = useCallback(() => show(null), [show]);
  useEffect(() => {
    close();
  }, [path, close]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !panel &&
        !document.querySelector(".stage") &&
        !(e.target instanceof HTMLInputElement)
      ) {
        e.preventDefault();
        show("search");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [panel, show]);
  return (
    <Context.Provider value={s}>
      <a href="#main" className="skip">
        Skip to games
      </a>
      {!bare && (
      <header className="top">
        <p className="announcement">More games and updates are coming soon!</p>
        <nav aria-label="Main" className="wrap">
          <Logo />
          <button
            className="search"
            onClick={() => show("search")}
            aria-label="Search games"
          >
            <Search />
            <span>Search games...</span>
            <kbd>/</kbd>
          </button>
          <button
            className="coinpill"
            onClick={() => show("account")}
            aria-label="Your coins"
          >
            <Coins fill="#ffcf03" color="#ffcf03" />
            {s.profile.coins.toLocaleString("en-IN")}
          </button>
          <button
            className="navrank"
            aria-label="Leaderboard"
            onClick={() => ranks(game)}
          >
            <Trophy fill="#ffcc21" />
            <span>Leaderboard</span>
          </button>
          <button
            className="account"
            aria-label="Player profile"
            onClick={() => show("account")}
          >
            <span className="avatar">
              {user ? user.displayName?.[0] || "P" : <img src="/art/avatar.webp?v=4" alt="" className="avatarimg" />}
            </span>
            <ChevronDown size={18} />
          </button>
        </nav>
      </header>
      )}
      <main className="wrap" id="main">
        {s.problem && (
          <button className="notice" onClick={() => show("account")}>
            {s.problem}
          </button>
        )}
        {children}
      </main>
      {!bare && (
      <footer className="wrap">
        <Logo />
        <Link href="/privacy">Privacy policy</Link>
        <span className="tagline">Play at the Top</span>
        <span>Â© Playridge</span>
      </footer>
      )}
      {!bare && (
      <nav className="bottom" aria-label="Mobile">
        <Link href="/" aria-current={path === "/" ? "page" : undefined}>
          <House />
          Home
        </Link>
        <button onClick={() => show("favorites")}>
          <Heart />
          Favorites
        </button>
        <button onClick={() => show("daily")}>
          <CalendarDays />
          Daily
        </button>
        <button onClick={() => ranks(game)}>
          <Trophy />
          Ranks
        </button>
        <button onClick={() => show("account")}>
          <UserRound />
          Profile
        </button>
      </nav>
      )}
      {panel && <Popup close={close} panel={panel} />}
    </Context.Provider>
  );
}
function Popup({ close, panel }: { close: () => void; panel: Panel }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { favorites } = useArcade();
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("playridge:searches") || "[]");
    } catch {
      return [];
    }
  });
  const router = useRouter();
  function saveHistory(next: string[]) {
    setHistory(next);
    localStorage.setItem("playridge:searches", JSON.stringify(next));
  }
  function remember(q: string) {
    const clean = q.trim();
    if (!clean) return;
    saveHistory([clean, ...history.filter((h) => h !== clean)].slice(0, 6));
  }
  useEffect(() => {
    const elem = ref.current!;
    elem.showModal();
    elem.querySelector("input")?.focus();
    return () => elem.close();
  }, []);
  const filtered = games.filter((g) =>
    panel === "favorites"
      ? favorites.includes(g.id)
      : (g.name + " " + g.category)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
  );
  return (
    <dialog
      aria-labelledby="title"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section className={panel === "board" ? "lb-section" : undefined}>
        {panel !== "board" && (
        <div className="flex justify-between items-center gap-3 mb-5">
          <h2 id="title">
            {
              {
                account: "Player profile",
                daily: "Daily challenge",
                search: "Search games",
                favorites: "Favorites",
                board: "Leaderboard",
              }[panel]
            }
          </h2>
          <button className="round" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        )}
        {panel === "account" ? (
          <Account />
        ) : panel === "board" ? (
          <Ranks close={close} />
        ) : panel === "daily" ? (
          <Daily />
        ) : (
          <>
            {panel === "search" && (
              <input
                type="search"
                aria-label="Game name or category"
                placeholder="Search by name or category"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered.length) {
                    remember(query);
                    close();
                    router.push(url(filtered[0]));
                  }
                }}
              />
            )}
            {panel === "search" && !query && history.length > 0 && (
              <div className="search-history">
                <div className="history-head">
                  <b>RECENT SEARCHES</b>
                  <button onClick={() => saveHistory([])}>Clear all</button>
                </div>
                {history.map((h) => (
                  <div className="history-row" key={h}>
                    <button
                      className="history-term"
                      onClick={() => setQuery(h)}
                    >
                      ðŸ• {h}
                    </button>
                    <button
                      className="history-delete"
                      aria-label={"Remove " + h}
                      onClick={() =>
                        saveHistory(history.filter((x) => x !== h))
                      }
                    >
                      âœ•
                    </button>
                  </div>
                ))}
              </div>
            )}
            {(panel !== "search" || query.trim()) &&
              [
                { id: "blocks", name: "Blocks", category: "Puzzle", href: "/games/blocks", img: "/art/blocks-v2.webp" },
                { id: "fruit-slice", name: "Fruit Slice", category: "Arcade", href: "/games/fruit-slice", img: "/art/fruit-slice.webp" },
                { id: "candy-blast", name: "Candy Blast", category: "Puzzle", href: "/games/candy-blast", img: "/art/candy-blast.webp" },
                { id: "ludo-ridge", name: "Ludo Ridge", category: "Board", href: "/games/ludo-ridge", img: "/art/ludo-ridge.webp?v=2" },
                { id: "kart-smash", name: "Kart Smash Ridge", category: "Racing", href: "/games/kart-smash", img: "/art/kart-smash.webp?v=4" },
              ]
                .filter((x) => panel === "favorites" ? favorites.includes(x.id as never)
                  : (x.name + " " + x.category).toLowerCase().includes(query.trim().toLowerCase()))
                .map((x) => (
                  <Link className="result" key={x.id} onClick={() => { if (x.id === "kart-smash") goLandscapeFromTap(); if (panel === "search") remember(query || x.name); close(); }} href={x.href}>
                    <img src={x.img} alt="" style={{ width: 44, height: 44, objectFit: x.id === "ludo-ridge" ? "contain" : "cover", background: x.id === "ludo-ridge" ? "#3b0f8f" : undefined, borderRadius: 10 }} />
                    {x.name}
                  </Link>
                ))}
            {(panel !== "search" || query.trim()) &&
              filtered.map((g) => (
              <Link className="result" key={g.id} onClick={() => { if (panel === "search") remember(query || g.name); close(); }} href={url(g)}>
                <GameArt game={g} small />
                {g.name}
              </Link>
            ))}
            {panel === "search" && !query.trim() && !history.length && (
              <p className="search-empty">
                ðŸ” Type a game name to search
              </p>
            )}
            {(panel !== "search" || query.trim()) && !filtered.length && (
              <p>
                {panel === "search"
                  ? "No games found. Try a different title."
                  : "Tap the heart on a game to save it here."}
              </p>
            )}
          </>
        )}
      </section>
    </dialog>
  );
}
function Account() {
  const { profile: p, user, problem, setProblem } = useArcade();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(
    () => localStorage.getItem("playridge:name") || "",
  );
  const [photo, setPhoto] = useState(
    () => localStorage.getItem("playridge:photo") || "",
  );
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  function saveProfile() {
    localStorage.setItem("playridge:name", name);
    if (photo) localStorage.setItem("playridge:photo", photo);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }
  function savePhoto(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      setPhoto(url);

    };
    reader.readAsDataURL(file);
  }
  async function auth() {
    setBusy(true);
    setProblem("");
    try {
      const a = await import("@/lib/auth");
      if (user) await a.logout();
      else await a.login();
    } catch {
      setProblem(
        "Sign-in change didnâ€™t complete. Check your connection and allow pop-ups.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="profile-head">
        <label className="profile-photo" title="Change photo">
          <img
            src={photo || "/art/avatar.webp?v=4"}
            alt=""
            className="profile-avatar"
          />
          <span className="photo-edit">âœŽ</span>
          {photo && (
            <button
              type="button"
              className="photo-delete"
              aria-label="Remove photo"
              onClick={(e) => {
                e.preventDefault();
                setPhoto("");
                localStorage.removeItem("playridge:photo");
              }}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M4 7h16M9 7V5h6v2m-8 0 1 13h8l1-13" />
              </svg>
            </button>
          )}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => savePhoto(e.target.files?.[0])}
          />
        </label>
        <div>
          <div className="name-row">
          <input
            readOnly={!editing}
            className="profile-name"
            value={name}
            placeholder={user?.displayName || "Guest player"}
            maxLength={24}
            aria-label="Your name"
            onChange={(e) => setName(e.target.value)}
          />
          <button
            className="name-tick"
            aria-label={editing ? "Save name" : "Edit name"}
            onClick={() => {
              if (editing) saveProfile();
              setEditing(!editing);
            }}
          >
            {editing ? "âœ”" : "âœŽ"}
          </button>
          </div>
          
        </div>
      </div>
      <div className="stats">
        <span>
          <Coins fill="gold" />
          {p.coins} coins
        </span>
        <span>
          <Gamepad2 />
          {p.plays} plays
        </span>
        <span>Hostel floor {p.level}</span>
        <span>Room {p.room ?? p.phera ?? 1}/7</span>
      </div>
      <h3>Personal bests</h3>
      {games.map((g) => (
        <div className="row" key={g.id}>
          <span>
            {
              {
                "chappal-se-bach": "ðŸŽ¯",
                "hostel-heist": "ðŸ¥·",
                "auto-rickshaw-madness": "ðŸ›º",
                "bhoot-se-bhaag": "ðŸ‘»",
              }[g.id] || "ðŸŽ®"
            }{" "}
            {g.name}
          </span>
          <b>{p.best[g.id] ?? "â€”"}</b>
        </div>
      ))}
      <h3 className="mt-4">Achievements</h3>
      <p>
        {p.awards.length
          ? p.awards
              .map((a) => (a === "Baraat Boss" ? "Ghost Dodger" : a))
              .join(" Â· ")
          : "Win a game to earn your first badge."}
      </p>
      <p className="my-3">
        {skins.filter((s) => p.coins >= s[1]).length} of 4 auto skins unlocked
      </p>
      <p>
        {user
          ? "Cloud saves on. Guest progress stays separate."
          : "Guest progress stays on this device."}
      </p>
      {cloud && (
        <button className="btn mt-4" disabled={busy} onClick={auth}>
          {user ? (
            <>
              <LogOut /> Sign out
            </>
          ) : (
            "Sign in with Google"
          )}
        </button>
      )}
      {problem && <p role="alert">{problem}</p>}
    </>
  );
}
const LB_GAMES = [
  { id: "chappal-se-bach", name: "Slipper Dodge", icon: "ðŸ‘Ÿ" },
  { id: "hostel-heist", name: "Hostel Heist", icon: "ðŸ " },
  { id: "auto-rickshaw-madness", name: "Rickshaw Rush", icon: "ðŸ›º" },
  { id: "bhoot-se-bhaag", name: "Ghost Escape", icon: "ðŸ‘»" },
  { id: "blocks", name: "Blocks", icon: "ðŸŸ©" },
  { id: "fruit-slice", name: "Fruit Slice", icon: "ðŸŽ" },
  { id: "candy-blast", name: "Candy Blast", icon: "ðŸ¬" },
  { id: "ludo-ridge", name: "Ludo Ridge", icon: "ðŸŽ²" },
  { id: "kart-smash", name: "Kart Smash Ridge", icon: "ðŸŽï¸" },
] as const;
type LbId = (typeof LB_GAMES)[number]["id"];
function lbLocal(id: LbId): { best: number; runs: number[] } {
  const num = (k: string) => {
    try { return Math.max(0, Number(localStorage.getItem(k) || 0) || 0); } catch { return 0; }
  };
  if (id === "blocks") {
    const best = num("playridge:blocks-best");
    return { best, runs: best ? [best] : [] };
  }
  if (id === "fruit-slice") {
    const runs = ["easy", "classic", "turbo"]
      .map((m) => num(`playridge.fruitSlice.best.${m}`))
      .filter(Boolean)
      .sort((a, b) => b - a);
    return { best: runs[0] ?? 0, runs };
  }
  if (id === "candy-blast") {
    try {
      const p = JSON.parse(localStorage.getItem("playridge.candyBlast.progress") || "{}");
      const runs = (Object.values(p.best ?? {}) as number[])
        .map((v) => Math.max(0, Number(v) || 0))
        .filter(Boolean)
        .sort((a, b) => b - a);
      return { best: runs[0] ?? 0, runs };
    } catch { return { best: 0, runs: [] }; }
  }
  return { best: 0, runs: [] };
}
function Ranks({ close }: { close: () => void }) {
  const { profile, board, scores, user } = useArcade();
  const router = useRouter();
  const [sel, setSel] = useState<LbId>(board.id);
  const [rows, setRows] = useState<{ name: string; score: number }[] | null>(null);
  const [fail, setFail] = useState(false);
  const [local] = useState(() => {
    const out = {} as Record<LbId, { best: number; runs: number[] }>;
    for (const g of LB_GAMES) out[g.id] = lbLocal(g.id);
    return out;
  });
  const myName = (() => {
    try { return localStorage.getItem("playridge:name") || ""; } catch { return ""; }
  })();
  const myPhoto = (() => {
    try { return localStorage.getItem("playridge:photo") || ""; } catch { return ""; }
  })();
  const original = games.find((g) => g.id === sel);
  useEffect(() => {
    if (!cloud || !original) return;
    const c = new AbortController();
    setRows(null);
    setFail(false);
    fetch("/api/play?game=" + sel, { signal: c.signal })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then(setRows)
      .catch(() => {
        if (!c.signal.aborted) setFail(true);
      });
    return () => c.abort();
  }, [sel, original]);
  const best = original
    ? (profile.best[original.id] ?? 0)
    : local[sel].best;
  const entries: { name: string; score: number; own: boolean }[] =
    cloud && original
      ? (rows ?? []).map((r) => ({
          name: r.name,
          score: r.score,
          own: !!user?.displayName && r.name === user.displayName.split(" ")[0],
        }))
      : (original ? (scores[original.id] ?? []) : local[sel].runs).map(
          (score, i) => ({
            name: original && !myName ? "Guest" : myName || "You",
            score,
            own: i === 0 && score === best,
          }),
        );
  const podium = [entries[1], entries[0], entries[2]];
  const fmt = (n: number) => n.toLocaleString("en-IN");
  const avatar = (own: boolean, name: string) =>
    own && myPhoto ? (
      <img src={myPhoto} alt="" />
    ) : cloud && original && !own ? (
      <span className="lb-initial">{name?.[0] || "P"}</span>
    ) : (
      <img src="/art/avatar.webp?v=4" alt="" />
    );
  return (
    <div className="lb">
      <div className="lb-head">
        <span className="lb-trophy" aria-hidden="true">ðŸ†</span>
        <h2 id="title" className="lb-title">Leaderboard</h2>
        <button className="lb-close" onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      <div className="lb-pills" role="tablist" aria-label="Game">
        {LB_GAMES.map((g) => (
          <button
            key={g.id}
            role="tab"
            aria-selected={sel === g.id}
            className={"lb-pill" + (sel === g.id ? " on" : "")}
            onClick={() => setSel(g.id)}
          >
            <span aria-hidden="true">{g.icon}</span>
            {g.name}
          </button>
        ))}
      </div>
      <div className="lb-podium">
        {podium.map((e, i) => {
          const rank = [2, 1, 3][i];
          return (
            <div key={rank} className={"lb-pod lb-pod-" + rank}>
              <Crown
                className="lb-crown"
                fill={rank === 1 ? "#ffd23f" : rank === 2 ? "#dbe4ff" : "#f0a35e"}
                color={rank === 1 ? "#b45309" : rank === 2 ? "#8fa3d9" : "#9a4a12"}
              />
              <span className="lb-ava">{e ? avatar(e.own, e.name) : <span className="lb-initial">â€“</span>}</span>
              <div className="lb-cylinder">
                <b className="lb-ranknum">{rank}</b>
                <span className="lb-podname">{e ? e.name : "â€”"}</span>
                <span className="lb-podscore">
                  <Star fill="#ffd23f" color="#ffd23f" /> {e ? fmt(e.score) : "â€”"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="lb-best">
        <span className="lb-medal" aria-hidden="true">ðŸ…</span>
        <span>Your Best</span>
        <i />
        <b><Star fill="#ffd23f" color="#b45309" /> {best ? fmt(best) : "â€”"}</b>
      </div>
      <div className="lb-rows">
        {cloud && original && fail ? (
          <p className="lb-empty">Rankings unavailable. Reopen to try again.</p>
        ) : cloud && original && rows === null ? (
          <p className="lb-empty">Loadingâ€¦</p>
        ) : entries.length > 3 ? (
          entries.slice(3).map((e, i) => (
            <div key={i} className={"lb-row" + (e.own ? " own" : "")}>
              <b className="lb-rowrank">{i + 4}</b>
              <span className="lb-rowava">{avatar(e.own, e.name)}</span>
              <span className="lb-rowname">{e.name}</span>
              <i />
              <b className="lb-rowscore">
                <Star fill="#ffd23f" color="#ffd23f" /> {fmt(e.score)}
              </b>
            </div>
          ))
        ) : entries.length ? (
          <p className="lb-empty">Top runs on this device</p>
        ) : (
          <p className="lb-empty">Finish a round to record your first score.</p>
        )}
      </div>
      <div className="lb-bottom">
        <button
          className="lb-navbtn"
          aria-label="Home"
          onClick={() => { close(); router.push("/"); }}
        >
          <House />
        </button>
        <span className="lb-bottomcrown" aria-hidden="true">
          <Crown fill="#ffd23f" color="#b45309" />
        </span>
        <button
          className="lb-navbtn"
          aria-label="Rankings"
          onClick={() =>
            document.querySelector(".lb-rows")?.scrollIntoView({ behavior: "smooth" })
          }
        >
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
            <rect x="4" y="12" width="4" height="8" rx="1" />
            <rect x="10" y="7" width="4" height="13" rx="1" />
            <rect x="16" y="3" width="4" height="17" rx="1" />
          </svg>
        </button>
      </div>
    </div>
  );
}
export function Timer() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => {
      if (!document.hidden && !document.querySelector(".stage"))
        setNow(Date.now());
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return <>--:--:--</>;
  return <>{new Date(daily(now).expires - now).toISOString().slice(11, 19)}</>;
}
export function Daily() {
  const { profile, now, show } = useArcade();
  if (!now) return null;
  const { game, target, day } = daily(now);
  const done = profile.daily === day;
  return (
    <div className="challenge">
      <div>
        <span className="flex gap-2 items-center font-bold">
          <Zap fill="gold" />
          Daily challenge Â· <Clock3 size={18} />
          <Timer />
        </span>
        <h3>
          Score {target} in {game.name}
        </h3>
        <p>
          {done
            ? "Complete! 20 bonus coins earned."
            : "Earn 20 bonus coins in one run."}
        </p>
      </div>
      <Link href={url(game)} onClick={() => show(null)} className="btn">
        {done ? <Check /> : <Star fill="white" />}
        {done ? "Play again" : "Take challenge"}
      </Link>
    </div>
  );
}

