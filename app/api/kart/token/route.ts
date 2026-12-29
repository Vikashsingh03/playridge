/* Kart Smash Ridge token API — MQTT auth + server-signed coin/XP profile.
   POST {action:"mqtt", playerId, room, role}
     -> short-lived HMAC token the client presents as MQTT password
        (username "kart:<room>:<playerId>"). Enforced only by a private
        broker (KART_MQTT_BROKER_URL) that verifies via action:"verify";
        public brokers ignore credentials and the client retries
        anonymously there. brokerUrl is returned when configured so the
        deployment — not localStorage — decides the auth broker.
   POST {action:"verify", token, room?}   (private-broker auth webhook)
   POST {action:"profile-seal", deviceId, profile, prevToken?}
     -> server-signed profile token; each step delta-capped server-side.
   POST {action:"profile-verify", token} -> the signed profile.
   Secret: KART_TOKEN_SECRET env; dev-only fallback outside production,
   503 in production when unset (client falls back, never fakes a seal). */
import { checkPost, limiter } from "@/lib/play-policy";
import { normalizeRoomCode, brokerFromCode } from "@/app/games/kart-smash/lib";
import {
  KART_MQTT_AUD, KART_MQTT_TOKEN_TTL_SEC, KART_PROFILE_AUD,
  KART_PROFILE_TOKEN_TTL_SEC, kartMqttBrokerUrl, kartTokenSecret,
  mqttVerifyBindingOk, signKartToken, validateProfileSeal, verifyKartToken,
} from "@/lib/kart-token-server";

export const runtime = "nodejs";
const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(status === 429 ? { "Retry-After": "5" } : {}),
    },
  });
const allowMqtt = limiter(60, 60);
const allowProfile = limiter(60, 60);
const allowVerify = limiter(600, 600);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || "local").slice(0, 64);
}

export async function POST(req: Request) {
  const rejected = checkPost(req);
  if (rejected) return json({ error: rejected }, rejected);
  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 4096) return json({ error: 413 }, 413);
    body = JSON.parse(text) as Record<string, unknown>;
  } catch { return json({ error: 400 }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return json({ error: 400 }, 400);

  const secretInfo = kartTokenSecret();
  if (!secretInfo) return json({ error: "kart_token_secret_not_configured" }, 503);
  const { secret, devFallback } = secretInfo;
  const key = clientKey(req);

  if (body.action === "mqtt") {
    if (!allowMqtt(key)) return json({ error: 429 }, 429);
    const playerId = typeof body.playerId === "string" ? body.playerId : "";
    const room = normalizeRoomCode(typeof body.room === "string" ? body.room : "").code;
    const role = body.role === "host" || body.role === "guest" ? body.role : null;
    if (!ID_RE.test(playerId) || !role || brokerFromCode(room, 3) === null)
      return json({ error: 400 }, 400);
    const { token, claims } = signKartToken(
      { aud: KART_MQTT_AUD, sub: playerId, room, role, ttlSec: KART_MQTT_TOKEN_TTL_SEC },
      secret,
    );
    return json({
      token,
      username: `kart:${room}:${playerId}`,
      clientId: `playridge-kart-${playerId}-${claims.jti.slice(0, 8)}`,
      brokerUrl: kartMqttBrokerUrl(),
      expiresAt: claims.exp * 1000,
      devFallback,
    });
  }

  if (body.action === "verify") {
    if (!allowVerify(key)) return json({ error: 429 }, 429);
    /* Broker webhook (EMQX HTTP auth) token ko MQTT password field mein
       bhejta hai — token/password dono accept, taaki broker config seedha
       ${password} bhej sake. Username/clientId aaye toh claims se exact
       binding check (impersonation band); na aaye toh token-only verify. */
    const claims = verifyKartToken(body.token ?? body.password, secret, { aud: KART_MQTT_AUD });
    if (!claims) return json({ ok: false }, 401);
    if (typeof body.room === "string" && body.room && claims.room !== body.room)
      return json({ ok: false }, 401);
    if (!mqttVerifyBindingOk(claims, {
      username: body.username,
      clientId: body.clientId ?? body.clientid,
    })) return json({ ok: false }, 401);
    return json({ ok: true, is_superuser: false, sub: claims.sub, room: claims.room, role: claims.role, exp: claims.exp });
  }

  if (body.action === "profile-seal") {
    if (!allowProfile(key)) return json({ error: 429 }, 429);
    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    if (!ID_RE.test(deviceId)) return json({ error: 400 }, 400);
    let prev = null;
    if (typeof body.prevToken === "string" && body.prevToken) {
      prev = verifyKartToken(body.prevToken, secret, {
        aud: KART_PROFILE_AUD, allowExpired: true,
      });
      if (!prev) return json({ error: "bad_prev_token" }, 401);
    }
    const result = validateProfileSeal({ deviceId, next: body.profile, prev });
    if (!result.ok) return json({ error: result.error }, 422);
    const { token, claims } = signKartToken(
      {
        aud: KART_PROFILE_AUD, sub: deviceId, profile: result.profile,
        ttlSec: KART_PROFILE_TOKEN_TTL_SEC,
      },
      secret,
    );
    return json({
      token, profile: result.profile, bootstrap: result.bootstrap,
      expiresAt: claims.exp * 1000, devFallback,
    });
  }

  if (body.action === "profile-verify") {
    if (!allowProfile(key)) return json({ error: 429 }, 429);
    const claims = verifyKartToken(body.token, secret, { aud: KART_PROFILE_AUD });
    if (!claims?.profile) return json({ ok: false }, 401);
    return json({ ok: true, profile: claims.profile, sub: claims.sub, exp: claims.exp });
  }

  return json({ error: 400 }, 400);
}
