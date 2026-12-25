const KV_KEY = "KORA_SITE_DATA_V6";
const FEED_KEY = "SPORTS_FEED";
const COOKIE_NAME = "kora_admin_session";
const FD_BASE = "https://api.football-data.org/v4";
const CF_ANALYTICS_TOKEN = "96a4cd7b256d41d88e6b1af851aa9a22";

const LEAGUES = [
  { name: "الدوري الإنجليزي", code: "PL" },
  { name: "الدوري الإسباني", code: "PD" },
  { name: "الدوري الإيطالي", code: "SA" },
  { name: "الدوري الألماني", code: "BL1" },
  { name: "الدوري الفرنسي", code: "FL1" },
  { name: "دوري أبطال أوروبا", code: "CL" },
  { name: "الدوري الهولندي", code: "DED" },
  { name: "الدوري البرتغالي", code: "PPL" },
  { name: "دوري البطولة الإنجليزية", code: "ELC" },
  { name: "الدوري البرازيلي", code: "BSA" },
  { name: "كأس العالم", code: "WC" },
  { name: "كأس أمم أوروبا", code: "EC" }
];

const LEAGUE_NAMES = LEAGUES.map((l) => l.name);

function buildEmptyStandings() {
  const out = {};
  for (const lg of LEAGUE_NAMES) out[lg] = [];
  return out;
}

const SEED_DATA = {
  updatedAt: "2026-12-22T00:00:00.000Z",
  lastSyncStatus: "بيانات أولية جاهزة",
  seeded: true,
  admins: [],
  ads: {
    enabled: false,
    client: "",
    slots: { top: "", mid: "", bottom: "" }
  },
  live: {
    enabled: false,
    title: "البث المباشر",
    matchLabel: "",
    streamUrl: "",
    mode: "iframe",
    servers: [],
    note: ""
  },
  today: [],
  tomorrow: [],
  results: [],
  news: [
    {
      id: "n-welcome-1",
      title: "مرحباً بكم في عالم الكرة — تغطية شاملة لجميع البطولات المتاحة",
      source: "التحرير",
      time: "اليوم",
      manual: true
    }
  ],
  standings: buildEmptyStandings()
};

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "vary": "Origin"
  };
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders
    }
  });
}

function cloneSeed() {
  return JSON.parse(JSON.stringify(SEED_DATA));
}

function normalizeUrl(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function sanitizeAdClient(raw) {
  const v = String(raw || "").trim();
  return /^ca-pub-\d{8,20}$/.test(v) ? v : "";
}

function sanitizeAdSlot(raw) {
  const v = String(raw || "").trim();
  return /^\d{5,20}$/.test(v) ? v : "";
}

function parseServersInput(rawServers) {
  if (Array.isArray(rawServers)) {
    return rawServers
      .map((s, idx) => ({
        label: String(s?.label || `سيرفر ${idx + 1}`).trim().slice(0, 60) || `سيرفر ${idx + 1}`,
        url: normalizeUrl(s?.url),
        mode: s?.mode === "video" ? "video" : "iframe"
      }))
      .filter((s) => Boolean(s.url))
      .slice(0, 8);
  }
  if (typeof rawServers === "string") {
    return rawServers
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const parts = line.split("|").map((p) => p.trim());
        let label = `سيرفر ${idx + 1}`;
        let url = "";
        let mode = "iframe";
        if (parts.length === 1) {
          url = normalizeUrl(parts[0]);
        } else if (parts.length === 2) {
          label = parts[0] || label;
          url = normalizeUrl(parts[1]);
        } else {
          label = parts[0] || label;
          url = normalizeUrl(parts[1]);
          mode = parts[2]?.toLowerCase() === "video" ? "video" : "iframe";
        }
        return { label: label.slice(0, 60), url, mode };
      })
      .filter((s) => Boolean(s.url))
      .slice(0, 8);
  }
  return [];
}

function sanitizeLiveConfig(raw, fallbackUrl = "") {
  const obj = raw && typeof raw === "object" ? raw : {};
  const normalizedUrl = normalizeUrl(obj.streamUrl);
  const mode = obj.mode === "video" ? "video" : "iframe";
  const servers = parseServersInput(obj.servers);
  const primaryUrl = normalizedUrl || servers[0]?.url || (obj.streamUrl ? fallbackUrl : "");
  const finalServers = servers.length
    ? servers
    : (primaryUrl ? [{ label: "السيرفر الرئيسي", url: primaryUrl, mode }] : []);

  return {
    enabled: Boolean(obj.enabled),
    title: String(obj.title || "البث المباشر").trim().slice(0, 120) || "البث المباشر",
    matchLabel: String(obj.matchLabel || "").trim().slice(0, 160),
    streamUrl: primaryUrl,
    mode,
    servers: finalServers,
    note: String(obj.note || "").trim().slice(0, 240)
  };
}

function escapeHtml(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function parseCookies(request) {
  const header = request.headers.get("cookie") || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function timingSafeEqual(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) {
    diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  }
  return diff === 0;
}

async function signSessionToken(secret, expMs) {
  const payload = `${expMs}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(`kora-session:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${payload}.${hex}`;
}

async function verifySessionToken(secret, token) {
  if (!secret || !token || !token.includes(".")) return false;
  const [expStr, sigHex] = token.split(".");
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return false;
  const expected = await signSessionToken(secret, expMs);
  const expectedSig = expected.split(".")[1];
  return timingSafeEqual(sigHex, expectedSig);
}

async function getAuthInfo(request, env) {
  const ownerEmail = String(env?.OWNER_EMAIL || "").trim().toLowerCase();
  const adminKey = String(env?.ADMIN_KEY || "").trim();
  const cookies = parseCookies(request);
  const token = cookies[COOKIE_NAME] || "";
  const keySessionValid = adminKey ? await verifySessionToken(adminKey, token) : false;

  const cfEmail = String(request.headers.get("cf-access-authenticated-user-email") || "")
    .trim()
    .toLowerCase();

  let role = "guest";
  let email = cfEmail || "";

  if (keySessionValid) {
    role = "owner";
    email = ownerEmail || "owner";
  } else if (cfEmail && ownerEmail && cfEmail === ownerEmail) {
    role = "owner";
  }

  return {
    authenticated: role === "owner" || role === "admin",
    role,
    email,
    authMode: keySessionValid ? "admin_key" : (cfEmail ? "cf_access" : "none"),
    ownerConfigured: Boolean(ownerEmail),
    adminKeyConfigured: Boolean(adminKey),
    apiKeyConfigured: Boolean(String(env?.FOOTBALL_DATA_API_KEY || "").trim()),
    kvBound: Boolean(env?.KORA_KV)
  };
}

function normalizeDataShape(raw, fallback, env = null) {
  const rawObj = raw && typeof raw === "object" ? raw : {};
  const standings = {};
  for (const lg of LEAGUE_NAMES) {
    const rows = Array.isArray(rawObj?.standings?.[lg]) ? rawObj.standings[lg] : [];
    standings[lg] = rows;
  }

  const envClient = sanitizeAdClient(env?.ADSENSE_CLIENT || "");
  const rawAds = rawObj?.ads && typeof rawObj.ads === "object" ? rawObj.ads : {};
  const ads = {
    enabled: Boolean(rawAds.enabled),
    client: sanitizeAdClient(rawAds.client) || envClient,
    slots: {
      top: sanitizeAdSlot(rawAds?.slots?.top),
      mid: sanitizeAdSlot(rawAds?.slots?.mid),
      bottom: sanitizeAdSlot(rawAds?.slots?.bottom)
    }
  };

  const live = sanitizeLiveConfig(rawObj?.live, "");

  return {
    ...fallback,
    ...rawObj,
    seeded: true,
    updatedAt: rawObj.updatedAt || fallback.updatedAt,
    lastSyncStatus: rawObj.lastSyncStatus || fallback.lastSyncStatus,
    admins: Array.isArray(rawObj.admins) ? rawObj.admins : [],
    ads,
    live,
    today: Array.isArray(rawObj.today) ? rawObj.today : [],
    tomorrow: Array.isArray(rawObj.tomorrow) ? rawObj.tomorrow : [],
    results: Array.isArray(rawObj.results) ? rawObj.results : [],
    news: Array.isArray(rawObj.news) ? rawObj.news : [],
    standings
  };
}

async function getSiteData(env) {
  const fallback = cloneSeed();
  if (!env?.KORA_KV) return normalizeDataShape(fallback, fallback, env);
  try {
    const raw = await env.KORA_KV.get(KV_KEY, { type: "json" });
    const normalized = normalizeDataShape(raw, fallback, env);
    if (!raw || typeof raw !== "object") {
      await env.KORA_KV.put(KV_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return normalizeDataShape(fallback, fallback, env);
  }
}

async function saveSiteData(env, data, statusText) {
  const payload = normalizeDataShape(
    {
      ...data,
      seeded: true,
      updatedAt: new Date().toISOString(),
      lastSyncStatus: statusText || data.lastSyncStatus || "محدث يدوياً"
    },
    cloneSeed(),
    env
  );
  if (env?.KORA_KV) {
    await env.KORA_KV.put(KV_KEY, JSON.stringify(payload));
  }
  return payload;
}

function getDateStrInTz(offsetDays = 0, timeZone = "Africa/Casablanca") {
  const now = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function formatMatchTime(utcIso, timeZone = "Africa/Casablanca") {
  if (!utcIso) return "";
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return utcIso;
  return d.toLocaleTimeString("ar-MA", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function mapMatchStatus(status) {
  switch (status) {
    case "IN_PLAY":
    case "PAUSED":
      return "مباشر";
    case "FINISHED":
      return "انتهت";
    case "POSTPONED":
      return "مؤجلة";
    case "CANCELLED":
      return "ملغاة";
    default:
      return "مجدولة";
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchFootballData(path, apiKey) {
  const headers = { Accept: "application/json" };
  if (apiKey) headers["X-Auth-Token"] = apiKey;
  const res = await fetch(`${FD_BASE}${path}`, { headers });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(`football-data ${res.status}: ${bodyText.slice(0, 120)}`);
  }
  return res.json();
}

function mergeLeagueMatches(existingList, apiList, leagueName) {
  const keepOtherLeagues = (existingList || []).filter((x) => x && x.league !== leagueName);
  const prevLeagueList = (existingList || []).filter((x) => x && x.league === leagueName);
  const byId = new Map(prevLeagueList.map((x) => [String(x.id), x]));
  const byPair = new Map(prevLeagueList.map((x) => [`${x.home}|${x.away}`, x]));
  const manualOnly = prevLeagueList.filter((x) => x && x.manual && !String(x.id).startsWith("fd-"));

  const mergedApi = (apiList || []).map((m) => {
    const prev = byId.get(String(m.id)) || byPair.get(`${m.home}|${m.away}`);
    return {
      ...m,
      streamUrl: prev?.streamUrl || m.streamUrl || "",
      streamLabel: prev?.streamLabel || m.streamLabel || "بث مباشر"
    };
  });

  const apiIds = new Set(mergedApi.map((x) => String(x.id)));
  const extraManual = manualOnly.filter((x) => !apiIds.has(String(x.id)));
  return [...keepOtherLeagues, ...extraManual, ...mergedApi];
}

function flattenStandingsForFeed(standingsObj) {
  const out = [];
  if (!standingsObj || typeof standingsObj !== "object") return out;
  for (const [league, rows] of Object.entries(standingsObj)) {
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      out.push({
        league,
        pos: r.pos,
        team: r.team,
        p: r.played ?? r.p ?? 0,
        w: r.won ?? r.w ?? 0,
        d: r.draw ?? r.d ?? 0,
        l: r.lost ?? r.l ?? 0,
        pts: r.pts ?? 0
      });
    }
  }
  return out;
}

async function runRealSync(current, env, targetCode = "") {
  const apiKey = String(env?.FOOTBALL_DATA_API_KEY || "").trim();
  if (!apiKey) {
    return {
      data: current,
      ok: false,
      message: "أضف FOOTBALL_DATA_API_KEY في إعدادات الـ Worker لتفعيل المزامنة التلقائية الكاملة"
    };
  }

  const targets = targetCode
    ? LEAGUES.filter((l) => l.code === targetCode.toUpperCase())
    : LEAGUES;

  if (!targets.length) {
    return { data: current, ok: false, message: "رمز البطولة غير معروف" };
  }

  const tomorrowDate = getDateStrInTz(1, "Africa/Casablanca");
  const dateFrom = getDateStrInTz(-1, "Africa/Casablanca");

  const next = normalizeDataShape(current, cloneSeed(), env);
  const errors = [];
  let syncedCount = 0;

  for (let i = 0; i < targets.length; i++) {
    const lg = targets[i];
    if (i > 0) await sleep(6500);

    const lgToday = [];
    const lgTomorrow = [];
    const lgResults = [];

    try {
      const matchesJson = await fetchFootballData(
        `/competitions/${lg.code}/matches?dateFrom=${dateFrom}&dateTo=${tomorrowDate}`,
        apiKey
      );
      for (const m of (matchesJson?.matches || [])) {
        const utcDate = m.utcDate || "";
        const matchDay = utcDate
          ? new Intl.DateTimeFormat("en-CA", {
              timeZone: "Africa/Casablanca",
              year: "numeric",
              month: "2-digit",
              day: "2-digit"
            }).format(new Date(utcDate))
          : "";
        const home = m?.homeTeam?.shortName || m?.homeTeam?.name || "الفريق الأول";
        const away = m?.awayTeam?.shortName || m?.awayTeam?.name || "الفريق الثاني";
        const ftHome = m?.score?.fullTime?.home;
        const ftAway = m?.score?.fullTime?.away;
        const scoreStr =
          typeof ftHome === "number" && typeof ftAway === "number"
            ? `${ftHome} - ${ftAway}`
            : "";
        const row = {
          id: `fd-${m.id}`,
          league: lg.name,
          home,
          away,
          time: formatMatchTime(utcDate, "Africa/Casablanca"),
          score: scoreStr,
          status: mapMatchStatus(m.status),
          streamUrl: "",
          streamLabel: "بث مباشر",
          manual: false
        };

        if (m.status === "FINISHED") lgResults.push(row);
        else if (matchDay === tomorrowDate) lgTomorrow.push(row);
        else lgToday.push(row);
      }

      if (lgToday.length || lgTomorrow.length || lgResults.length) {
        next.today = mergeLeagueMatches(next.today, lgToday, lg.name);
        next.tomorrow = mergeLeagueMatches(next.tomorrow, lgTomorrow, lg.name);
        next.results = mergeLeagueMatches(next.results, lgResults, lg.name);
      }
      syncedCount++;
    } catch (err) {
      errors.push(`${lg.code} matches: ${err.message}`);
    }

    if (targets.length === 1 || i < targets.length - 1) {
      await sleep(6500);
    }

    try {
      const stJson = await fetchFootballData(`/competitions/${lg.code}/standings`, apiKey);
      const totalTable = (stJson?.standings || []).find((s) => s.type === "TOTAL") || stJson?.standings?.[0];
      const rows = (totalTable?.table || []).map((r) => ({
        pos: Number(r.position) || 0,
        team: r?.team?.shortName || r?.team?.name || "",
        played: Number(r.playedGames) || 0,
        won: Number(r.won) || 0,
        draw: Number(r.draw) || 0,
        lost: Number(r.lost) || 0,
        gf: Number(r.goalsFor) || 0,
        ga: Number(r.goalsAgainst) || 0,
        gd: Number(r.goalDifference) || 0,
        pts: Number(r.points) || 0
      }));
      if (rows.length > 0) next.standings[lg.name] = rows;
    } catch (err) {
      errors.push(`${lg.code} standings: ${err.message}`);
    }
  }

  const label = targetCode ? `بطولة ${targetCode}` : `${syncedCount}/${targets.length} بطولات`;
  const statusText = errors.length
    ? `مزامنة جزئية (${label} · ${errors.length} تنبيه)`
    : `مزامنة كاملة (${label})`;

  const saved = await saveSiteData(env, next, statusText);

  if (env?.KORA_KV) {
    const feedPayload = {
      updatedAt: saved.updatedAt,
      today: saved.today,
      tomorrow: saved.tomorrow,
      results: saved.results,
      news: saved.news,
      standings: flattenStandingsForFeed(saved.standings)
    };
    await env.KORA_KV.put(FEED_KEY, JSON.stringify(feedPayload));
  }

  return {
    data: saved,
    ok: errors.length === 0,
    message: errors.length ? errors.join(" | ") : statusText
  };
}

function buildHeadTags(data) {
  const adClient = sanitizeAdClient(data?.ads?.client || "");
  const adScriptTag = data?.ads?.enabled && adClient
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adClient)}" crossorigin="anonymous"></script>`
    : "";
  const cfAnalyticsTag = CF_ANALYTICS_TOKEN
    ? `<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "${CF_ANALYTICS_TOKEN}"}'></script><!-- End Cloudflare Web Analytics -->`
    : "";
  return `${adScriptTag}\n  ${cfAnalyticsTag}`;
}

function renderFooterHtml() {
  return `<footer class="wrap" style="padding-top:8px;padding-bottom:24px;">
    <div class="card row" style="font-size:0.9rem;">
      <div class="meta">عالم الكرة</div>
      <div class="row">
        <a href="/mobasher">البث المباشر</a>
        <a href="/about">من نحن</a>
        <a href="/privacy">سياسة الخصوصية</a>
        <a href="/contact">اتصل بنا</a>
      </div>
    </div>
  </footer>`;
}

function renderInfoPageHtml(title, paragraphs, data, auth) {
  const bodyHtml = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} - عالم الكرة</title>
  ${buildHeadTags(data)}
  <style>
    body{margin:0;font-family:system-ui,sans-serif;background:#0b1220;color:#f8fafc}
    header{background:#060a14;border-bottom:1px solid #283856;padding:12px 14px}
    .wrap{max-width:920px;margin:0 auto;padding:14px}
    .row{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
    .card{background:#152036;border:1px solid #283856;border-radius:12px;padding:18px;line-height:1.85}
    .meta{color:#94a3b8;font-size:0.85rem}
    a{color:#86efac;text-decoration:none}
  </style>
</head>
<body>
  <header>
    <div class="wrap row">
      <strong>عالم الكرة</strong>
      <div class="row">
        <a href="/">الرئيسية</a>
        <a href="/mobasher">البث المباشر</a>
        ${auth?.authenticated ? '<a href="/admin">الإدارة</a>' : ""}
      </div>
    </div>
  </header>
  <main class="wrap">
    <div class="card">
      <h1 style="margin:0 0 10px;font-size:1.3rem;">${escapeHtml(title)}</h1>
      ${bodyHtml}
    </div>
  </main>
  ${renderFooterHtml()}
</body>
</html>`;
}

function renderLivePageHtml(data, auth) {
  const live = sanitizeLiveConfig(data?.live, "");
  const servers = Array.isArray(live.servers) ? live.servers : [];
  const initialServer = servers[0] || { label: "السيرفر الرئيسي", url: live.streamUrl || "", mode: live.mode || "iframe" };
  const safeServersJson = JSON.stringify(servers).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(live.title)} - عالم الكرة</title>
  ${buildHeadTags(data)}
  <style>
    body{margin:0;font-family:system-ui,sans-serif;background:#070c16;color:#f8fafc}
    header{background:#04070d;border-bottom:1px solid #1e293b;padding:12px 14px}
    .wrap{max-width:1080px;margin:0 auto;padding:14px}
    .row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
    .card{background:#0f172a;border:1px solid #1e293b;border-radius:14px;padding:16px}
    .badge{background:#dc2626;color:#fff;padding:4px 10px;border-radius:999px;font-size:0.8rem;font-weight:700}
    .servers{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .srv-btn{background:#1e293b;color:#f8fafc;border:1px solid #334155;padding:8px 14px;border-radius:9px;cursor:pointer;font-weight:600}
    .srv-btn.active{background:#22c55e;color:#052e16;border-color:#22c55e}
    .player{position:relative;width:100%;aspect-ratio:16/9;background:#000;border-radius:12px;overflow:hidden;margin-top:12px;border:1px solid #1e293b}
    .player iframe,.player video{width:100%;height:100%;border:0;display:block}
    .empty{display:grid;place-items:center;height:100%;color:#94a3b8;padding:16px;text-align:center}
    .meta{color:#94a3b8;font-size:0.9rem;margin-top:10px}
    .actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
    .btn{display:inline-block;background:#dc2626;color:#fff;padding:9px 14px;border-radius:9px;font-weight:700;border:none;cursor:pointer}
    .btn.sec{background:#1e293b;color:#e2e8f0}
    a{color:#86efac;text-decoration:none}
  </style>
</head>
<body>
  <header>
    <div class="wrap row">
      <div class="row">
        <strong>عالم الكرة</strong>
        <span class="badge">LIVE</span>
      </div>
      <div class="row">
        <a href="/">الرئيسية</a>
        ${auth?.authenticated ? '<a href="/admin">الإدارة</a>' : ""}
      </div>
    </div>
  </header>
  <main class="wrap">
    <div class="card">
      <div class="row">
        <h1 style="margin:0;font-size:1.25rem;">${escapeHtml(live.title)}</h1>
        ${live.matchLabel ? `<span class="meta" style="margin:0;">${escapeHtml(live.matchLabel)}</span>` : ""}
      </div>

      <div class="servers" id="servers-bar"></div>

      <div class="player" id="player-box">
        <div class="empty">جاري تحميل المشغل...</div>
      </div>

      <div class="actions">
        <button type="button" class="btn sec" id="reload-btn">إعادة تحميل البث</button>
        <button type="button" class="btn sec" id="fs-btn">ملء الشاشة</button>
        <a class="btn" id="ext-link" target="_blank" rel="noopener noreferrer" href="${escapeHtml(initialServer.url || "#")}" style="${initialServer.url ? "" : "display:none"}">فتح في نافذة مستقلة</a>
      </div>

      ${live.note ? `<div class="meta">${escapeHtml(live.note)}</div>` : ""}
    </div>
  </main>
  ${renderFooterHtml()}
  <script>
    const SERVERS = ${safeServersJson};
    const ENABLED = ${live.enabled ? "true" : "false"};
    let activeIdx = 0;

    function renderPlayer() {
      const box = document.getElementById("player-box");
      const ext = document.getElementById("ext-link");
      const bar = document.getElementById("servers-bar");
      if (!box || !bar) return;

      if (!SERVERS.length) {
        bar.innerHTML = "";
        box.innerHTML = '<div class="empty">البث المباشر غير مفعّل حالياً أو لم يُضف رابط البث بعد.</div>';
        if (ext) ext.style.display = "none";
        return;
      }

      bar.innerHTML = SERVERS.map((s, i) =>
        '<button type="button" class="srv-btn ' + (i === activeIdx ? "active" : "") + '" data-srv="' + i + '">' +
        (s.label || ("سيرفر " + (i + 1))) + "</button>"
      ).join("");

      const cur = SERVERS[activeIdx] || SERVERS[0];
      if (!ENABLED || !cur.url) {
        box.innerHTML = '<div class="empty">البث متوقف مؤقتاً من لوحة الإدارة.</div>';
      } else if (cur.mode === "video") {
        box.innerHTML = '<video controls autoplay playsinline src="' + cur.url + '"></video>';
      } else {
        box.innerHTML = '<iframe src="' + cur.url + '" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>';
      }

      if (ext) {
        ext.href = cur.url || "#";
        ext.style.display = cur.url ? "inline-block" : "none";
      }
    }

    document.getElementById("servers-bar")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-srv]");
      if (!btn) return;
      activeIdx = Number(btn.dataset.srv) || 0;
      renderPlayer();
    });

    document.getElementById("reload-btn")?.addEventListener("click", renderPlayer);
    document.getElementById("fs-btn")?.addEventListener("click", async () => {
      const box = document.getElementById("player-box");
      if (box?.requestFullscreen) {
        try { await box.requestFullscreen(); } catch {}
      }
    });

    renderPlayer();
  </script>
</body>
</html>`;
}

function renderAdminLoginHtml(errorText = "", keyMissing = false) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>دخول الإدارة - عالم الكرة</title>
  <style>
    body { margin:0; font-family:system-ui,sans-serif; background:#0b1220; color:#f8fafc; display:grid; place-items:center; min-height:100vh; padding:16px; }
    .box { width:100%; max-width:390px; background:#152036; border:1px solid #283856; border-radius:14px; padding:22px; }
    input, button { width:100%; padding:12px; border-radius:10px; border:1px solid #283856; font-size:1rem; margin-top:10px; box-sizing:border-box; }
    input { background:#0b1220; color:#f8fafc; }
    button { background:#22c55e; color:#052e16; font-weight:700; cursor:pointer; border:none; }
    .err { color:#fca5a5; font-size:0.9rem; margin-top:10px; line-height:1.5; }
    .hint { color:#94a3b8; font-size:0.85rem; margin-top:6px; line-height:1.5; }
    a { color:#86efac; text-decoration:none; font-size:0.9rem; display:inline-block; margin-top:14px; }
  </style>
</head>
<body>
  <form class="box" method="POST" action="/admin/login">
    <h2 style="margin:0 0 6px;">دخول الإدارة</h2>
    <div class="hint">أدخل رمز <code>ADMIN_KEY</code> للنشر والتعديل من داخل الموقع فقط.</div>
    ${keyMissing ? '<div class="err">تنبيه: متغير ADMIN_KEY غير مقروء في إعدادات الـ Worker حالياً.</div>' : ""}
    <input type="password" name="key" placeholder="الرمز السري" required autofocus />
    <button type="submit">دخول</button>
    ${errorText ? `<div class="err">${errorText}</div>` : ""}
    <a href="/">العودة إلى الصفحة الرئيسية</a>
  </form>
</body>
</html>`;
}

function renderSiteHtml(data, auth) {
  const isAdmin = auth.authenticated;
  const live = sanitizeLiveConfig(data?.live, "");
  const serversText = (live.servers || [])
    .map((s) => `${s.label} | ${s.url} | ${s.mode}`)
    .join("\n");

  const publicData = {
    updatedAt: data.updatedAt,
    lastSyncStatus: isAdmin ? data.lastSyncStatus : "",
    ads: data.ads,
    live,
    today: data.today,
    tomorrow: data.tomorrow,
    results: data.results,
    news: data.news,
    standings: data.standings,
    admins: isAdmin ? data.admins : []
  };
  const safeData = JSON.stringify(publicData).replace(/</g, "\\u003c");
  const safeAuth = JSON.stringify(auth).replace(/</g, "\\u003c");
  const leagueOptionsHtml = LEAGUES.map((l) => `<option value="${l.name}"></option>`).join("");
  const syncCodeOptionsHtml = LEAGUES.map(
    (l) => `<option value="${l.code}">${l.name} (${l.code})</option>`
  ).join("");

  const adminSection = isAdmin ? `
    <section id="panel-admin" class="panel">
      <div class="card">
        <div class="row">
          <h2 style="margin:0;">المزامنة التلقائية (جميع البطولات الـ 12)</h2>
          <div class="row">
            <select id="sync-league-code">${syncCodeOptionsHtml}</select>
            <button type="button" class="secondary" id="sync-one-btn">مزامنة بطولة</button>
            <button type="button" class="btn" id="sync-btn">مزامنة الكل</button>
          </div>
        </div>
        <div class="meta" style="margin-top:8px;">
          حالة مفتاح API: ${auth.apiKeyConfigured ? "FOOTBALL_DATA_API_KEY مضبوط" : "FOOTBALL_DATA_API_KEY غير مضبوط"}
        </div>
        <div id="msg" class="meta" style="margin-top:8px;"></div>
      </div>

      <div class="card">
        <div class="row">
          <h2 style="margin:0;">إعدادات صفحة البث المباشر (/mobasher)</h2>
          <a href="/mobasher" target="_blank" rel="noopener noreferrer">فتح /mobasher</a>
        </div>
        <form id="live-form" class="grid" style="margin-top:10px;">
          <label class="row" style="justify-content:flex-start;gap:8px;">
            <input id="live-enabled" type="checkbox" ${live.enabled ? "checked" : ""} />
            <span>تفعيل صفحة البث المباشر</span>
          </label>
          <input id="live-title" value="${escapeHtml(live.title)}" placeholder="عنوان الصفحة (مثال: البث المباشر)" />
          <input id="live-match-label" value="${escapeHtml(live.matchLabel)}" placeholder="المباراة الحالية (مثال: ريال مدريد vs برشلونة)" />
          <input id="live-stream-url" value="${escapeHtml(live.streamUrl)}" placeholder="الرابط الرئيسي (https://...)" />
          <select id="live-mode">
            <option value="iframe" ${live.mode === "iframe" ? "selected" : ""}>تضمين iframe</option>
            <option value="video" ${live.mode === "video" ? "selected" : ""}>مشغل فيديو مباشر (video)</option>
          </select>
          <textarea id="live-servers" rows="3" placeholder="سيرفرات إضافية (كل سطر: الاسم | الرابط | iframe أو video)">${escapeHtml(serversText)}</textarea>
          <input id="live-note" value="${escapeHtml(live.note)}" placeholder="ملاحظة للزوار (اختياري)" />
          <button class="btn" type="submit">حفظ إعدادات البث</button>
        </form>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">إعدادات إعلانات AdSense</h2>
        <form id="ads-form" class="grid">
          <label class="row" style="justify-content:flex-start;gap:8px;">
            <input id="ads-enabled" type="checkbox" ${data.ads.enabled ? "checked" : ""} />
            <span>تفعيل إعلانات AdSense في الموقع</span>
          </label>
          <input id="ads-client" value="${data.ads.client || ""}" placeholder="Publisher ID (مثال: ca-pub-1234567890123456)" />
          <input id="ads-slot-top" value="${data.ads.slots.top || ""}" placeholder="Slot أعلى الصفحة" />
          <input id="ads-slot-mid" value="${data.ads.slots.mid || ""}" placeholder="Slot وسط الصفحة" />
          <input id="ads-slot-bottom" value="${data.ads.slots.bottom || ""}" placeholder="Slot أسفل الصفحة" />
          <button class="btn" type="submit">حفظ إعدادات الإعلانات</button>
        </form>
      </div>

      <div class="card">
        <div class="row">
          <h2 id="form-title" style="margin:0;">نشر / تعديل مباراة أو خبر أو رابط بث</h2>
          <button type="button" class="secondary" id="cancel-edit-btn" style="display:none;">إلغاء التعديل</button>
        </div>
        <form id="item-form" class="grid" style="margin-top:10px;">
          <input id="edit-id" type="hidden" />
          <input id="edit-orig-section" type="hidden" />
          <select id="section-select">
            <option value="today">مباريات اليوم</option>
            <option value="tomorrow">مباريات الغد</option>
            <option value="results">النتائج</option>
            <option value="news">الأخبار</option>
          </select>
          <input id="league-select" list="league-options" value="الدوري الإنجليزي" placeholder="اكتب اسم البطولة (مثال: دوري أبطال أوروبا)" required />
          <datalist id="league-options">${leagueOptionsHtml}</datalist>
          <input id="home-input" placeholder="الفريق الأول أو عنوان الخبر" required />
          <input id="away-input" placeholder="الفريق الثاني (للأخبار اتركه فارغاً)" />
          <input id="extra-input" placeholder="التوقيت أو النتيجة" />
          <input id="status-input" placeholder="الحالة (مجدولة / مباشر / انتهت)" />
          <input id="stream-url-input" placeholder="رابط البث (https://...)" />
          <input id="stream-label-input" placeholder="نص الزر (مثال: بث مباشر)" />
          <button class="btn" id="submit-item-btn" type="submit">نشر</button>
        </form>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">جميع العناصر المنشورة</h2>
        <div id="admin-items-list"></div>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">إدارة المشرفين وأدوات الصيانة</h2>
        <form id="admin-form" class="row" style="margin-bottom:10px;">
          <input id="admin-email-input" type="email" placeholder="بريد مشرف" style="flex:1;min-width:200px;" required />
          <button class="btn" type="submit">إضافة</button>
        </form>
        <div id="admins-list" style="margin-bottom:12px;"></div>
        <button type="button" class="danger" id="reset-btn">إعادة ضبط البيانات</button>
      </div>
    </section>` : "";

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>عالم الكرة</title>
  ${buildHeadTags(data)}
  <style>
    body { margin:0; font-family:system-ui,sans-serif; background:#0b1220; color:#f8fafc; }
    header { background:#060a14; border-bottom:1px solid #283856; position:sticky; top:0; z-index:10; }
    .wrap { max-width:1040px; margin:0 auto; padding:14px; }
    .tabs { display:flex; gap:8px; overflow-x:auto; margin-top:10px; }
    .tab-btn { background:#152036; color:#f8fafc; border:1px solid #283856; padding:8px 12px; border-radius:10px; cursor:pointer; white-space:nowrap; }
    .tab-btn.active { background:#22c55e; color:#052e16; font-weight:700; }
    .panel { display:none; }
    .panel.active { display:block; }
    .card { background:#152036; border:1px solid #283856; border-radius:12px; padding:14px; margin-bottom:12px; }
    .row { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
    .meta { color:#94a3b8; font-size:0.85rem; }
    .err-text { color:#fca5a5; font-weight:700; }
    .ok-text { color:#86efac; font-weight:700; }
    .live-btn { background:#dc2626; color:#fff; text-decoration:none; padding:7px 12px; border-radius:8px; font-weight:700; }
    .grid { display:grid; gap:10px; }
    input, select, textarea, button.btn, button.secondary { padding:10px; border-radius:8px; border:1px solid #283856; background:#0b1220; color:#f8fafc; font-family:inherit; }
    button.btn { background:#22c55e; color:#052e16; font-weight:700; cursor:pointer; border:none; }
    button.secondary { background:#1e293b; color:#f8fafc; cursor:pointer; }
    button.danger { background:#ef4444; color:#fff; border:none; padding:6px 10px; border-radius:8px; cursor:pointer; }
    .table-wrap { overflow-x:auto; }
    table { width:100%; border-collapse:collapse; margin-top:8px; min-width:520px; }
    th, td { border-bottom:1px solid #283856; padding:7px; text-align:right; font-size:0.9rem; }
    .ad-slot { display:none; margin:12px 0; text-align:center; }
    .ad-slot.active { display:block; }
    a { color:#86efac; text-decoration:none; }
  </style>
</head>
<body>
  <header>
    <div class="wrap">
      <div class="row">
        <div>
          <h1 style="margin:0;font-size:1.15rem;">عالم الكرة</h1>
          <div class="meta" id="sync-meta"></div>
        </div>
        <div class="row">
          <a href="/mobasher">البث المباشر</a>
          ${isAdmin ? '<a href="/admin/logout" style="color:#fca5a5;">خروج</a>' : ""}
        </div>
      </div>
      <div class="tabs">
        <button class="tab-btn active" data-tab="today">مباريات اليوم</button>
        <button class="tab-btn" data-tab="tomorrow">مباريات الغد</button>
        <button class="tab-btn" data-tab="results">النتائج</button>
        <button class="tab-btn" data-tab="news">الأخبار</button>
        <button class="tab-btn" data-tab="standings">الترتيب الكامل</button>
        ${isAdmin ? '<button class="tab-btn" data-tab="admin">نشر / إدارة</button>' : ""}
      </div>
    </div>
  </header>
  <main class="wrap">
    <div id="ad-top" class="ad-slot"></div>
    <section id="panel-today" class="panel active"></section>
    <section id="panel-tomorrow" class="panel"></section>
    <div id="ad-mid" class="ad-slot"></div>
    <section id="panel-results" class="panel"></section>
    <section id="panel-news" class="panel"></section>
    <section id="panel-standings" class="panel"></section>
    ${adminSection}
    <div id="ad-bottom" class="ad-slot"></div>
  </main>
  ${renderFooterHtml()}
  <script>
    let state = ${safeData};
    const AUTH = ${safeAuth};
    const IS_ADMIN = Boolean(AUTH.authenticated);
    let selectedLeague = "ALL";
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

    function formatDate(iso) {
      if (!iso) return "";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleString("ar-MA", { dateStyle: "short", timeStyle: "short" });
    }

    function setMsg(text, isErr = false) {
      const el = document.getElementById("msg");
      if (!el) return;
      el.className = "meta " + (isErr ? "err-text" : "ok-text");
      el.textContent = text;
    }

    async function apiJson(url, opts) {
      const res = await fetch(url, { credentials: "same-origin", ...opts });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(\`(\${res.status}) \${payload.error || res.statusText || "فشل الطلب"}\`);
      return payload;
    }

    function renderAds() {
      const ads = state.ads || {};
      const client = ads.client || "";
      const slots = ads.slots || {};
      for (const pos of ["top", "mid", "bottom"]) {
        const el = document.getElementById("ad-" + pos);
        if (!el) continue;
        const slotId = slots[pos] || "";
        if (ads.enabled && client && slotId) {
          el.className = "ad-slot active";
          el.innerHTML = \`<ins class="adsbygoogle" style="display:block" data-ad-client="\${esc(client)}" data-ad-slot="\${esc(slotId)}" data-ad-format="auto" data-full-width-responsive="true"></ins>\`;
          try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch {}
        } else {
          el.className = "ad-slot";
          el.innerHTML = "";
        }
      }
    }

    function renderMatches(sec, list) {
      if (!list?.length) return '<div class="card meta">لا يوجد محتوى حالياً.</div>';
      return list.map((m) => \`
        <div class="card"><div class="row">
          <div>
            <div class="meta">\${esc(m.league)} · \${esc(m.status || "")}</div>
            <div><strong>\${esc(m.home)}</strong> vs <strong>\${esc(m.away)}</strong></div>
            <div class="meta">\${esc(m.score || m.time || "")}</div>
          </div>
          <div class="row">
            \${m.streamUrl ? \`<a class="live-btn" target="_blank" rel="noopener noreferrer" href="\${esc(m.streamUrl)}">\${esc(m.streamLabel || "بث مباشر")}</a>\` : ""}
            \${IS_ADMIN ? \`
              <button class="secondary" data-edit="\${esc(sec)}|\${esc(m.id)}">تعديل</button>
              <button class="danger" data-del="\${esc(sec)}|\${esc(m.id)}">حذف</button>
            \` : ""}
          </div>
        </div></div>
      \`).join("");
    }

    function renderNews(list) {
      if (!list?.length) return '<div class="card meta">لا توجد أخبار.</div>';
      return list.map((n) => \`
        <div class="card"><div class="row">
          <div><strong>\${esc(n.title)}</strong><div class="meta">\${esc(n.source || "")} · \${esc(n.time || "")}</div></div>
          \${IS_ADMIN ? \`
            <button class="secondary" data-edit="news|\${esc(n.id)}">تعديل</button>
            <button class="danger" data-del="news|\${esc(n.id)}">حذف</button>
          \` : ""}
        </div></div>
      \`).join("");
    }

    function renderStandingsCards(st) {
      const leagues = Object.keys(st || {});
      const visibleLeagues = selectedLeague === "ALL" ? leagues : leagues.filter((lg) => lg === selectedLeague);
      return visibleLeagues.map((lg) => {
        const rows = st[lg] || [];
        return \`
          <div class="card">
            <h3>\${esc(lg)} (\${rows.length} فريق)</h3>
            <div class="table-wrap">
              <table>
                <thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>فوز</th><th>تعادل</th><th>خسارة</th><th>له</th><th>عليه</th><th>فارق</th><th>نقاط</th></tr></thead>
                <tbody>
                  \${rows.map((r) => \`
                    <tr>
                      <td>\${esc(r.pos)}</td>
                      <td><strong>\${esc(r.team)}</strong></td>
                      <td>\${esc(r.played)}</td>
                      <td>\${esc(r.won ?? "-")}</td>
                      <td>\${esc(r.draw ?? "-")}</td>
                      <td>\${esc(r.lost ?? "-")}</td>
                      <td>\${esc(r.gf ?? "-")}</td>
                      <td>\${esc(r.ga ?? "-")}</td>
                      <td>\${esc(r.gd ?? "-")}</td>
                      <td><strong>\${esc(r.pts)}</strong></td>
                    </tr>
                  \`).join("")}
                </tbody>
              </table>
            </div>
          </div>
        \`;
      }).join("");
    }

    function renderStandings(st) {
      const leagues = Object.keys(st || {});
      const filterBar = \`
        <div class="card row">
          <strong>اختر البطولة:</strong>
          <select id="league-filter">
            <option value="ALL" \${selectedLeague === "ALL" ? "selected" : ""}>كل البطولات</option>
            \${leagues.map((lg) => \`<option value="\${esc(lg)}" \${selectedLeague === lg ? "selected" : ""}>\${esc(lg)}</option>\`).join("")}
          </select>
        </div>
      \`;
      return \`\${filterBar}<div id="standings-cards">\${renderStandingsCards(st)}</div>\`;
    }

    function renderAdminItems() {
      const box = document.getElementById("admin-items-list");
      if (!box || !IS_ADMIN) return;
      const rows = [];
      for (const sec of ["today", "tomorrow", "results", "news"]) {
        for (const item of (state[sec] || [])) {
          const title = sec === "news" ? (item.title || "") : \`\${item.home || ""} vs \${item.away || ""}\`;
          rows.push(\`
            <div class="row" style="padding:8px 0;border-bottom:1px solid #283856;">
              <div><div class="meta">\${esc(sec)} · \${esc(item.league || item.source || "")}</div><div><strong>\${esc(title)}</strong></div></div>
              <div class="row">
                <button class="secondary" data-edit="\${esc(sec)}|\${esc(item.id)}">تعديل</button>
                <button class="danger" data-del="\${esc(sec)}|\${esc(item.id)}">حذف</button>
              </div>
            </div>
          \`);
        }
      }
      box.innerHTML = rows.length ? rows.join("") : '<div class="meta">لا توجد عناصر.</div>';
    }

    function renderAdmins() {
      const box = document.getElementById("admins-list");
      if (!box || !IS_ADMIN) return;
      const list = state.admins || [];
      box.innerHTML = list.length
        ? list.map((email) => \`<div class="row" style="padding:6px 0;border-bottom:1px solid #283856;"><span>\${esc(email)}</span><button class="danger" data-del-admin="\${esc(email)}">إزالة</button></div>\`).join("")
        : '<div class="meta">لا يوجد مشرفون إضافيون.</div>';
    }

    function syncSectionFields() {
      const sec = document.getElementById("section-select")?.value || "today";
      const isNews = sec === "news";
      const isResults = sec === "results";

      const leagueEl = document.getElementById("league-select");
      const homeEl = document.getElementById("home-input");
      const awayEl = document.getElementById("away-input");
      const extraEl = document.getElementById("extra-input");
      const statusEl = document.getElementById("status-input");
      const streamUrlEl = document.getElementById("stream-url-input");
      const streamLabelEl = document.getElementById("stream-label-input");

      if (leagueEl) {
        leagueEl.placeholder = isNews
          ? "مصدر الخبر (مثال: التحرير أو اسم البطولة)"
          : "اكتب اسم البطولة (مثال: دوري أبطال أوروبا)";
      }
      if (homeEl) {
        homeEl.placeholder = isNews ? "عنوان الخبر" : "الفريق الأول";
      }
      if (awayEl) {
        awayEl.style.display = isNews ? "none" : "";
        awayEl.required = !isNews;
      }
      if (extraEl) {
        extraEl.placeholder = isNews
          ? "الوقت (مثال: الآن)"
          : isResults
            ? "النتيجة (مثال: 2 - 1)"
            : "التوقيت (مثال: 20:00)";
      }
      if (statusEl) statusEl.style.display = isNews ? "none" : "";
      if (streamUrlEl) streamUrlEl.style.display = isNews ? "none" : "";
      if (streamLabelEl) streamLabelEl.style.display = isNews ? "none" : "";
    }

    function resetItemForm() {
      const form = document.getElementById("item-form");
      if (!form) return;
      form.reset();
      document.getElementById("edit-id").value = "";
      document.getElementById("edit-orig-section").value = "";
      document.getElementById("league-select").value = "الدوري الإنجليزي";
      document.getElementById("form-title").textContent = "نشر / تعديل مباراة أو خبر أو رابط بث";
      document.getElementById("submit-item-btn").textContent = "نشر";
      document.getElementById("cancel-edit-btn").style.display = "none";
      syncSectionFields();
    }

    function render() {
      const meta = document.getElementById("sync-meta");
      if (meta) {
        if (IS_ADMIN) {
          const kvNote = AUTH.kvBound ? "KV متصل" : "KV غير مربوط";
          meta.textContent = \`\${state.lastSyncStatus || ""} · \${kvNote} · آخر تحديث: \${formatDate(state.updatedAt)}\`;
        } else {
          meta.textContent = \`آخر تحديث: \${formatDate(state.updatedAt)}\`;
        }
      }
      document.getElementById("panel-today").innerHTML = renderMatches("today", state.today);
      document.getElementById("panel-tomorrow").innerHTML = renderMatches("tomorrow", state.tomorrow);
      document.getElementById("panel-results").innerHTML = renderMatches("results", state.results);
      document.getElementById("panel-news").innerHTML = renderNews(state.news);
      document.getElementById("panel-standings").innerHTML = renderStandings(state.standings);
      renderAdminItems();
      renderAdmins();
      renderAds();
    }

    function switchTab(tab) {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
      document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + tab));
    }

    document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    document.getElementById("panel-standings")?.addEventListener("change", (e) => {
      if (e.target?.id !== "league-filter") return;
      selectedLeague = e.target.value;
      const cardsBox = document.getElementById("standings-cards");
      if (cardsBox) cardsBox.innerHTML = renderStandingsCards(state.standings);
      else document.getElementById("panel-standings").innerHTML = renderStandings(state.standings);
    });
    document.getElementById("section-select")?.addEventListener("change", syncSectionFields);

    render();
    syncSectionFields();
    if (IS_ADMIN) switchTab("admin");

    document.getElementById("cancel-edit-btn")?.addEventListener("click", resetItemForm);

    document.getElementById("sync-one-btn")?.addEventListener("click", async () => {
      const code = document.getElementById("sync-league-code")?.value || "";
      setMsg(\`جاري مزامنة \${code}...\`);
      try {
        const out = await apiJson(\`/api/sync?code=\${encodeURIComponent(code)}\`, { method: "POST" });
        state = out.data || out;
        render();
        setMsg(out.message || "تمت المزامنة.", !out.ok);
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("sync-btn")?.addEventListener("click", async () => {
      const codes = ${JSON.stringify(LEAGUES.map((l) => l.code))};
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        setMsg(\`جاري مزامنة \${code} (\${i + 1}/\${codes.length})...\`);
        try {
          const out = await apiJson(\`/api/sync?code=\${encodeURIComponent(code)}\`, { method: "POST" });
          state = out.data || out;
          render();
          if (!out.ok) setMsg(out.message || \`تنبيه في \${code}\`, true);
        } catch (err) {
          setMsg(\`\${code}: \${err.message}\`, true);
          break;
        }
      }
      setMsg("انتهت مزامنة البطولات.");
    });

    document.getElementById("live-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        state = await apiJson("/api/live", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            enabled: document.getElementById("live-enabled").checked,
            title: document.getElementById("live-title").value.trim(),
            matchLabel: document.getElementById("live-match-label").value.trim(),
            streamUrl: document.getElementById("live-stream-url").value.trim(),
            mode: document.getElementById("live-mode").value,
            servers: document.getElementById("live-servers").value,
            note: document.getElementById("live-note").value.trim()
          })
        });
        render();
        setMsg("تم حفظ إعدادات البث المباشر.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("ads-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        state = await apiJson("/api/ads", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            enabled: document.getElementById("ads-enabled").checked,
            client: document.getElementById("ads-client").value.trim(),
            slots: {
              top: document.getElementById("ads-slot-top").value.trim(),
              mid: document.getElementById("ads-slot-mid").value.trim(),
              bottom: document.getElementById("ads-slot-bottom").value.trim()
            }
          })
        });
        render();
        setMsg("تم حفظ إعدادات AdSense.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("item-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = document.getElementById("edit-id").value.trim();
      const origSection = document.getElementById("edit-orig-section").value.trim();
      const section = document.getElementById("section-select").value;
      const league = document.getElementById("league-select").value.trim() || "بطولة أخرى";
      const home = document.getElementById("home-input").value.trim();
      const away = document.getElementById("away-input").value.trim();
      const extra = document.getElementById("extra-input").value.trim();
      const status = document.getElementById("status-input").value.trim();
      const streamUrl = document.getElementById("stream-url-input").value.trim();
      const streamLabel = document.getElementById("stream-label-input").value.trim();
      const id = editId || (section === "news" ? "n-" : section + "-") + Date.now();
      const item = section === "news"
        ? { id, title: home, source: league, time: extra || "الآن" }
        : {
            id, league, home, away: away || "منافس",
            time: section === "results" ? "" : (extra || "19:00"),
            score: section === "results" ? (extra || "0 - 0") : "",
            status: status || (section === "results" ? "انتهت" : "مجدولة"),
            streamUrl, streamLabel: streamLabel || "بث مباشر"
          };
      try {
        state = await apiJson("/api/items", {
          method: editId ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ section, origSection: origSection || section, item })
        });
        resetItemForm();
        render();
        setMsg("تم الحفظ.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.addEventListener("click", async (e) => {
      const editBtn = e.target.closest("[data-edit]");
      if (editBtn && IS_ADMIN) {
        const [section, id] = editBtn.dataset.edit.split("|");
        const item = (state[section] || []).find((x) => x.id === id);
        if (!item) return;
        switchTab("admin");
        document.getElementById("edit-id").value = item.id;
        document.getElementById("edit-orig-section").value = section;
        document.getElementById("section-select").value = section;
        document.getElementById("league-select").value = item.league || item.source || "";
        document.getElementById("home-input").value = section === "news" ? (item.title || "") : (item.home || "");
        document.getElementById("away-input").value = item.away || "";
        document.getElementById("extra-input").value = section === "results" ? (item.score || "") : (item.time || "");
        document.getElementById("status-input").value = item.status || "";
        document.getElementById("stream-url-input").value = item.streamUrl || "";
        document.getElementById("stream-label-input").value = item.streamLabel || "";
        document.getElementById("form-title").textContent = "تعديل العنصر";
        document.getElementById("submit-item-btn").textContent = "حفظ التعديل";
        document.getElementById("cancel-edit-btn").style.display = "inline-block";
        syncSectionFields();
        return;
      }
      const delBtn = e.target.closest("[data-del]");
      if (delBtn && IS_ADMIN) {
        const [section, id] = delBtn.dataset.del.split("|");
        try {
          state = await apiJson(\`/api/items/\${encodeURIComponent(id)}?section=\${encodeURIComponent(section)}\`, { method: "DELETE" });
          render();
          setMsg("تم الحذف.");
        } catch (err) { setMsg(err.message, true); }
      }
      const delAdmin = e.target.closest("[data-del-admin]");
      if (delAdmin && IS_ADMIN) {
        try {
          state = await apiJson(\`/api/admins?email=\${encodeURIComponent(delAdmin.dataset.delAdmin)}\`, { method: "DELETE" });
          render();
          setMsg("تمت الإزالة.");
        } catch (err) { setMsg(err.message, true); }
      }
    });

    document.getElementById("admin-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        state = await apiJson("/api/admins", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: document.getElementById("admin-email-input").value.trim() })
        });
        e.target.reset();
        render();
        setMsg("تمت الإضافة.");
      } catch (err) { setMsg(err.message, true); }
    });

    document.getElementById("reset-btn")?.addEventListener("click", async () => {
      try {
        state = await apiJson("/api/reset", { method: "POST" });
        render();
        setMsg("تمت إعادة الضبط.");
      } catch (err) { setMsg(err.message, true); }
    });
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const auth = await getAuthInfo(request, env);
    const isAdmin = auth.authenticated;

    if (request.method === "OPTIONS" && (path === "/api/feed" || path === "/api/state")) {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (path === "/api/feed" && request.method === "GET") {
      const cors = corsHeaders(request);
      try {
        const storedFeed = env?.KORA_KV ? await env.KORA_KV.get(FEED_KEY, { type: "json" }) : null;
        if (storedFeed && typeof storedFeed === "object") {
          const hasAnyData =
            (Array.isArray(storedFeed.today) && storedFeed.today.length > 0) ||
            (Array.isArray(storedFeed.tomorrow) && storedFeed.tomorrow.length > 0) ||
            (Array.isArray(storedFeed.standings) && storedFeed.standings.length > 0);
          if (hasAnyData) {
            return jsonResponse(storedFeed, 200, cors);
          }
        }
      } catch {
        // Fall back to KORA_SITE_DATA_V6 below
      }

      const siteData = await getSiteData(env);
      return jsonResponse({
        updatedAt: siteData.updatedAt,
        today: siteData.today || [],
        tomorrow: siteData.tomorrow || [],
        results: siteData.results || [],
        news: siteData.news || [],
        standings: flattenStandingsForFeed(siteData.standings)
      }, 200, cors);
    }

    if (path === "/admin/login" && request.method === "POST") {
      const form = await request.formData().catch(() => null);
      const key = String(form?.get("key") || "").trim();
      const expected = String(env?.ADMIN_KEY || "").trim();
      if (!expected) {
        return new Response(renderAdminLoginHtml("ADMIN_KEY غير مضبوط في إعدادات الـ Worker", true), {
          status: 500, headers: { "content-type": "text/html; charset=utf-8" }
        });
      }
      if (!timingSafeEqual(key, expected)) {
        return new Response(renderAdminLoginHtml("الرمز غير صحيح", false), {
          status: 401, headers: { "content-type": "text/html; charset=utf-8" }
        });
      }
      const expMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
      const token = await signSessionToken(expected, expMs);
      const secureFlag = url.protocol === "https:" ? "; Secure" : "";
      return new Response(null, {
        status: 302,
        headers: {
          Location: "/admin",
          "Set-Cookie": `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly${secureFlag}; SameSite=Lax; Max-Age=2592000`
        }
      });
    }

    if (path === "/admin/logout") {
      const secureFlag = url.protocol === "https:" ? "; Secure" : "";
      return new Response(null, {
        status: 302,
        headers: { Location: "/", "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly${secureFlag}; SameSite=Lax; Max-Age=0` }
      });
    }

    if (path === "/admin") {
      if (!isAdmin) {
        return new Response(renderAdminLoginHtml("", !auth.adminKeyConfigured), {
          status: 200, headers: { "content-type": "text/html; charset=utf-8" }
        });
      }
      const data = await getSiteData(env);
      return new Response(renderSiteHtml(data, auth), {
        status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (path === "/api/me") return jsonResponse(auth);

    const data = await getSiteData(env);

    if (path === "/ads.txt") {
      const client = sanitizeAdClient(data?.ads?.client || env?.ADSENSE_CLIENT || "");
      const pubId = client.replace(/^ca-/, "");
      const content = pubId
        ? `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`
        : "# AdSense publisher ID not configured yet\n";
      return new Response(content, {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" }
      });
    }

    if (path === "/live") {
      return Response.redirect(`${url.origin}/mobasher`, 302);
    }

    if (path === "/mobasher" || (url.hostname.startsWith("live.") && path === "/")) {
      return new Response(renderLivePageHtml(data, auth), {
        status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (path === "/about") {
      return new Response(renderInfoPageHtml("من نحن", [
        "عالم الكرة منصة عربية لمتابعة مواعيد المباريات والنتائج وجداول الترتيب والأخبار الرياضية مع صفحة مخصصة للبث المباشر.",
        "تعتمد البيانات التلقائية على واجهة football-data.org v4 إلى جانب النشر اليدوي من لوحة الإدارة."
      ], data, auth), {
        status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (path === "/privacy") {
      return new Response(renderInfoPageHtml("سياسة الخصوصية", [
        "نحترم خصوصية الزوار ولا نطلب إنشاء حسابات لتصفح المباريات أو الجداول.",
        "يستخدم الموقع Cloudflare Web Analytics لقياس الزيارات بشكل مجمّع، وقد تظهر إعلانات Google AdSense عند تفعيلها مع مراعاة إعدادات الموافقة والخصوصية في منطقتك."
      ], data, auth), {
        status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (path === "/contact") {
      const contactEmail = String(env?.OWNER_EMAIL || "koramoha89@gmail.com").trim();
      return new Response(renderInfoPageHtml("اتصل بنا", [
        `للاستفسارات التحريرية أو الملاحظات التقنية أو طلبات الإعلان، يمكنك التواصل عبر البريد: ${contactEmail}`
      ], data, auth), {
        status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (path === "/api/state") {
      return jsonResponse({
        ...data,
        lastSyncStatus: isAdmin ? data.lastSyncStatus : "",
        admins: isAdmin ? data.admins : []
      }, 200, corsHeaders(request));
    }
    if (["POST", "PUT", "DELETE"].includes(request.method) && !isAdmin) return jsonResponse({ error: "غير مصرح" }, 403);

    if (path === "/api/live" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const prevUrl = data?.live?.streamUrl || "";
      const nextLive = sanitizeLiveConfig(body, prevUrl);
      if (body.streamUrl && !normalizeUrl(body.streamUrl)) {
        return jsonResponse({ error: "رابط البث غير صالح (يجب أن يبدأ بـ https:// أو http://)" }, 400);
      }
      data.live = nextLive;
      return jsonResponse(await saveSiteData(env, data, "تحديث إعدادات البث المباشر"));
    }

    if (path === "/api/ads" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      data.ads = {
        enabled: Boolean(body.enabled),
        client: sanitizeAdClient(body.client),
        slots: {
          top: sanitizeAdSlot(body?.slots?.top),
          mid: sanitizeAdSlot(body?.slots?.mid),
          bottom: sanitizeAdSlot(body?.slots?.bottom)
        }
      };
      return jsonResponse(await saveSiteData(env, data, "تحديث إعلانات AdSense"));
    }

    if (path === "/api/items" && (request.method === "POST" || request.method === "PUT")) {
      const body = await request.json().catch(() => ({}));
      const section = body.section;
      const origSection = body.origSection || section;
      const item = body.item;
      if (!["today", "tomorrow", "results", "news"].includes(section) || !item?.id) {
        return jsonResponse({ error: "بيانات غير صالحة" }, 400);
      }
      const normalizedItem = {
        ...item,
        league: String(item.league || "").trim(),
        streamUrl: normalizeUrl(item.streamUrl),
        manual: true
      };
      if (request.method === "PUT" && ["today", "tomorrow", "results", "news"].includes(origSection)) {
        data[origSection] = (data[origSection] || []).filter((x) => x.id !== item.id);
      }
      data[section] = [normalizedItem, ...(data[section] || []).filter((x) => x.id !== item.id)];
      return jsonResponse(await saveSiteData(env, data, "محدث يدوياً"));
    }

    if (path.startsWith("/api/items/") && request.method === "DELETE") {
      const id = decodeURIComponent(path.replace("/api/items/", ""));
      const section = url.searchParams.get("section");
      if (!["today", "tomorrow", "results", "news"].includes(section)) return jsonResponse({ error: "قسم غير صالح" }, 400);
      data[section] = (data[section] || []).filter((x) => x.id !== id);
      return jsonResponse(await saveSiteData(env, data, "محدث يدوياً"));
    }

    if (path === "/api/admins" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const email = String(body.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) return jsonResponse({ error: "بريد غير صالح" }, 400);
      data.admins = [...new Set([...(data.admins || []), email])];
      return jsonResponse(await saveSiteData(env, data, "تحديث المشرفين"));
    }

    if (path === "/api/admins" && request.method === "DELETE") {
      const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
      data.admins = (data.admins || []).filter((x) => x !== email);
      return jsonResponse(await saveSiteData(env, data, "تحديث المشرفين"));
    }

    if (path === "/api/sync" && request.method === "POST") {
      const code = url.searchParams.get("code") || "";
      const result = await runRealSync(data, env, code);
      return jsonResponse(result);
    }

    if (path === "/api/reset" && request.method === "POST") {
      const fresh = cloneSeed();
      fresh.admins = data.admins || [];
      fresh.ads = data.ads;
      fresh.live = data.live;
      return jsonResponse(await saveSiteData(env, fresh, "إعادة ضبط أولية"));
    }

    return new Response(renderSiteHtml(data, auth), {
      status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
    });
  },

  async scheduled(_event, env) {
    const current = await getSiteData(env);
    await runRealSync(current, env);
  }
};
