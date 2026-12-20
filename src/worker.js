const SEED_DATA = {
  admins: ["koramoha89@gmail.com"],
  matches: [
    {
      id: "m-epl-1",
      league: "الدوري الإنجليزي الممتاز",
      home: "Arsenal",
      away: "Chelsea",
      time: "17:30 UTC",
      status: "FT",
      score: "2 - 1",
      streamUrl: ""
    },
    {
      id: "m-laliga-1",
      league: "الدوري الإسباني",
      home: "Real Madrid",
      away: "Sevilla",
      time: "20:00 UTC",
      status: "LIVE",
      score: "1 - 0",
      streamUrl: ""
    },
    {
      id: "m-seriea-1",
      league: "الدوري الإيطالي",
      home: "Inter Milan",
      away: "AC Milan",
      time: "19:45 UTC",
      status: "UPCOMING",
      score: "vs",
      streamUrl: ""
    },
    {
      id: "m-bundesliga-1",
      league: "الدوري الألماني",
      home: "Bayern Munich",
      away: "Borussia Dortmund",
      time: "17:30 UTC",
      status: "UPCOMING",
      score: "vs",
      streamUrl: ""
    },
    {
      id: "m-ligue1-1",
      league: "الدوري الفرنسي",
      home: "PSG",
      away: "Marseille",
      time: "20:00 UTC",
      status: "UPCOMING",
      score: "vs",
      streamUrl: ""
    }
  ],
  news: [
    {
      id: "n-1",
      title: "انطلاق جولة حاسمة في الدوريات الأوروبية الخمس الكبرى",
      tag: "أخبار",
      summary: "متابعة مباشرة للنتائج، روابط البث، وتحديثات الصدارة عبر KORA_KV."
    },
    {
      id: "n-2",
      title: "تحديثات لوحة الإدارة عبر Cloudflare KV",
      tag: "منصة",
      summary: "إضافة المباريات والأخبار وجداول الترتيب وإدارة الأدمنز مباشرة من /admin."
    }
  ],
  standings: [
    {
      league: "الدوري الإنجليزي الممتاز",
      rows: [
        { pos: 1, team: "Arsenal", played: 17, pts: 39 },
        { pos: 2, team: "Liverpool", played: 17, pts: 38 },
        { pos: 3, team: "Chelsea", played: 17, pts: 34 },
        { pos: 4, team: "Manchester City", played: 17, pts: 33 }
      ]
    },
    {
      league: "الدوري الإسباني",
      rows: [
        { pos: 1, team: "Real Madrid", played: 18, pts: 43 },
        { pos: 2, team: "Barcelona", played: 18, pts: 41 },
        { pos: 3, team: "Atletico Madrid", played: 18, pts: 39 },
        { pos: 4, team: "Athletic Club", played: 18, pts: 35 }
      ]
    },
    {
      league: "الدوري الإيطالي",
      rows: [
        { pos: 1, team: "Atalanta", played: 17, pts: 40 },
        { pos: 2, team: "Napoli", played: 17, pts: 38 },
        { pos: 3, team: "Inter Milan", played: 16, pts: 37 },
        { pos: 4, team: "Lazio", played: 17, pts: 34 }
      ]
    },
    {
      league: "الدوري الألماني",
      rows: [
        { pos: 1, team: "Bayern Munich", played: 15, pts: 36 },
        { pos: 2, team: "Bayer Leverkusen", played: 15, pts: 32 },
        { pos: 3, team: "Eintracht Frankfurt", played: 15, pts: 27 },
        { pos: 4, team: "RB Leipzig", played: 15, pts: 27 }
      ]
    },
    {
      league: "الدوري الفرنسي",
      rows: [
        { pos: 1, team: "PSG", played: 16, pts: 40 },
        { pos: 2, team: "Monaco", played: 16, pts: 30 },
        { pos: 3, team: "Marseille", played: 16, pts: 30 },
        { pos: 4, team: "Lille", played: 16, pts: 28 }
      ]
    }
  ],
  updatedAt: null
};

const KV_KEY = "KORA_SITE_DATA_V2";
const LEGACY_KV_KEY = "KORA_SITE_DATA_V1";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function normalizeEmail(v) {
  return String(v || "").trim().toLowerCase();
}

function sanitizeUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function escapeHtmlStatic(s) {
  return String(s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function getCallerEmail(request, env) {
  const cfEmail = normalizeEmail(request.headers.get("Cf-Access-Authenticated-User-Email"));
  if (cfEmail) return cfEmail;
  const hasAccess = Boolean(env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD);
  if (!hasAccess && env.OWNER_EMAIL) return normalizeEmail(env.OWNER_EMAIL);
  return "";
}

function isOwner(email, env) {
  const owner = normalizeEmail(env.OWNER_EMAIL || SEED_DATA.admins[0]);
  return Boolean(email && owner && email === owner);
}

function isAdmin(request, env, data) {
  const hasAccess = Boolean(env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD);
  const jwt = request.headers.get("Cf-Access-Jwt-Assertion");
  if (hasAccess && !jwt) return false;

  const email = getCallerEmail(request, env);
  if (!hasAccess && !email) return true;
  if (isOwner(email, env)) return true;

  const admins = new Set((data.admins || []).map(normalizeEmail));
  return Boolean(email && admins.has(email));
}

async function loadData(env) {
  const owner = normalizeEmail(env.OWNER_EMAIL || SEED_DATA.admins[0]);

  if (!env.KORA_KV) {
    return {
      ...SEED_DATA,
      admins: owner ? [owner] : SEED_DATA.admins
    };
  }

  let raw = await env.KORA_KV.get(KV_KEY, "json");
  if (!raw) {
    const legacy = await env.KORA_KV.get(LEGACY_KV_KEY, "json");
    if (legacy && Array.isArray(legacy.matches)) {
      raw = {
        ...SEED_DATA,
        matches: legacy.matches.map(m => ({ ...m, streamUrl: m.streamUrl || "" })),
        news: Array.isArray(legacy.news) ? legacy.news : SEED_DATA.news,
        standings: Array.isArray(legacy.standings) ? legacy.standings : SEED_DATA.standings,
        updatedAt: new Date().toISOString()
      };
      await env.KORA_KV.put(KV_KEY, JSON.stringify(raw));
    }
  }

  const admins = Array.from(
    new Set([
      ...(owner ? [owner] : []),
      ...(Array.isArray(raw?.admins) ? raw.admins.map(normalizeEmail).filter(Boolean) : SEED_DATA.admins)
    ])
  );

  if (!raw || !Array.isArray(raw.matches)) {
    const initial = { ...SEED_DATA, admins, updatedAt: new Date().toISOString() };
    await env.KORA_KV.put(KV_KEY, JSON.stringify(initial));
    return initial;
  }

  return {
    admins,
    matches: raw.matches.map(m => ({ ...m, streamUrl: sanitizeUrl(m.streamUrl) })),
    news: Array.isArray(raw.news) ? raw.news : SEED_DATA.news,
    standings: Array.isArray(raw.standings) ? raw.standings : SEED_DATA.standings,
    updatedAt: raw.updatedAt || null
  };
}

async function saveData(env, data) {
  const next = { ...data, updatedAt: new Date().toISOString() };
  if (env.KORA_KV) await env.KORA_KV.put(KV_KEY, JSON.stringify(next));
  return next;
}

async function syncExternalFeed(env, current) {
  if (!env.SPORTS_FEED_URL) return current;
  const headers = { accept: "application/json" };
  if (env.SPORTS_FEED_TOKEN) headers.authorization = `Bearer ${env.SPORTS_FEED_TOKEN}`;
  const res = await fetch(env.SPORTS_FEED_URL, { headers });
  if (!res.ok) return current;
  const feed = await res.json();

  const existingStreams = new Map(
    (current.matches || []).map(m => [m.id, sanitizeUrl(m.streamUrl)])
  );

  const nextMatches = Array.isArray(feed.matches)
    ? feed.matches.map(m => ({
        ...m,
        streamUrl: sanitizeUrl(m.streamUrl) || existingStreams.get(m.id) || ""
      }))
    : current.matches;

  const next = {
    ...current,
    matches: nextMatches,
    news: Array.isArray(feed.news) ? feed.news : current.news,
    standings: Array.isArray(feed.standings) ? feed.standings : current.standings,
    updatedAt: new Date().toISOString()
  };
  if (env.KORA_KV) await env.KORA_KV.put(KV_KEY, JSON.stringify(next));
  return next;
}

function renderHtml(isAdminView, callerEmail, ownerEmail) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${isAdminView ? "لوحة الإدارة - عالم الكرة" : "عالم الكرة"}</title>
  <style>
    :root { --bg:#0b1020; --card:#131b31; --text:#f3f6fc; --muted:#9fb0d0; --accent:#16a34a; --border:#243154; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); }
    header { display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; padding:14px 16px; border-bottom:1px solid var(--border); background:#0f1629; }
    .brand { font-weight:800; font-size:18px; }
    nav { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    button, select, input, textarea { background:var(--card); color:var(--text); border:1px solid var(--border); border-radius:10px; padding:9px 12px; font-size:14px; }
    button { cursor:pointer; }
    button.active, button.primary { background:var(--accent); border-color:var(--accent); color:#fff; font-weight:700; }
    a.btn { display:inline-block; padding:9px 12px; border-radius:10px; background:#1c2947; color:#fff; text-decoration:none; border:1px solid var(--border); font-size:14px; }
    main { max-width:980px; margin:18px auto; padding:0 14px 48px; display:grid; gap:14px; }
    .box { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:14px; }
    .toolbar, .grid2 { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    .grid2 > * { flex:1 1 200px; }
    .item { padding:12px; border-radius:10px; background:#0d1426; border:1px solid var(--border); margin-top:10px; display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; align-items:center; }
    .meta { color:var(--muted); font-size:13px; margin-top:4px; }
    table { width:100%; border-collapse:collapse; margin-top:10px; }
    th, td { padding:8px; border-bottom:1px solid var(--border); text-align:right; }
    textarea { width:100%; min-height:220px; font-family:ui-monospace,monospace; direction:ltr; text-align:left; }
    .msg { font-size:13px; color:#86efac; margin-top:8px; }
  </style>
</head>
<body>
  <header>
    <div class="brand">عالم الكرة</div>
    <nav>
      <button id="tab-matches" class="active" onclick="switchTab('matches')">المباريات</button>
      <button id="tab-news" onclick="switchTab('news')">الأخبار</button>
      <button id="tab-standings" onclick="switchTab('standings')">الدوريات الخمس</button>
      <a class="btn" href="${isAdminView ? "/" : "/admin"}">${isAdminView ? "الرئيسية" : "لوحة الإدارة"}</a>
    </nav>
  </header>

  <main>
    <div class="box toolbar">
      <button class="primary" onclick="loadAll(true)">تحديث البيانات</button>
      <select id="league-filter" onchange="render()">
        <option value="ALL">كل الدوريات</option>
      </select>
      <input id="search-input" placeholder="ابحث عن فريق أو بطولة أو خبر..." oninput="render()" />
      <span id="sync-status" class="meta">تحديث تلقائي كل 60 ثانية</span>
    </div>

    <section id="view-matches" class="box">
      <h3>مباريات اليوم (UTC) والنتائج</h3>
      <div id="matches-list"></div>
    </section>

    <section id="view-news" class="box" style="display:none">
      <h3>آخر الأخبار</h3>
      <div id="news-list"></div>
    </section>

    <section id="view-standings" class="box" style="display:none">
      <h3>ترتيب ونقاط الدوريات الخمس الكبرى</h3>
      <div id="standings-list"></div>
    </section>

    ${isAdminView ? `
    <section class="box">
      <h3>إضافة / تحديث مباراة ورابط البث</h3>
      <div class="grid2">
        <input id="m-id" placeholder="المعرّف (اختياري مثل m-10)" />
        <input id="m-league" placeholder="الدوري (مثال: الدوري الإنجليزي الممتاز)" />
        <input id="m-home" placeholder="الفريق المضيف" />
        <input id="m-away" placeholder="الفريق الضيف" />
        <input id="m-time" placeholder="الوقت (مثال: 20:00 UTC)" />
        <select id="m-status">
          <option value="UPCOMING">UPCOMING</option>
          <option value="LIVE">LIVE</option>
          <option value="FT">FT</option>
        </select>
        <input id="m-score" placeholder="النتيجة (مثال: 2 - 1 أو vs)" />
        <input id="m-stream" placeholder="رابط المباراة (https://...)" />
      </div>
      <div class="toolbar" style="margin-top:10px">
        <button class="primary" onclick="upsertMatch()">حفظ المباراة</button>
      </div>

      <h3 style="margin-top:18px">إضافة خبر</h3>
      <div class="grid2">
        <input id="n-title" placeholder="عنوان الخبر" />
        <input id="n-tag" placeholder="التصنيف (أخبار / انتقالات)" />
      </div>
      <div style="margin-top:8px">
        <input id="n-summary" style="width:100%" placeholder="ملخص الخبر" />
      </div>
      <div class="toolbar" style="margin-top:10px">
        <button class="primary" onclick="addNews()">نشر الخبر</button>
      </div>

      <h3 style="margin-top:18px">تحديث ترتيب ونقاط دوري</h3>
      <div class="grid2">
        <input id="s-league" placeholder="اسم الدوري" />
        <input id="s-pos" type="number" placeholder="المركز" />
        <input id="s-team" placeholder="اسم الفريق" />
        <input id="s-played" type="number" placeholder="لعب" />
        <input id="s-pts" type="number" placeholder="النقاط" />
      </div>
      <div class="toolbar" style="margin-top:10px">
        <button class="primary" onclick="upsertStandingRow()">حفظ صف الترتيب</button>
      </div>

      <h3 style="margin-top:18px">إدارة الأدمنز (المالك: ${escapeHtmlStatic(ownerEmail)})</h3>
      <div class="meta">الحساب الحالي: ${escapeHtmlStatic(callerEmail || "غير محدد")}</div>
      <div class="toolbar" style="margin-top:8px">
        <input id="admin-email" placeholder="بريد إلكتروني لأدمن جديد" />
        <button class="primary" onclick="addAdmin()">إضافة أدمن</button>
        <button onclick="resetSeed()">استعادة البيانات الافتراضية</button>
      </div>
      <div id="admins-list" class="meta" style="margin-top:8px"></div>

      <h3 style="margin-top:18px">تحرير JSON المباشر (KORA_KV)</h3>
      <textarea id="admin-json"></textarea>
      <div class="toolbar" style="margin-top:10px">
        <button class="primary" onclick="saveRawJson()">حفظ JSON في KORA_KV</button>
      </div>
      <div id="admin-msg" class="msg"></div>
    </section>` : ""}
  </main>

  <script>
    const IS_ADMIN = ${isAdminView ? "true" : "false"};
    let state = { admins: [], matches: [], news: [], standings: [], updatedAt: null };

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, c => ({
        "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
      }[c]));
    }

    function switchTab(tab) {
      for (const t of ["matches", "news", "standings"]) {
        document.getElementById("view-" + t).style.display = t === tab ? "block" : "none";
        document.getElementById("tab-" + t).classList.toggle("active", t === tab);
      }
      render();
    }

    async function loadAll(sync = false) {
      const q = sync ? "?refresh=1&sync=1" : "";
      const [mRes, nRes, sRes, aRes] = await Promise.all([
        fetch("/api/matches" + q),
        fetch("/api/news" + q),
        fetch("/api/standings" + q),
        IS_ADMIN ? fetch("/api/admin/state") : Promise.resolve(null)
      ]);
      state.matches = await mRes.json();
      state.news = await nRes.json();
      state.standings = await sRes.json();
      if (aRes && aRes.ok) {
        const meta = await aRes.json();
        state.admins = meta.admins || [];
        state.updatedAt = meta.updatedAt || null;
        const ta = document.getElementById("admin-json");
        if (ta) {
          ta.value = JSON.stringify({
            matches: state.matches,
            news: state.news,
            standings: state.standings
          }, null, 2);
        }
      }

      const leagues = new Set([
        ...state.matches.map(m => m.league),
        ...state.standings.map(s => s.league)
      ]);
      const sel = document.getElementById("league-filter");
      const prev = sel.value;
      sel.innerHTML = '<option value="ALL">كل الدوريات</option>' +
        [...leagues].map(l => '<option value="' + esc(l) + '">' + esc(l) + '</option>').join("");
      if ([...leagues].includes(prev)) sel.value = prev;

      document.getElementById("sync-status").textContent =
        "تحديث تلقائي كل 60 ثانية" + (state.updatedAt ? " • آخر حفظ: " + state.updatedAt : "");
      render();
    }

    function render() {
      const league = document.getElementById("league-filter").value;
      const term = document.getElementById("search-input").value.trim().toLowerCase();

      const matches = state.matches.filter(m =>
        (league === "ALL" || m.league === league) &&
        (!term || JSON.stringify(m).toLowerCase().includes(term))
      );
      document.getElementById("matches-list").innerHTML = matches.length
        ? matches.map(m => {
            const watch = m.streamUrl
              ? '<a class="btn" target="_blank" rel="noopener noreferrer" href="' + esc(m.streamUrl) + '">مشاهدة المباراة</a>'
              : '<span class="meta">لا يوجد رابط بث</span>';
            const del = IS_ADMIN ? '<button onclick="deleteMatch(\'' + esc(m.id) + '\')">حذف</button>' : '';
            return '<div class="item"><div><strong>' + esc(m.home) + ' ' + esc(m.score) + ' ' + esc(m.away) + '</strong><div class="meta">' + esc(m.league) + ' • ' + esc(m.time) + ' • ' + esc(m.status) + '</div></div><div class="toolbar">' + watch + del + '</div></div>';
          }).join("")
        : '<div class="meta">لا توجد مباريات مطابقة.</div>';

      const news = state.news.filter(n => !term || JSON.stringify(n).toLowerCase().includes(term));
      document.getElementById("news-list").innerHTML = news.length
        ? news.map(n => '<div class="item"><div><strong>' + esc(n.title) + '</strong><div class="meta">' + esc(n.tag || "أخبار") + '</div><p style="margin:6px 0 0">' + esc(n.summary) + '</p></div></div>').join("")
        : '<div class="meta">لا توجد أخبار مطابقة.</div>';

      const standings = state.standings.filter(s => league === "ALL" || s.league === league);
      document.getElementById("standings-list").innerHTML = standings.length
        ? standings.map(s => '<div class="box" style="margin-top:10px"><strong>' + esc(s.league) + '</strong><table><thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>النقاط</th></tr></thead><tbody>' +
            s.rows.map(r => '<tr><td>' + esc(r.pos) + '</td><td>' + esc(r.team) + '</td><td>' + esc(r.played) + '</td><td>' + esc(r.pts) + '</td></tr>').join("") +
            '</tbody></table></div>').join("")
        : '<div class="meta">لا يوجد ترتيب متاح.</div>';

      if (IS_ADMIN) {
        document.getElementById("admins-list").innerHTML = (state.admins || []).map(a =>
          '<span style="margin-left:10px">' + esc(a) + ' <button onclick="removeAdmin(\'' + esc(a) + '\')">إزالة</button></span>'
        ).join("");
      }
    }

    async function setMsg(t) {
      const el = document.getElementById("admin-msg");
      if (el) el.textContent = t;
    }

    async function upsertMatch() {
      const payload = {
        id: document.getElementById("m-id").value.trim() || ("m-" + Date.now()),
        league: document.getElementById("m-league").value.trim() || "الدوري الإنجليزي الممتاز",
        home: document.getElementById("m-home").value.trim(),
        away: document.getElementById("m-away").value.trim(),
        time: document.getElementById("m-time").value.trim() || "20:00 UTC",
        status: document.getElementById("m-status").value,
        score: document.getElementById("m-score").value.trim() || "vs",
        streamUrl: document.getElementById("m-stream").value.trim()
      };
      const res = await fetch("/api/admin/matches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      setMsg(res.ok ? "تم حفظ المباراة." : "فشل حفظ المباراة.");
      if (res.ok) await loadAll(false);
    }

    async function deleteMatch(id) {
      const res = await fetch("/api/admin/matches/" + encodeURIComponent(id), { method: "DELETE" });
      setMsg(res.ok ? "تم حذف المباراة." : "فشل الحذف.");
      if (res.ok) await loadAll(false);
    }

    async function addNews() {
      const payload = {
        id: "n-" + Date.now(),
        title: document.getElementById("n-title").value.trim(),
        tag: document.getElementById("n-tag").value.trim() || "أخبار",
        summary: document.getElementById("n-summary").value.trim()
      };
      const res = await fetch("/api/admin/news", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      setMsg(res.ok ? "تم نشر الخبر." : "فشل النشر.");
      if (res.ok) await loadAll(false);
    }

    async function upsertStandingRow() {
      const payload = {
        league: document.getElementById("s-league").value.trim() || "الدوري الإنجليزي الممتاز",
        pos: Number(document.getElementById("s-pos").value || 1),
        team: document.getElementById("s-team").value.trim(),
        played: Number(document.getElementById("s-played").value || 0),
        pts: Number(document.getElementById("s-pts").value || 0)
      };
      const res = await fetch("/api/admin/standings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      setMsg(res.ok ? "تم تحديث الترتيب." : "فشل تحديث الترتيب.");
      if (res.ok) await loadAll(false);
    }

    async function addAdmin() {
      const email = document.getElementById("admin-email").value.trim().toLowerCase();
      const res = await fetch("/api/admin/admins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
      const out = await res.json().catch(() => ({}));
      setMsg(res.ok ? "تمت إضافة الأدمن." : (out.error || "الصلاحية للمالك فقط."));
      if (res.ok) await loadAll(false);
    }

    async function removeAdmin(email) {
      const res = await fetch("/api/admin/admins?email=" + encodeURIComponent(email), { method: "DELETE" });
      const out = await res.json().catch(() => ({}));
      setMsg(res.ok ? "تمت إزالة الأدمن." : (out.error || "الصلاحية للمالك فقط."));
      if (res.ok) await loadAll(false);
    }

    async function saveRawJson() {
      try {
        const parsed = JSON.parse(document.getElementById("admin-json").value);
        const res = await fetch("/api/admin/data", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(parsed)
        });
        const out = await res.json().catch(() => ({}));
        setMsg(res.ok ? "تم حفظ JSON في KORA_KV." : (out.error || "فشل الحفظ."));
        if (res.ok) await loadAll(false);
      } catch {
        setMsg("صيغة JSON غير صحيحة.");
      }
    }

    async function resetSeed() {
      const res = await fetch("/api/admin/reset", { method: "POST" });
      setMsg(res.ok ? "تمت الاستعادة." : "فشل.");
      if (res.ok) await loadAll(false);
    }

    loadAll(false);
    setInterval(() => loadAll(false), 60000);
  </script>
</body>
</html>`;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      const current = await loadData(env);
      await syncExternalFeed(env, current);
    })());
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    let data = await loadData(env);
    if (url.searchParams.get("sync") === "1") {
      data = await syncExternalFeed(env, data);
    }

    if (url.pathname === "/api/matches") return json(data.matches);
    if (url.pathname === "/api/news") return json(data.news);
    if (url.pathname === "/api/standings") return json(data.standings);

    if (url.pathname.startsWith("/api/admin/") || url.pathname === "/admin") {
      if (!isAdmin(request, env, data)) {
        return url.pathname === "/admin"
          ? new Response("Unauthorized", { status: 401 })
          : json({ error: "Unauthorized" }, 401);
      }
    }

    const callerEmail = getCallerEmail(request, env);
    const ownerEmail = normalizeEmail(env.OWNER_EMAIL || SEED_DATA.admins[0]);

    if (url.pathname === "/api/admin/state") {
      return json({ admins: data.admins, updatedAt: data.updatedAt, callerEmail, ownerEmail });
    }

    if (url.pathname === "/api/admin/data" && request.method === "PUT") {
      const body = await request.json();
      const next = {
        ...data,
        matches: Array.isArray(body.matches)
          ? body.matches.map(m => ({ ...m, streamUrl: sanitizeUrl(m.streamUrl) }))
          : data.matches,
        news: Array.isArray(body.news) ? body.news : data.news,
        standings: Array.isArray(body.standings) ? body.standings : data.standings
      };
      await saveData(env, next);
      return json({ ok: true });
    }

    if (url.pathname === "/api/admin/matches" && request.method === "POST") {
      const body = await request.json();
      const item = {
        id: String(body.id || `m-${Date.now()}`),
        league: String(body.league || "الدوري الإنجليزي الممتاز"),
        home: String(body.home || ""),
        away: String(body.away || ""),
        time: String(body.time || "20:00 UTC"),
        status: String(body.status || "UPCOMING"),
        score: String(body.score || "vs"),
        streamUrl: sanitizeUrl(body.streamUrl)
      };
      const idx = data.matches.findIndex(m => m.id === item.id);
      if (idx >= 0) data.matches[idx] = item; else data.matches.unshift(item);
      await saveData(env, data);
      return json({ ok: true });
    }

    if (url.pathname.startsWith("/api/admin/matches/") && request.method === "DELETE") {
      const id = decodeURIComponent(url.pathname.split("/").pop() || "");
      data.matches = data.matches.filter(m => m.id !== id);
      await saveData(env, data);
      return json({ ok: true });
    }

    if (url.pathname === "/api/admin/news" && request.method === "POST") {
      const body = await request.json();
      data.news.unshift({
        id: String(body.id || `n-${Date.now()}`),
        title: String(body.title || ""),
        tag: String(body.tag || "أخبار"),
        summary: String(body.summary || "")
      });
      await saveData(env, data);
      return json({ ok: true });
    }

    if (url.pathname === "/api/admin/standings" && request.method === "POST") {
      const body = await request.json();
      const league = String(body.league || "الدوري الإنجليزي الممتاز");
      let table = data.standings.find(s => s.league === league);
      if (!table) {
        table = { league, rows: [] };
        data.standings.push(table);
      }
      const row = {
        pos: Number(body.pos || 1),
        team: String(body.team || ""),
        played: Number(body.played || 0),
        pts: Number(body.pts || 0)
      };
      const idx = table.rows.findIndex(r => r.team === row.team);
      if (idx >= 0) table.rows[idx] = row; else table.rows.push(row);
      table.rows.sort((a, b) => a.pos - b.pos || b.pts - a.pts);
      await saveData(env, data);
      return json({ ok: true });
    }

    if (url.pathname === "/api/admin/admins" && (request.method === "POST" || request.method === "DELETE")) {
      if (!isOwner(callerEmail, env)) return json({ error: "Owner only" }, 403);
      const body = request.method === "POST" ? await request.json() : {};
      const target = normalizeEmail(body.email || url.searchParams.get("email"));
      if (!target) return json({ error: "Invalid email" }, 400);
      if (request.method === "POST") {
        data.admins = Array.from(new Set([...data.admins, target]));
      } else {
        if (target === ownerEmail) return json({ error: "Cannot remove owner" }, 400);
        data.admins = data.admins.filter(a => a !== target);
      }
      await saveData(env, data);
      return json({ ok: true, admins: data.admins });
    }

    if (url.pathname === "/api/admin/reset" && request.method === "POST") {
      const resetData = {
        ...SEED_DATA,
        admins: [ownerEmail].filter(Boolean),
        updatedAt: new Date().toISOString()
      };
      await saveData(env, resetData);
      return json({ ok: true });
    }

    if (url.pathname === "/admin") {
      return new Response(renderHtml(true, callerEmail, ownerEmail), {
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    }

    return new Response(renderHtml(false, callerEmail, ownerEmail), {
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }
};
