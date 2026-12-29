/* Kart Smash Ridge — server-signed tokens (MQTT auth + coin/XP profile seal).
   SERVER ONLY: imports node:crypto and reads the signing secret from env.
   Never import this from a client component.

   Secret: KART_TOKEN_SECRET (server env). In development only, a clearly
   labelled fallback secret is used so local play works with zero setup;
   in production a missing secret returns null and the API answers 503 —
   the client then falls back to the public broker / local profile seal
   instead of pretending a token was server-signed.

   Honest limits: there is still no account/DB. A profile token proves the
   server issued that exact balance chain (hand-edits fail verification and
   the signed copy wins on load), and each seal step is delta-capped with an
   age-based allowance, so balances cannot jump in one call. It cannot stop
   a fresh-device bootstrap at legacy caps, or slow farming at the allowed
   rate — that needs a real account + server-owned profile. Likewise an
   MQTT token is only enforced when KART_MQTT_BROKER_URL points at a private
   broker configured to verify it (POST /api/kart/token {action:"verify"});
   public brokers ignore credentials, so the client retries anonymously
   there rather than locking players out. */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  clampProfile, PROFILE_CAPS, PROFILE_LEGACY_CAPS, type KartProfile,
} from "@/app/games/kart-smash/lib";

export const KART_MQTT_AUD = "kart-mqtt";
export const KART_PROFILE_AUD = "kart-profile";
export const KART_MQTT_TOKEN_TTL_SEC = 600; /* 10 min; client refetches on reconnect */
export const KART_PROFILE_TOKEN_TTL_SEC = 365 * 24 * 3600;

const DEV_FALLBACK_SECRET = "playridge-dev-only-kart-token-secret-do-not-use-in-prod";

export function kartTokenSecret(
  env: Record<string, string | undefined> = process.env,
): { secret: string; devFallback: boolean } | null {
  const secret = env.KART_TOKEN_SECRET?.trim();
  if (secret) return { secret, devFallback: false };
  if (env.NODE_ENV !== "production") return { secret: DEV_FALLBACK_SECRET, devFallback: true };
  return null;
}

/* Private broker (auth-enforcing) when configured; null = public brokers. */
export function kartMqttBrokerUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const url = env.KART_MQTT_BROKER_URL?.trim();
  return url && /^wss:\/\/[^\s]+$/i.test(url) ? url : null;
}

export type KartTokenClaims = {
  iss: "playridge-kart";
  aud: string;
  sub: string;
  iat: number;
  exp: number;
  jti: string;
  room?: string;
  role?: "host" | "guest";
  profile?: KartProfile;
};

const b64url = (buf: Buffer | string) =>
  Buffer.from(buf).toString("base64url");
const sign = (data: string, secret: string) =>
  createHmac("sha256", secret).update(data).digest("base64url");

export function signKartToken(
  claims: Omit<KartTokenClaims, "iss" | "iat" | "exp" | "jti"> & { ttlSec: number },
  secret: string,
  nowMs: number = Date.now(),
): { token: string; claims: KartTokenClaims } {
  const iat = Math.floor(nowMs / 1000);
  const { ttlSec, ...rest } = claims;
  const full: KartTokenClaims = {
    ...rest, iss: "playridge-kart", iat, exp: iat + ttlSec, jti: randomUUID(),
  };
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(full));
  return { token: `${head}.${body}.${sign(`${head}.${body}`, secret)}`, claims: full };
}

/* Verify signature + issuer + audience. Expiry is checked unless
   allowExpired (profile chain: an expired-but-genuine token still proves
   the previous balance, so it may seal the next step and get refreshed). */
export function verifyKartToken(
  token: unknown,
  secret: string,
  opts: { aud: string; nowMs?: number; allowExpired?: boolean },
): KartTokenClaims | null {
  if (typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  const expected = sign(`${head}.${body}`, secret);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let claims: KartTokenClaims;
  try {
    const header = JSON.parse(Buffer.from(head, "base64url").toString()) as { alg?: unknown };
    if (header.alg !== "HS256") return null;
    claims = JSON.parse(Buffer.from(body, "base64url").toString()) as KartTokenClaims;
  } catch { return null; }
  const nowSec = Math.floor((opts.nowMs ?? Date.now()) / 1000);
  if (claims.iss !== "playridge-kart" || claims.aud !== opts.aud) return null;
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 80) return null;
  if (!Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp)) return null;
  if (claims.iat > nowSec + 300) return null; /* future-dated token */
  if (!opts.allowExpired && claims.exp <= nowSec) return null;
  return claims;
}

/* Private-broker webhook binding: jab broker username/clientId bhejta hai
   (EMQX HTTP auth aise hi bhejta hai), woh token ke claims se exact match
   hone chahiye — warna kisi aur ka token utha kar apne naam se connect
   ho jata. Broker ye fields na bheje toh purana token-only verify chalta
   hai (backward compatible), isliye absent = ok, present-but-wrong = deny. */
export function mqttVerifyBindingOk(
  claims: KartTokenClaims,
  presented: { username?: unknown; clientId?: unknown },
): boolean {
  if (presented.username !== undefined && presented.username !== null && presented.username !== "") {
    if (presented.username !== `kart:${claims.room}:${claims.sub}`) return false;
  }
  if (presented.clientId !== undefined && presented.clientId !== null && presented.clientId !== "") {
    if (presented.clientId !== `playridge-kart-${claims.sub}-${String(claims.jti).slice(0, 8)}`) return false;
  }
  return true;
}

/* ---------- profile seal transition rules ---------- */
/* Per-step reward caps vs legit earning (one race pays <= ~430 coins,
   <= ~430 XP, 1 gem; a shop bundle costs <= 700 coins). The allowance
   grows with the previous token's age so a long offline stretch can still
   seal its accumulated honest rewards in one step, while a scripted
   caller is bounded to roughly honest earning speed. */
export const PROFILE_STEP = { coins: 600, xp: 600, gems: 2, spend: 1000, minRewardAgeSec: 15 };
export function profileAllowance(ageSec: number): { coins: number; xp: number; gems: number } {
  const age = Math.max(0, Math.floor(ageSec));
  return {
    coins: PROFILE_STEP.coins + Math.min(20_000, age * 2),
    xp: PROFILE_STEP.xp + Math.min(20_000, age * 2),
    gems: PROFILE_STEP.gems + Math.min(50, Math.floor(age / 600)),
  };
}

export type ProfileSealResult =
  | { ok: true; profile: KartProfile; bootstrap: boolean }
  | { ok: false; error: string };

/* Validate one seal step. prev = claims of the previous server token, or
   null for bootstrap (first seal / legacy local save): bootstrap is
   clamped to the tighter legacy caps, exactly like openProfile. */
export function validateProfileSeal(opts: {
  deviceId: string;
  next: unknown;
  prev: KartTokenClaims | null;
  nowMs?: number;
}): ProfileSealResult {
  const raw = (opts.next || {}) as Record<string, unknown>;
  if (typeof raw.coins !== "number" || typeof raw.xp !== "number")
    return { ok: false, error: "bad_profile" };
  const next = clampProfile(
    {
      coins: raw.coins, gems: raw.gems as number, xp: raw.xp,
      skins: raw.skins as number[], wheels: raw.wheels as number[],
    },
    opts.prev ? PROFILE_CAPS : PROFILE_LEGACY_CAPS,
  );
  if (!opts.prev) return { ok: true, profile: next, bootstrap: true };
  if (opts.prev.sub !== opts.deviceId) return { ok: false, error: "device_mismatch" };
  const prevProfile = opts.prev.profile;
  if (!prevProfile) return { ok: false, error: "bad_prev_token" };
  const prev = clampProfile(prevProfile, PROFILE_CAPS);
  const ageSec = Math.floor((opts.nowMs ?? Date.now()) / 1000) - opts.prev.iat;
  const allow = profileAllowance(ageSec);
  const dCoins = next.coins - prev.coins;
  const dXp = next.xp - prev.xp;
  const dGems = next.gems - prev.gems;
  if (dXp < 0 || dGems < 0) return { ok: false, error: "balance_decrease" };
  if (dCoins < -PROFILE_STEP.spend) return { ok: false, error: "spend_too_large" };
  if (dCoins > allow.coins || dXp > allow.xp || dGems > allow.gems)
    return { ok: false, error: "reward_too_large" };
  if ((dCoins > 0 || dXp > 0 || dGems > 0) && ageSec < PROFILE_STEP.minRewardAgeSec)
    return { ok: false, error: "reward_too_soon" };
  /* owned items only ever grow, at most one shop bundle (skin+wheel) a step */
  const added = (a: number[], b: number[]) => b.filter((x) => !a.includes(x)).length;
  if (prev.skins.some((x) => !next.skins.includes(x)) || prev.wheels.some((x) => !next.wheels.includes(x)))
    return { ok: false, error: "items_removed" };
  if (added(prev.skins, next.skins) + added(prev.wheels, next.wheels) > 2)
    return { ok: false, error: "items_too_many" };
  return { ok: true, profile: next, bootstrap: false };
}
