const KV_KEY = "KORA_SITE_DATA_V5";
const COOKIE_NAME = "kora_admin_session";

const LEAGUES_5 = [
  "الدوري الإنجليزي",
  "الدوري الإسباني",
  "الدوري الإيطالي",
  "الدوري الألماني",
  "الدوري الفرنسي"
];

const SEED_DATA = {
  updatedAt: "2026-12-20T21:12:00.000Z",
  lastSyncStatus: "بيانات أولية جاهزة",
  seeded: true,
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
      streamLabel: "ملخص",
      manual: false
    }
  ],
  news: [
    {
      id: "n-ligue1-1",
      title: "انطلاق جولة جديدة في الدوريات الأوروبية الخمسة الكبرى",
      source: "الدوري الفرنسي",
      time: "اليوم",
      manual: false
    }
  ],
  standings: {
    "الدوري الإنجليزي": [
      { pos: 1, team: "أرسنال", played: 16, pts: 39 },
      { pos: 2, team: "ليفربول", played: 16, pts: 37 }
    ],
    "الدوري الإسباني": [
      { pos: 1, team: "ريال مدريد", played: 17, pts: 41 },
      { pos: 2, team: "برشلونة", played: 17, pts: 38 }
    ],
    "الدوري الإيطالي": [],
    "الدوري الألماني": [],
    "الدوري الفرنسي": []
  }
};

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
    kvBound: Boolean(env?.KORA_KV)
  };
}

function normalizeDataShape(raw, fallback) {
  const standings = {};
  for (const lg of LEAGUES_5) {
    const rows = Array.isArray(raw?.standings?.[lg]) ? raw.standings[lg] : fallback.standings[lg] || [];
    standings[lg] = rows;
  }

  const rawObj = raw && typeof raw === "object" ? raw : {};
  const hasAnyContent =
    (Array.isArray(rawObj.today) && rawObj.today.length > 0) ||
    (Array.isArray(rawObj.tomorrow) && rawObj.tomorrow.length > 0) ||
    (Array.isArray(rawObj.results) && rawObj.results.length > 0) ||
    (Array.isArray(rawObj.news) && rawObj.news.length > 0);

  const shouldHydrateSeed = !rawObj.seeded && !hasAnyContent;

  return {
    ...fallback,
    ...rawObj,
    seeded: true,
    updatedAt: rawObj.updatedAt || fallback.updatedAt,
    lastSyncStatus: rawObj.lastSyncStatus || fallback.lastSyncStatus,
    admins: Array.isArray(rawObj.admins) ? rawObj.admins : [],
    today: shouldHydrateSeed ? fallback.today : (Array.isArray(rawObj.today) ? rawObj.today : []),
    tomorrow: shouldHydrateSeed ? fallback.tomorrow : (Array.isArray(rawObj.tomorrow) ? rawObj.tomorrow : []),
    results: shouldHydrateSeed ? fallback.results : (Array.isArray(rawObj.results) ? rawObj.results : []),
    news: shouldHydrateSeed ? fallback.news : (Array.isArray(rawObj.news) ? rawObj.news : []),
    standings
  };
}

async function getSiteData(env) {
  const fallback = cloneSeed();
  if (!env?.KORA_KV) return fallback;
  try {
    const raw = await env.KORA_KV.get(KV_KEY, { type: "json" });
    const normalized = normalizeDataShape(raw, fallback);
    if (!raw || typeof raw !== "object" || (!raw.seeded && !raw.today?.length && !raw.news?.length)) {
      await env.KORA_KV.put(KV_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return fallback;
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
    cloneSeed()
  );
  if (env?.KORA_KV) {
    await env.KORA_KV.put(KV_KEY, JSON.stringify(payload));
  }
  return payload;
}

function mergePeriodicSync(current) {
  const base = normalizeDataShape(current, cloneSeed());
  const seed = cloneSeed();
  const sections = ["today", "tomorrow", "results", "news"];
  for (const sec of sections) {
    const existing = Array.isArray(base[sec]) ? base[sec] : [];
    const manualItems = existing.filter((x) => x && x.manual);
    const seedItems = Array.isArray(seed[sec]) ? seed[sec] : [];
    const mergedMap = new Map();
    for (const item of manualItems) mergedMap.set(item.id, item);
    for (const item of seedItems) {
      if (!mergedMap.has(item.id)) mergedMap.set(item.id, item);
    }
    base[sec] = [...mergedMap.values()];
  }
  return base;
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
  const publicData = {
    updatedAt: data.updatedAt,
    lastSyncStatus: data.lastSyncStatus,
    today: data.today,
    tomorrow: data.tomorrow,
    results: data.results,
    news: data.news,
    standings: data.standings,
    admins: isAdmin ? data.admins : []
  };
  const safeData = JSON.stringify(publicData).replace(/</g, "\\u003c");
  const safeAuth = JSON.stringify(auth).replace(/</g, "\\u003c");

  const adminSection = isAdmin ? `
    <section id="panel-admin" class="panel">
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
          <select id="league-select">
            <option value="الدوري الإنجليزي">الدوري الإنجليزي</option>
            <option value="الدوري الإسباني">الدوري الإسباني</option>
            <option value="الدوري الإيطالي">الدوري الإيطالي</option>
            <option value="الدوري الألماني">الدوري الألماني</option>
            <option value="الدوري الفرنسي">الدوري الفرنسي</option>
          </select>
          <input id="home-input" placeholder="الفريق الأول أو عنوان الخبر" required />
          <input id="away-input" placeholder="الفريق الثاني (للأخبار اتركه فارغاً)" />
          <input id="extra-input" placeholder="التوقيت (20:00 UTC) أو النتيجة (2 - 1)" />
          <input id="status-input" placeholder="الحالة (مجدولة / مباشر / انتهت)" />
          <input id="stream-url-input" placeholder="رابط البث (https://...)" />
          <input id="stream-label-input" placeholder="نص الزر (مثال: بث مباشر)" />
          <button class="btn" id="submit-item-btn" type="submit">نشر</button>
        </form>
        <div id="msg" class="meta" style="margin-top:10px;"></div>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">جميع العناصر المنشورة (تعديل / حذف سريع)</h2>
        <div id="admin-items-list"></div>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">تحديث ترتيب فريق</h2>
        <form id="standing-form" class="grid">
          <select id="st-league">
            <option value="الدوري الإنجليزي">الدوري الإنجليزي</option>
            <option value="الدوري الإسباني">الدوري الإسباني</option>
            <option value="الدوري الإيطالي">الدوري الإيطالي</option>
            <option value="الدوري الألماني">الدوري الألماني</option>
            <option value="الدوري الفرنسي">الدوري الفرنسي</option>
          </select>
          <input id="st-pos" type="number" min="1" placeholder="المركز" required />
          <input id="st-team" placeholder="اسم الفريق" required />
          <input id="st-played" type="number" min="0" placeholder="لعب" required />
          <input id="st-pts" type="number" min="0" placeholder="النقاط" required />
          <button class="btn" type="submit">حفظ الترتيب</button>
        </form>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">إدارة المشرفين (للتوثيق)</h2>
        <form id="admin-form" class="row">
          <input id="admin-email-input" type="email" placeholder="بريد مشرف (مثال: editor@example.com)" style="flex:1;min-width:220px;" required />
          <button class="btn" type="submit">إضافة مشرف</button>
        </form>
        <div id="admins-list" style="margin-top:10px;"></div>
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;">أدوات الصيانة</h2>
        <div class="row">
          <button type="button" class="secondary" id="sync-btn">مزامنة الآن</button>
          <button type="button" class="danger" id="reset-btn">إعادة ضبط البيانات</button>
        </div>
      </div>
    </section>` : "";

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>عالم الكرة</title>
  <style>
    body { margin:0; font-family:system-ui,sans-serif; background:#0b1220; color:#f8fafc; }
    header { background:#060a14; border-bottom:1px solid #283856; position:sticky; top:0; z-index:10; }
    .wrap { max-width:980px; margin:0 auto; padding:14px; }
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
    input, select, button.btn, button.secondary { padding:10px; border-radius:8px; border:1px solid #283856; background:#0b1220; color:#f8fafc; }
    button.btn { background:#22c55e; color:#052e16; font-weight:700; cursor:pointer; border:none; }
    button.secondary { background:#1e293b; color:#f8fafc; cursor:pointer; }
    button.danger { background:#ef4444; color:#fff; border:none; padding:6px 10px; border-radius:8px; cursor:pointer; }
    table { width:100%; border-collapse:collapse; margin-top:8px; }
    th, td { border-bottom:1px solid #283856; padding:7px; text-align:right; }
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
        ${isAdmin ? '<a href="/admin/logout" style="color:#fca5a5;text-decoration:none;">خروج</a>' : ''}
      </div>
      <div class="tabs">
        <button class="tab-btn active" data-tab="today">مباريات اليوم</button>
        <button class="tab-btn" data-tab="tomorrow">مباريات الغد</button>
        <button class="tab-btn" data-tab="results">النتائج</button>
        <button class="tab-btn" data-tab="news">الأخبار</button>
        <button class="tab-btn" data-tab="standings">الترتيب</button>
        ${isAdmin ? '<button class="tab-btn" data-tab="admin">نشر / إدارة</button>' : ''}
      </div>
    </div>
  </header>
  <main class="wrap">
    <section id="panel-today" class="panel active"></section>
    <section id="panel-tomorrow" class="panel"></section>
    <section id="panel-results" class="panel"></section>
    <section id="panel-news" class="panel"></section>
    <section id="panel-standings" class="panel"></section>
    ${adminSection}
  </main>
  <script>
    let state = ${safeData};
    const AUTH = ${safeAuth};
    const IS_ADMIN = Boolean(AUTH.authenticated);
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
      if (!res.ok) {
        const reason = payload.error || res.statusText || "فشل الطلب";
        throw new Error(\`(\${res.status}) \${reason}\`);
      }
      return payload;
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

    function renderStandings(st) {
      return Object.keys(st || {}).map((lg) => {
        const rows = st[lg] || [];
        return \`<div class="card"><h3>\${esc(lg)}</h3><table><thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>نقاط</th></tr></thead><tbody>
          \${rows.map((r) => \`<tr><td>\${esc(r.pos)}</td><td>\${esc(r.team)}</td><td>\${esc(r.played)}</td><td>\${esc(r.pts)}</td></tr>\`).join("")}
        </tbody></table></div>\`;
      }).join("");
    }

    function renderAdminItems() {
      const box = document.getElementById("admin-items-list");
      if (!box || !IS_ADMIN) return;
      const labels = { today: "مباريات اليوم", tomorrow: "مباريات الغد", results: "النتائج", news: "الأخبار" };
      const rows = [];
      for (const sec of ["today", "tomorrow", "results", "news"]) {
        for (const item of (state[sec] || [])) {
          const title = sec === "news" ? (item.title || "") : \`\${item.home || ""} vs \${item.away || ""}\`;
          rows.push(\`
            <div class="row" style="padding:8px 0;border-bottom:1px solid #283856;">
              <div>
                <div class="meta">\${esc(labels[sec])} · \${esc(item.league || item.source || "")}</div>
                <div><strong>\${esc(title)}</strong></div>
              </div>
              <div class="row">
                <button class="secondary" data-edit="\${esc(sec)}|\${esc(item.id)}">تعديل</button>
                <button class="danger" data-del="\${esc(sec)}|\${esc(item.id)}">حذف</button>
              </div>
            </div>
          \`);
        }
      }
      box.innerHTML = rows.length ? rows.join("") : '<div class="meta">لا توجد عناصر منشورة.</div>';
    }

    function renderAdmins() {
      const box = document.getElementById("admins-list");
      if (!box || !IS_ADMIN) return;
      const list = state.admins || [];
      if (!list.length) {
        box.innerHTML = '<div class="meta">لا يوجد مشرفون إضافيون مسجلون.</div>';
        return;
      }
      box.innerHTML = list.map((email) => \`
        <div class="row" style="padding:6px 0;border-bottom:1px solid #283856;">
          <span>\${esc(email)}</span>
          <button class="danger" data-del-admin="\${esc(email)}">إزالة</button>
        </div>
      \`).join("");
    }

    function render() {
      const meta = document.getElementById("sync-meta");
      if (meta) {
        const kvNote = AUTH.kvBound ? "KV متصل" : "KV غير مربوط (وضع مؤقت)";
        meta.textContent = \`\${state.lastSyncStatus || ""} · \${kvNote} · آخر تحديث: \${formatDate(state.updatedAt)}\`;
      }
      document.getElementById("panel-today").innerHTML = renderMatches("today", state.today);
      document.getElementById("panel-tomorrow").innerHTML = renderMatches("tomorrow", state.tomorrow);
      document.getElementById("panel-results").innerHTML = renderMatches("results", state.results);
      document.getElementById("panel-news").innerHTML = renderNews(state.news);
      document.getElementById("panel-standings").innerHTML = renderStandings(state.standings);
      renderAdminItems();
      renderAdmins();
    }

    function switchTab(tab) {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
      document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + tab));
    }

    function resetForm() {
      const form = document.getElementById("item-form");
      if (!form) return;
      form.reset();
      document.getElementById("edit-id").value = "";
      document.getElementById("edit-orig-section").value = "";
      document.getElementById("form-title").textContent = "نشر / تعديل مباراة أو خبر أو رابط بث";
      document.getElementById("submit-item-btn").textContent = "نشر";
      document.getElementById("cancel-edit-btn").style.display = "none";
    }

    document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    render();
    if (IS_ADMIN) switchTab("admin");

    document.getElementById("cancel-edit-btn")?.addEventListener("click", resetForm);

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
        document.getElementById("league-select").value = item.league || item.source || "الدوري الإنجليزي";
        document.getElementById("home-input").value = section === "news" ? (item.title || "") : (item.home || "");
        document.getElementById("away-input").value = item.away || "";
        document.getElementById("extra-input").value = section === "results" ? (item.score || "") : (item.time || "");
        document.getElementById("status-input").value = item.status || "";
        document.getElementById("stream-url-input").value = item.streamUrl || "";
        document.getElementById("stream-label-input").value = item.streamLabel || "";
        document.getElementById("form-title").textContent = "تعديل العنصر";
        document.getElementById("submit-item-btn").textContent = "حفظ التعديل";
        document.getElementById("cancel-edit-btn").style.display = "inline-block";
        return;
      }

      const delBtn = e.target.closest("[data-del]");
      if (delBtn && IS_ADMIN) {
        const [section, id] = delBtn.dataset.del.split("|");
        try {
          state = await apiJson(\`/api/items/\${encodeURIComponent(id)}?section=\${encodeURIComponent(section)}\`, { method: "DELETE" });
          render();
          setMsg("تم الحذف.");
        } catch (err) {
          setMsg(err.message, true);
        }
        return;
      }

      const delAdminBtn = e.target.closest("[data-del-admin]");
      if (delAdminBtn && IS_ADMIN) {
        const email = delAdminBtn.dataset.delAdmin;
        try {
          state = await apiJson(\`/api/admins?email=\${encodeURIComponent(email)}\`, { method: "DELETE" });
          render();
          setMsg("تمت إزالة المشرف.");
        } catch (err) {
          setMsg(err.message, true);
        }
      }
    });

    document.getElementById("item-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = document.getElementById("edit-id").value.trim();
      const origSection = document.getElementById("edit-orig-section").value.trim();
      const section = document.getElementById("section-select").value;
      const league = document.getElementById("league-select").value;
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
            id,
            league,
            home,
            away: away || "منافس",
            time: section === "results" ? undefined : (extra || "19:00 UTC"),
            score: section === "results" ? (extra || "0 - 0") : undefined,
            status: status || (section === "results" ? "انتهت" : "مجدولة"),
            streamUrl,
            streamLabel: streamLabel || "بث مباشر"
          };

      try {
        state = await apiJson("/api/items", {
          method: editId ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ section, origSection: origSection || section, item })
        });
        resetForm();
        render();
        setMsg(editId ? "تم حفظ التعديل." : "تم النشر بنجاح.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("standing-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        state = await apiJson("/api/standings", {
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
        e.target.reset();
        render();
        setMsg("تم تحديث الترتيب.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("admin-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("admin-email-input").value.trim();
      try {
        state = await apiJson("/api/admins", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email })
        });
        e.target.reset();
        render();
        setMsg("تمت إضافة المشرف.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("sync-btn")?.addEventListener("click", async () => {
      try {
        state = await apiJson("/api/sync", { method: "POST" });
        render();
        setMsg("تمت المزامنة.");
      } catch (err) {
        setMsg(err.message, true);
      }
    });

    document.getElementById("reset-btn")?.addEventListener("click", async () => {
      try {
        state = await apiJson("/api/reset", { method: "POST" });
        resetForm();
        render();
        setMsg("تمت إعادة الضبط.");
      } catch (err) {
        setMsg(err.message, true);
      }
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

    if (path === "/admin/login" && request.method === "POST") {
      const form = await request.formData().catch(() => null);
      const key = String(form?.get("key") || "").trim();
      const expected = String(env?.ADMIN_KEY || "").trim();

      if (!expected) {
        return new Response(renderAdminLoginHtml("ADMIN_KEY غير مضبوط في إعدادات الـ Worker", true), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" }
        });
      }

      if (!timingSafeEqual(key, expected)) {
        return new Response(renderAdminLoginHtml("الرمز غير صحيح", false), {
          status: 401,
          headers: { "content-type": "text/html; charset=utf-8" }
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
        headers: {
          Location: "/",
          "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly${secureFlag}; SameSite=Lax; Max-Age=0`
        }
      });
    }

    if (path === "/admin") {
      if (!isAdmin) {
        return new Response(renderAdminLoginHtml("", !auth.adminKeyConfigured), {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" }
        });
      }
      const data = await getSiteData(env);
      return new Response(renderSiteHtml(data, auth), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (path === "/api/me") {
      return jsonResponse(auth);
    }

    const data = await getSiteData(env);

    if (path === "/api/state") {
      return jsonResponse({
        ...data,
        admins: isAdmin ? data.admins : []
      });
    }

    if (["POST", "PUT", "DELETE"].includes(request.method) && !isAdmin) {
      return jsonResponse({ error: "غير مصرح" }, 403);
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
        streamUrl: normalizeUrl(item.streamUrl),
        manual: true
      };

      if (request.method === "PUT") {
        if (["today", "tomorrow", "results", "news"].includes(origSection)) {
          data[origSection] = (data[origSection] || []).filter((x) => x.id !== item.id);
        }
        data[section] = [normalizedItem, ...(data[section] || []).filter((x) => x.id !== item.id)];
      } else {
        data[section] = [normalizedItem, ...(data[section] || [])];
      }

      return jsonResponse(await saveSiteData(env, data, "محدث يدوياً"));
    }

    if (path.startsWith("/api/items/") && request.method === "DELETE") {
      const id = decodeURIComponent(path.replace("/api/items/", ""));
      const section = url.searchParams.get("section");
      if (!["today", "tomorrow", "results", "news"].includes(section)) {
        return jsonResponse({ error: "قسم غير صالح" }, 400);
      }
      data[section] = (data[section] || []).filter((x) => x.id !== id);
      return jsonResponse(await saveSiteData(env, data, "محدث يدوياً"));
    }

    if (path === "/api/standings" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const { league, row } = body;
      if (!LEAGUES_5.includes(league) || !row?.team) {
        return jsonResponse({ error: "بيانات غير صالحة" }, 400);
      }
      const list = (data.standings[league] || []).filter((r) => r.team !== row.team);
      list.push({
        pos: Number(row.pos) || 1,
        team: String(row.team).trim(),
        played: Number(row.played) || 0,
        pts: Number(row.pts) || 0
      });
      list.sort((a, b) => a.pos - b.pos);
      data.standings[league] = list;
      return jsonResponse(await saveSiteData(env, data, "تحديث الترتيب"));
    }

    if (path === "/api/admins" && request.method === "GET") {
      return jsonResponse({ admins: data.admins || [] });
    }

    if (path === "/api/admins" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const email = String(body.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) {
        return jsonResponse({ error: "بريد غير صالح" }, 400);
      }
      const set = new Set(data.admins || []);
      set.add(email);
      data.admins = [...set];
      return jsonResponse(await saveSiteData(env, data, "تحديث المشرفين"));
    }

    if (path === "/api/admins" && request.method === "DELETE") {
      const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
      data.admins = (data.admins || []).filter((x) => x !== email);
      return jsonResponse(await saveSiteData(env, data, "تحديث المشرفين"));
    }

    if (path === "/api/sync" && request.method === "POST") {
      const merged = mergePeriodicSync(data);
      return jsonResponse(await saveSiteData(env, merged, "مزامنة ناجحة"));
    }

    if (path === "/api/reset" && request.method === "POST") {
      const fresh = cloneSeed();
      fresh.admins = data.admins || [];
      return jsonResponse(await saveSiteData(env, fresh, "إعادة ضبط أولية"));
    }

    return new Response(renderSiteHtml(data, auth), {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
    });
  },

  async scheduled(_event, env) {
    const current = await getSiteData(env);
    const merged = mergePeriodicSync(current);
    await saveSiteData(env, merged, "مزامنة تلقائية");
  }
};
