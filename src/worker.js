const KV_KEY = "KORA_SITE_DATA_V5";

const LEAGUES_5 = [
  "الدوري الإنجليزي",
  "الدوري الإسباني",
  "الدوري الإيطالي",
  "الدوري الألماني",
  "الدوري الفرنسي"
];

const LEAGUE_CODES = [
  { code: "PL", name: "الدوري الإنجليزي" },
  { code: "PD", name: "الدوري الإسباني" },
  { code: "SA", name: "الدوري الإيطالي" },
  { code: "BL1", name: "الدوري الألماني" },
  { code: "FL1", name: "الدوري الفرنسي" }
];

const SEED_DATA = {
  updatedAt: "2026-12-20T21:12:00.000Z",
  lastSyncStatus: "بيانات أولية جاهزة",
  admins: [],
  today: [
    {
      id: "t-epl-1",
      league: "الدوري الإنجليزي",
      home: "أرسنال",
      away: "ليفربول",
      time: "17:30 UTC",
      status: "مجدولة",
      streamUrl: "",
      streamLabel: "بث مباشر",
      manual: false
    },
    {
      id: "t-laliga-1",
      league: "الدوري الإسباني",
      home: "ريال مدريد",
      away: "برشلونة",
      time: "20:00 UTC",
      status: "مجدولة",
      streamUrl: "",
      streamLabel: "بث مباشر",
      manual: false
    }
  ],
  tomorrow: [
    {
      id: "tm-seriea-1",
      league: "الدوري الإيطالي",
      home: "إنتر ميلان",
      away: "ميلان",
      time: "19:45 UTC",
      status: "مجدولة",
      streamUrl: "",
      streamLabel: "بث مباشر",
      manual: false
    },
    {
      id: "tm-ligue1-1",
      league: "الدوري الفرنسي",
      home: "باريس سان جيرمان",
      away: "مارسيليا",
      time: "20:00 UTC",
      status: "مجدولة",
      streamUrl: "",
      streamLabel: "بث مباشر",
      manual: false
    }
  ],
  results: [
    {
      id: "r-bundes-1",
      league: "الدوري الألماني",
      home: "بايرن ميونخ",
      away: "دورتموند",
      score: "3 - 1",
      status: "انتهت",
      streamUrl: "",
      streamLabel: "ملخص / بث",
      manual: false
    }
  ],
  news: [
    {
      id: "n-1",
      title: "استعدادات مكثفة قبل قمة الجولة في الدوريات الأوروبية الخمس",
      source: "عالم الكرة",
      time: "اليوم",
      manual: false
    }
  ],
  standings: {
    "الدوري الإنجليزي": [
      { pos: 1, team: "أرسنال", played: 16, pts: 38 },
      { pos: 2, team: "ليفربول", played: 16, pts: 36 },
      { pos: 3, team: "مانشستر سيتي", played: 16, pts: 34 }
    ],
    "الدوري الإسباني": [
      { pos: 1, team: "ريال مدريد", played: 16, pts: 40 },
      { pos: 2, team: "برشلونة", played: 16, pts: 39 },
      { pos: 3, team: "أتلتيكو مدريد", played: 16, pts: 35 }
    ],
    "الدوري الإيطالي": [
      { pos: 1, team: "إنتر ميلان", played: 15, pts: 35 },
      { pos: 2, team: "نابولي", played: 15, pts: 34 },
      { pos: 3, team: "ميلان", played: 15, pts: 31 }
    ],
    "الدوري الألماني": [
      { pos: 1, team: "بايرن ميونخ", played: 15, pts: 37 },
      { pos: 2, team: "باير ليفركوزن", played: 15, pts: 33 },
      { pos: 3, team: "دورتموند", played: 15, pts: 29 }
    ],
    "الدوري الفرنسي": [
      { pos: 1, team: "باريس سان جيرمان", played: 16, pts: 41 },
      { pos: 2, team: "موناكو", played: 16, pts: 33 },
      { pos: 3, team: "مارسيليا", played: 16, pts: 31 }
    ]
  }
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function cloneSeed() {
  return JSON.parse(JSON.stringify(SEED_DATA));
}

function normalizeEmail(val) {
  return String(val || "").trim().toLowerCase();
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

function getCallerEmail(request, env) {
  const headerEmail = request.headers.get("cf-access-authenticated-user-email");
  if (headerEmail) return normalizeEmail(headerEmail);
  if (env && env.DEV_OWNER_EMAIL) return normalizeEmail(env.DEV_OWNER_EMAIL);
  return "";
}

function resolveAccess(request, env, data) {
  const email = getCallerEmail(request, env);
  const ownerEmail = normalizeEmail(env && env.OWNER_EMAIL);
  const admins = Array.isArray(data.admins) ? data.admins.map(normalizeEmail) : [];

  if (!email) {
    return { email: "", role: "guest", ownerConfigured: Boolean(ownerEmail) };
  }
  if (ownerEmail && email === ownerEmail) {
    return { email, role: "owner", ownerConfigured: true };
  }
  if (admins.includes(email)) {
    return { email, role: "admin", ownerConfigured: Boolean(ownerEmail) };
  }
  return { email, role: "guest", ownerConfigured: Boolean(ownerEmail) };
}

function isEmptyData(raw) {
  if (!raw || typeof raw !== "object") return true;
  const hasMatches =
    (Array.isArray(raw.today) && raw.today.length > 0) ||
    (Array.isArray(raw.tomorrow) && raw.tomorrow.length > 0) ||
    (Array.isArray(raw.results) && raw.results.length > 0) ||
    (Array.isArray(raw.news) && raw.news.length > 0);
  const hasStandings = Object.values(raw.standings || {}).some(
    (rows) => Array.isArray(rows) && rows.length > 0
  );
  return !hasMatches && !hasStandings;
}

async function getSiteData(env) {
  const fallback = cloneSeed();
  if (!env || !env.KORA_KV) return fallback;

  try {
    const raw = await env.KORA_KV.get(KV_KEY, { type: "json" });
    if (!raw || typeof raw !== "object" || isEmptyData(raw)) {
      await env.KORA_KV.put(KV_KEY, JSON.stringify(fallback));
      return fallback;
    }

    const standings = {};
    for (const lg of LEAGUES_5) {
      standings[lg] =
        Array.isArray(raw.standings?.[lg]) && raw.standings[lg].length
          ? raw.standings[lg]
          : fallback.standings[lg];
    }

    const admins = Array.isArray(raw.admins)
      ? [...new Set(raw.admins.map(normalizeEmail).filter(Boolean))]
      : [];

    return {
      ...fallback,
      ...raw,
      admins,
      today: Array.isArray(raw.today) ? raw.today : fallback.today,
      tomorrow: Array.isArray(raw.tomorrow) ? raw.tomorrow : fallback.tomorrow,
      results: Array.isArray(raw.results) ? raw.results : fallback.results,
      news: Array.isArray(raw.news) ? raw.news : fallback.news,
      standings
    };
  } catch {
    return fallback;
  }
}

async function saveSiteData(env, data) {
  const fallback = cloneSeed();
  const standings = {};
  for (const lg of LEAGUES_5) {
    standings[lg] = Array.isArray(data.standings?.[lg]) ? data.standings[lg] : fallback.standings[lg];
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    lastSyncStatus: data.lastSyncStatus || "محدث",
    admins: Array.isArray(data.admins)
      ? [...new Set(data.admins.map(normalizeEmail).filter(Boolean))]
      : [],
    today: Array.isArray(data.today) ? data.today : [],
    tomorrow: Array.isArray(data.tomorrow) ? data.tomorrow : [],
    results: Array.isArray(data.results) ? data.results : [],
    news: Array.isArray(data.news) ? data.news : [],
    standings
  };

  if (env && env.KORA_KV) {
    await env.KORA_KV.put(KV_KEY, JSON.stringify(payload));
  }
  return payload;
}

function mergeMatches(existingList, incomingList, section) {
  const existing = Array.isArray(existingList) ? existingList : [];
  const manuals = existing.filter((item) => item && item.manual);

  const byKey = new Map();
  for (const item of existing) {
    const key = `${item.league || ""}|${item.home || ""}|${item.away || ""}`.toLowerCase();
    byKey.set(key, item);
  }

  const mergedIncoming = (incomingList || []).map((inc) => {
    const key = `${inc.league || ""}|${inc.home || ""}|${inc.away || ""}`.toLowerCase();
    const prev = byKey.get(key);
    return {
      ...inc,
      manual: false,
      streamUrl: prev?.streamUrl || inc.streamUrl || "",
      streamLabel:
        prev?.streamLabel ||
        inc.streamLabel ||
        (section === "results" ? "ملخص / بث" : "بث مباشر")
    };
  });

  return [...manuals, ...mergedIncoming];
}

async function fetchExternalFootballData(env) {
  const out = {
    today: [],
    tomorrow: [],
    results: [],
    standings: {},
    sourceUsed: "بيانات أولية + يدوي"
  };

  if (!env || !env.FOOTBALL_API_KEY) return out;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrowStr = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  let anySuccess = false;

  for (const lg of LEAGUE_CODES) {
    try {
      const stRes = await fetch(
        `https://api.football-data.org/v4/competitions/${lg.code}/standings`,
        { headers: { "X-Auth-Token": env.FOOTBALL_API_KEY } }
      );
      if (stRes.ok) {
        const stJson = await stRes.json();
        const table = stJson?.standings?.find((s) => s.type === "TOTAL")?.table || [];
        out.standings[lg.name] = table.map((row) => ({
          pos: row.position,
          team: row.team?.shortName || row.team?.name || "",
          played: row.playedGames,
          pts: row.points
        }));
        anySuccess = true;
      }

      const mRes = await fetch(
        `https://api.football-data.org/v4/competitions/${lg.code}/matches?dateFrom=${todayStr}&dateTo=${tomorrowStr}`,
        { headers: { "X-Auth-Token": env.FOOTBALL_API_KEY } }
      );
      if (mRes.ok) {
        const mJson = await mRes.json();
        for (const m of mJson?.matches || []) {
          const datePart = String(m.utcDate || "").slice(0, 10);
          const timePart = String(m.utcDate || "").slice(11, 16) + " UTC";
          const home = m.homeTeam?.shortName || m.homeTeam?.name || "";
          const away = m.awayTeam?.shortName || m.awayTeam?.name || "";

          if (m.status === "FINISHED") {
            out.results.push({
              id: `fd-r-${m.id}`,
              league: lg.name,
              home,
              away,
              score: `${m.score?.fullTime?.home ?? 0} - ${m.score?.fullTime?.away ?? 0}`,
              status: "انتهت",
              streamUrl: "",
              streamLabel: "ملخص / بث"
            });
          } else if (datePart === todayStr) {
            out.today.push({
              id: `fd-t-${m.id}`,
              league: lg.name,
              home,
              away,
              time: timePart,
              status: m.status === "IN_PLAY" || m.status === "PAUSED" ? "مباشر" : "مجدولة",
              streamUrl: "",
              streamLabel: "بث مباشر"
            });
          } else {
            out.tomorrow.push({
              id: `fd-tm-${m.id}`,
              league: lg.name,
              home,
              away,
              time: timePart,
              status: "مجدولة",
              streamUrl: "",
              streamLabel: "بث مباشر"
            });
          }
        }
        anySuccess = true;
      }
    } catch {
      // استمرار مع باقي الدوريات
    }
  }

  if (anySuccess) out.sourceUsed = "football-data.org";
  return out;
}

async function runSync(env) {
  const current = await getSiteData(env);
  const ext = await fetchExternalFootballData(env);

  const hasMatches =
    ext.today.length > 0 || ext.tomorrow.length > 0 || ext.results.length > 0;
  const hasStandings = Object.values(ext.standings).some(
    (rows) => Array.isArray(rows) && rows.length > 0
  );

  const nextStandings = {};
  for (const lg of LEAGUES_5) {
    nextStandings[lg] =
      hasStandings && Array.isArray(ext.standings[lg]) && ext.standings[lg].length
        ? ext.standings[lg]
        : current.standings[lg] || [];
  }

  const nextData = {
    ...current,
    today: hasMatches ? mergeMatches(current.today, ext.today, "today") : current.today,
    tomorrow: hasMatches ? mergeMatches(current.tomorrow, ext.tomorrow, "tomorrow") : current.tomorrow,
    results: hasMatches ? mergeMatches(current.results, ext.results, "results") : current.results,
    standings: nextStandings,
    lastSyncStatus: ext.sourceUsed
  };

  return saveSiteData(env, nextData);
}

function renderHtml(initialData, access, startOnAdmin) {
  const canEdit = access.role === "owner" || access.role === "admin";
  const publicData = {
    updatedAt: initialData.updatedAt,
    lastSyncStatus: initialData.lastSyncStatus,
    today: initialData.today,
    tomorrow: initialData.tomorrow,
    results: initialData.results,
    news: initialData.news,
    standings: initialData.standings,
    admins: access.role === "owner" ? initialData.admins : []
  };

  const safeData = JSON.stringify(publicData).replace(/</g, "\\u003c");
  const safeAccess = JSON.stringify(access).replace(/</g, "\\u003c");

  const headerAdminLink = canEdit ? '<a href="/admin">لوحة الإدارة</a>' : "";
  const adminTabBtn = canEdit
    ? '<button class="tab-btn" data-tab="admin" type="button">الإدارة</button>'
    : "";
  const adminSection = canEdit
    ? `
    <section id="panel-admin" class="panel">
      <div class="card">
        <h2>إضافة أو تحديث مباراة / خبر مع رابط بث مباشر</h2>
        <form id="item-form" class="grid-form">
          <input id="edit-id" type="hidden" />
          <select id="section-select">
            <option value="today">مباريات اليوم</option>
            <option value="tomorrow">مباريات الغد</option>
            <option value="results">النتائج</option>
            <option value="news">الأخبار</option>
          </select>
          <select id="league-select">
            <option value="الدوري الإنجليزي">الدوري الإنجليزي</option>
            <option value="الدوري الإسباني">الدوري الإسباني</option>
            <option value="الدوري الإيطالي">الدوري الإيطالي</option>
            <option value="الدوري الألماني">الدوري الألماني</option>
            <option value="الدوري الفرنسي">الدوري الفرنسي</option>
            <option value="بطولة أخرى">بطولة أخرى</option>
          </select>
          <input id="home-input" placeholder="الفريق الأول أو عنوان الخبر" required />
          <input id="away-input" placeholder="الفريق الثاني (اتركه فارغاً للأخبار)" />
          <input id="extra-input" placeholder="التوقيت (مثال: 20:00 UTC) أو النتيجة (مثال: 2 - 1)" />
          <input id="stream-url-input" placeholder="رابط البث المباشر (https://...)" />
          <input id="stream-label-input" placeholder="نص زر البث (مثال: بث مباشر)" />
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" type="submit">حفظ / نشر</button>
            <button id="cancel-edit-btn" class="btn secondary" type="button">إلغاء التعديل</button>
          </div>
        </form>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
          <button id="sync-btn" class="btn secondary" type="button">مزامنة تلقائية الآن</button>
          <button id="reset-btn" class="btn secondary" type="button">استعادة الافتراضي</button>
        </div>
      </div>

      <div class="card">
        <h2>تحديث ترتيب فريق في الدوريات الخمس</h2>
        <form id="standing-form" class="grid-form">
          <select id="st-league">
            <option value="الدوري الإنجليزي">الدوري الإنجليزي</option>
            <option value="الدوري الإسباني">الدوري الإسباني</option>
            <option value="الدوري الإيطالي">الدوري الإيطالي</option>
            <option value="الدوري الألماني">الدوري الألماني</option>
            <option value="الدوري الفرنسي">الدوري الفرنسي</option>
          </select>
          <input id="st-pos" type="number" min="1" placeholder="المركز (#)" required />
          <input id="st-team" placeholder="اسم الفريق" required />
          <input id="st-played" type="number" min="0" placeholder="لعب" required />
          <input id="st-pts" type="number" min="0" placeholder="النقاط" required />
          <button class="btn" type="submit">حفظ الترتيب</button>
        </form>
      </div>

      <div class="card" id="owner-admins-card" style="display:none;">
        <h2>إدارة الأدمين (للمالك فقط)</h2>
        <form id="admin-add-form" class="grid-form">
          <input id="admin-email-input" type="email" placeholder="بريد الأدمين (مثال: admin@example.com)" required />
          <button class="btn" type="submit">تعيين أدمين</button>
        </form>
        <div id="admins-list" style="margin-top:10px;"></div>
      </div>

      <div id="msg"></div>
    </section>`
    : "";

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>عالم الكرة</title>
  <style>
    :root {
      --bg: #0b1220;
      --card: #152036;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #22c55e;
      --danger: #ef4444;
      --border: #283856;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
    header { background: #060a14; border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 20; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 14px; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    h1 { margin: 0; font-size: 1.2rem; }
    .nav-links a {
      color: var(--text); text-decoration: none; border: 1px solid var(--border);
      padding: 6px 10px; border-radius: 8px; font-size: 0.85rem; background: var(--card);
    }
    .tabs { display: flex; gap: 8px; overflow-x: auto; padding: 10px 0 4px; }
    .tab-btn {
      background: var(--card); color: var(--text); border: 1px solid var(--border);
      padding: 8px 13px; border-radius: 10px; cursor: pointer; white-space: nowrap; font-size: 0.9rem;
    }
    .tab-btn.active { background: var(--accent); color: #052e16; border-color: var(--accent); font-weight: 700; }
    .panel { display: none; }
    .panel.active { display: block; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px; margin-bottom: 12px; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .meta { color: var(--muted); font-size: 0.85rem; }
    .live-btn {
      display: inline-block; background: #dc2626; color: #fff; text-decoration: none;
      padding: 7px 12px; border-radius: 8px; font-weight: 700; font-size: 0.85rem;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 0.9rem; }
    th, td { border-bottom: 1px solid var(--border); padding: 7px; text-align: right; }
    .grid-form { display: grid; gap: 10px; }
    input, select, button.btn {
      padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border);
      background: #0b1220; color: var(--text); font-size: 0.92rem;
    }
    button.btn { background: var(--accent); color: #052e16; font-weight: 700; cursor: pointer; }
    button.btn.secondary { background: #283856; color: var(--text); }
    button.btn.danger { background: var(--danger); color: #fff; padding: 6px 10px; font-size: 0.8rem; }
    #msg { margin-top: 10px; color: #86efac; min-height: 22px; }
  </style>
</head>
<body>
  <header>
    <div class="wrap" style="padding-top:10px;padding-bottom:10px;">
      <div class="top-bar">
        <h1>عالم الكرة</h1>
        <div class="nav-links" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <a href="/">الرئيسية</a>
          ${headerAdminLink}
        </div>
      </div>
      <nav class="tabs">
        <button class="tab-btn active" data-tab="today" type="button">مباريات اليوم</button>
        <button class="tab-btn" data-tab="tomorrow" type="button">مباريات الغد</button>
        <button class="tab-btn" data-tab="results" type="button">النتائج</button>
        <button class="tab-btn" data-tab="news" type="button">الأخبار</button>
        <button class="tab-btn" data-tab="standings" type="button">الدوريات الخمس</button>
        ${adminTabBtn}
      </nav>
    </div>
  </header>

  <main class="wrap">
    <div class="meta" id="sync-info" style="margin-bottom:10px;"></div>
    <section id="panel-today" class="panel active"></section>
    <section id="panel-tomorrow" class="panel"></section>
    <section id="panel-results" class="panel"></section>
    <section id="panel-news" class="panel"></section>
    <section id="panel-standings" class="panel"></section>
    ${adminSection}
  </main>

  <script>
    let state = ${safeData};
    const access = ${safeAccess};
    const START_ADMIN = ${startOnAdmin && canEdit ? "true" : "false"};

    function esc(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function canEdit() {
      return access.role === "owner" || access.role === "admin";
    }

    function renderMatches(section, list, emptyText) {
      if (!Array.isArray(list) || !list.length) {
        return '<div class="card meta">' + esc(emptyText) + '</div>';
      }
      return list.map(function (m) {
        const right = m.score ? esc(m.score) : esc(m.time || "");
        const stream = m.streamUrl
          ? '<a class="live-btn" target="_blank" rel="noopener noreferrer" href="' + esc(m.streamUrl) + '">' + esc(m.streamLabel || "بث مباشر") + '</a>'
          : '';
        const controls = canEdit()
          ? '<button class="btn secondary" data-edit-section="' + esc(section) + '" data-edit-id="' + esc(m.id) + '" type="button">تعديل</button>' +
            '<button class="btn danger" data-del-section="' + esc(section) + '" data-del-id="' + esc(m.id) + '" type="button">حذف</button>'
          : '';
        return '<div class="card"><div class="row"><div>' +
          '<div class="meta">' + esc(m.league || "") + ' · ' + esc(m.status || "") + '</div>' +
          '<div><strong>' + esc(m.home || "") + '</strong> vs <strong>' + esc(m.away || "") + '</strong></div>' +
          '<div class="meta">' + right + '</div>' +
          '</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' + stream + controls + '</div></div></div>';
      }).join("");
    }

    function renderNews(list) {
      if (!Array.isArray(list) || !list.length) return '<div class="card meta">لا توجد أخبار.</div>';
      return list.map(function (n) {
        const controls = canEdit()
          ? '<button class="btn secondary" data-edit-section="news" data-edit-id="' + esc(n.id) + '" type="button">تعديل</button>' +
            '<button class="btn danger" data-del-section="news" data-del-id="' + esc(n.id) + '" type="button">حذف</button>'
          : '';
        return '<div class="card"><div class="row"><div>' +
          '<div><strong>' + esc(n.title || "") + '</strong></div>' +
          '<div class="meta">' + esc(n.source || "") + ' · ' + esc(n.time || "") + '</div>' +
          '</div><div style="display:flex;gap:8px;">' + controls + '</div></div></div>';
      }).join("");
    }

    function renderStandings(standings) {
      return Object.keys(standings || {}).map(function (lg) {
        const rows = Array.isArray(standings[lg]) ? standings[lg] : [];
        const body = rows.length
          ? rows.map(function (r) {
              return '<tr><td>' + esc(r.pos) + '</td><td>' + esc(r.team) + '</td><td>' + esc(r.played) + '</td><td>' + esc(r.pts) + '</td></tr>';
            }).join("")
          : '<tr><td colspan="4" class="meta">لا يوجد ترتيب مسجل بعد.</td></tr>';
        return '<div class="card"><h3>' + esc(lg) + '</h3><table><thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>نقاط</th></tr></thead><tbody>' + body + '</tbody></table></div>';
      }).join("");
    }

    function renderAdmins() {
      const box = document.getElementById("admins-list");
      if (!box) return;
      const list = Array.isArray(state.admins) ? state.admins : [];
      if (!list.length) {
        box.innerHTML = '<div class="meta">لا يوجد أدمين معيّنون حالياً.</div>';
        return;
      }
      box.innerHTML = list.map(function (email) {
        return '<div class="row card" style="padding:8px 12px;"><span>' + esc(email) + '</span>' +
          '<button class="btn danger" data-remove-admin="' + esc(email) + '" type="button">إزالة</button></div>';
      }).join("");
    }

    function renderAll() {
      document.getElementById("sync-info").textContent =
        "آخر تحديث: " + (state.updatedAt || "-") + " · المصدر: " + (state.lastSyncStatus || "-");

      document.getElementById("panel-today").innerHTML = renderMatches("today", state.today, "لا توجد مباريات اليوم.");
      document.getElementById("panel-tomorrow").innerHTML = renderMatches("tomorrow", state.tomorrow, "لا توجد مباريات الغد.");
      document.getElementById("panel-results").innerHTML = renderMatches("results", state.results, "لا توجد نتائج.");
      document.getElementById("panel-news").innerHTML = renderNews(state.news);
      document.getElementById("panel-standings").innerHTML = renderStandings(state.standings);

      const ownerCard = document.getElementById("owner-admins-card");
      if (ownerCard) {
        ownerCard.style.display = access.role === "owner" ? "block" : "none";
        if (access.role === "owner") renderAdmins();
      }
    }

    function switchTab(tab) {
      if (tab === "admin" && !canEdit()) return;
      document.querySelectorAll(".tab-btn").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-tab") === tab);
      });
      document.querySelectorAll(".panel").forEach(function (p) {
        p.classList.toggle("active", p.id === "panel-" + tab);
      });
    }

    function setMsg(text) {
      const el = document.getElementById("msg");
      if (el) el.textContent = text;
    }

    document.addEventListener("DOMContentLoaded", function () {
      renderAll();
      switchTab(START_ADMIN ? "admin" : "today");

      document.querySelectorAll(".tab-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          switchTab(btn.getAttribute("data-tab"));
        });
      });

      if (!canEdit()) return;

      document.getElementById("cancel-edit-btn").addEventListener("click", function () {
        document.getElementById("edit-id").value = "";
        document.getElementById("item-form").reset();
        setMsg("تم إلغاء التعديل.");
      });

      document.addEventListener("click", async function (e) {
        const editBtn = e.target.closest("[data-edit-id]");
        if (editBtn) {
          const section = editBtn.getAttribute("data-edit-section");
          const id = editBtn.getAttribute("data-edit-id");
          const item = (state[section] || []).find(function (x) { return x.id === id; });
          if (!item) return;
          document.getElementById("edit-id").value = item.id;
          document.getElementById("section-select").value = section;
          document.getElementById("league-select").value = item.league || "الدوري الإنجليزي";
          document.getElementById("home-input").value = section === "news" ? (item.title || "") : (item.home || "");
          document.getElementById("away-input").value = item.away || "";
          document.getElementById("extra-input").value = section === "news" ? (item.time || "") : (item.score || item.time || "");
          document.getElementById("stream-url-input").value = item.streamUrl || "";
          document.getElementById("stream-label-input").value = item.streamLabel || "";
          switchTab("admin");
          setMsg("وضع التعديل مفعّل.");
          return;
        }

        const delBtn = e.target.closest("[data-del-id]");
        if (delBtn) {
          const section = delBtn.getAttribute("data-del-section");
          const id = delBtn.getAttribute("data-del-id");
          const res = await fetch("/api/items/" + encodeURIComponent(id) + "?section=" + encodeURIComponent(section), {
            method: "DELETE"
          });
          if (res.ok) {
            state = await res.json();
            renderAll();
            setMsg("تم الحذف.");
          } else {
            setMsg("تعذر الحذف.");
          }
          return;
        }

        const remAdmin = e.target.closest("[data-remove-admin]");
        if (remAdmin) {
          const email = remAdmin.getAttribute("data-remove-admin");
          const res = await fetch("/api/admins?email=" + encodeURIComponent(email), { method: "DELETE" });
          if (res.ok) {
            state = await res.json();
            renderAll();
            setMsg("تمت إزالة الأدمين.");
          }
        }
      });

      document.getElementById("item-form").addEventListener("submit", async function (e) {
        e.preventDefault();
        const section = document.getElementById("section-select").value;
        const league = document.getElementById("league-select").value;
        const home = document.getElementById("home-input").value.trim();
        const away = document.getElementById("away-input").value.trim();
        const extra = document.getElementById("extra-input").value.trim();
        const streamUrl = document.getElementById("stream-url-input").value.trim();
        const streamLabel = document.getElementById("stream-label-input").value.trim();
        const editId = document.getElementById("edit-id").value.trim();

        const item = section === "news"
          ? {
              id: editId || ("n-" + Date.now()),
              title: home,
              source: league,
              time: extra || "الآن",
              manual: true
            }
          : {
              id: editId || (section + "-" + Date.now()),
              league,
              home,
              away: away || "منافس",
              time: section === "results" ? undefined : (extra || "19:00 UTC"),
              score: section === "results" ? (extra || "0 - 0") : undefined,
              status: section === "results" ? "انتهت" : "مجدولة",
              streamUrl,
              streamLabel: streamLabel || "بث مباشر",
              manual: true
            };

        const res = await fetch("/api/items", {
          method: editId ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ section, item })
        });
        if (res.ok) {
          state = await res.json();
          document.getElementById("edit-id").value = "";
          e.target.reset();
          renderAll();
          setMsg("تم الحفظ بنجاح.");
        } else {
          setMsg("غير مصرح لك بالنشر.");
        }
      });

      document.getElementById("standing-form").addEventListener("submit", async function (e) {
        e.preventDefault();
        const res = await fetch("/api/standings", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            league: document.getElementById("st-league").value,
            row: {
              pos: Number(document.getElementById("st-pos").value),
              team: document.getElementById("st-team").value.trim(),
              played: Number(document.getElementById("st-played").value),
              pts: Number(document.getElementById("st-pts").value)
            }
          })
        });
        if (res.ok) {
          state = await res.json();
          e.target.reset();
          renderAll();
          setMsg("تم تحديث الترتيب.");
        }
      });

      document.getElementById("admin-add-form").addEventListener("submit", async function (e) {
        e.preventDefault();
        const email = document.getElementById("admin-email-input").value.trim();
        const res = await fetch("/api/admins", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email })
        });
        if (res.ok) {
          state = await res.json();
          e.target.reset();
          renderAll();
          setMsg("تم تعيين الأدمين.");
        } else {
          setMsg("تعيين الأدمين متاح للمالك فقط.");
        }
      });

      document.getElementById("sync-btn").addEventListener("click", async function () {
        const res = await fetch("/api/sync", { method: "POST" });
        if (res.ok) {
          state = await res.json();
          renderAll();
          setMsg("تمت المزامنة.");
        }
      });

      document.getElementById("reset-btn").addEventListener("click", async function () {
        const res = await fetch("/api/reset", { method: "POST" });
        if (res.ok) {
          state = await res.json();
          renderAll();
          setMsg("تمت استعادة البيانات الافتراضية.");
        }
      });
    });
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const data = await getSiteData(env);
    const access = resolveAccess(request, env, data);

    if (path === "/api/ping") {
      return jsonResponse({ ok: true, time: new Date().toISOString() });
    }

    if (path === "/api/me") {
      return jsonResponse(access);
    }

    if (path === "/api/state") {
      return jsonResponse({
        updatedAt: data.updatedAt,
        lastSyncStatus: data.lastSyncStatus,
        today: data.today,
        tomorrow: data.tomorrow,
        results: data.results,
        news: data.news,
        standings: data.standings
      });
    }

    const isWrite = ["POST", "PUT", "DELETE"].includes(request.method);
    if (isWrite) {
      if (access.role === "guest") {
        return jsonResponse({ error: "غير مصرح" }, 403);
      }
      if (path.startsWith("/api/admins") && access.role !== "owner") {
        return jsonResponse({ error: "إدارة الأدمين للمالك فقط" }, 403);
      }
      if (path === "/api/reset" && access.role !== "owner") {
        return jsonResponse({ error: "الاستعادة للمالك فقط" }, 403);
      }
    }

    if (path === "/admin" && access.role === "guest") {
      return new Response("Forbidden", { status: 403, headers: { "cache-control": "no-store" } });
    }

    if (path === "/api/items" && (request.method === "POST" || request.method === "PUT")) {
      const body = await request.json().catch(() => ({}));
      const section = body.section;
      const item = body.item;
      if (!["today", "tomorrow", "results", "news"].includes(section) || !item || !item.id) {
        return jsonResponse({ error: "بيانات غير صالحة" }, 400);
      }

      const sanitized = {
        ...item,
        streamUrl: normalizeUrl(item.streamUrl),
        manual: true
      };

      const list = Array.isArray(data[section]) ? [...data[section]] : [];
      const idx = list.findIndex((x) => x.id === sanitized.id);
      if (idx >= 0) {
        list[idx] = sanitized;
      } else {
        list.unshift(sanitized);
      }
      data[section] = list;
      return jsonResponse(await saveSiteData(env, data));
    }

    if (path.startsWith("/api/items/") && request.method === "DELETE") {
      const id = decodeURIComponent(path.replace("/api/items/", ""));
      const section = url.searchParams.get("section");
      if (!["today", "tomorrow", "results", "news"].includes(section)) {
        return jsonResponse({ error: "قسم غير صالح" }, 400);
      }
      data[section] = (data[section] || []).filter((x) => x.id !== id);
      return jsonResponse(await saveSiteData(env, data));
    }

    if (path === "/api/standings" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const league = body.league;
      const row = body.row;
      if (!LEAGUES_5.includes(league) || !row || !row.team) {
        return jsonResponse({ error: "بيانات الترتيب غير صالحة" }, 400);
      }
      const list = Array.isArray(data.standings[league]) ? [...data.standings[league]] : [];
      const teamName = String(row.team).trim();
      const filtered = list.filter((r) => r.team !== teamName);
      filtered.push({
        pos: Number(row.pos) || 1,
        team: teamName,
        played: Number(row.played) || 0,
        pts: Number(row.pts) || 0
      });
      filtered.sort((a, b) => a.pos - b.pos);
      data.standings[league] = filtered;
      return jsonResponse(await saveSiteData(env, data));
    }

    if (path === "/api/admins" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const email = normalizeEmail(body.email);
      if (!email || !email.includes("@")) {
        return jsonResponse({ error: "بريد غير صالح" }, 400);
      }
      data.admins = [...new Set([...(data.admins || []), email])];
      return jsonResponse(await saveSiteData(env, data));
    }

    if (path === "/api/admins" && request.method === "DELETE") {
      const email = normalizeEmail(url.searchParams.get("email"));
      data.admins = (data.admins || []).filter((e) => normalizeEmail(e) !== email);
      return jsonResponse(await saveSiteData(env, data));
    }

    if (path === "/api/sync" && request.method === "POST") {
      return jsonResponse(await runSync(env));
    }

    if (path === "/api/reset" && request.method === "POST") {
      const fresh = cloneSeed();
      fresh.admins = data.admins || [];
      return jsonResponse(await saveSiteData(env, fresh));
    }

    return new Response(renderHtml(data, access, path === "/admin"), {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  },

  async scheduled(_event, env) {
    await runSync(env);
  }
};
