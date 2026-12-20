const KV_KEY = "KORA_SITE_DATA_V3";

const SEED_DATA = {
  updatedAt: "2026-12-20T00:00:00.000Z",
  today: [
    {
      id: "t-epl-1",
      league: "الدوري الإنجليزي",
      home: "أرسنال",
      away: "ليفربول",
      time: "17:30 UTC",
      status: "مجدولة"
    },
    {
      id: "t-laliga-1",
      league: "الدوري الإسباني",
      home: "ريال مدريد",
      away: "برشلونة",
      time: "20:00 UTC",
      status: "مجدولة"
    }
  ],
  tomorrow: [
    {
      id: "tm-seriea-1",
      league: "الدوري الإيطالي",
      home: "إنتر ميلان",
      away: "ميلان",
      time: "19:45 UTC",
      status: "مجدولة"
    }
  ],
  results: [
    {
      id: "r-bundes-1",
      league: "الدوري الألماني",
      home: "بايرن ميونخ",
      away: "دورتموند",
      score: "3 - 1",
      status: "انتهت"
    }
  ],
  news: [
    {
      id: "n-1",
      title: "استعدادات مكثفة قبل قمة الجولة في الدوريات الأوروبية",
      source: "عالم الكرة",
      time: "اليوم"
    }
  ],
  standings: {
    "الدوري الإنجليزي": [
      { pos: 1, team: "أرسنال", played: 16, pts: 38 },
      { pos: 2, team: "ليفربول", played: 16, pts: 36 }
    ],
    "الدوري الإسباني": [
      { pos: 1, team: "ريال مدريد", played: 16, pts: 40 },
      { pos: 2, team: "برشلونة", played: 16, pts: 39 }
    ],
    "الدوري الإيطالي": [
      { pos: 1, team: "إنتر ميلان", played: 15, pts: 35 }
    ],
    "الدوري الألماني": [
      { pos: 1, team: "بايرن ميونخ", played: 15, pts: 37 }
    ],
    "الدوري الفرنسي": [
      { pos: 1, team: "باريس سان جيرمان", played: 16, pts: 41 }
    ]
  }
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "no-store"
    }
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cloneSeed() {
  return JSON.parse(JSON.stringify(SEED_DATA));
}

async function getSiteData(env) {
  const fallback = cloneSeed();
  if (!env || !env.KORA_KV) return fallback;

  try {
    const raw = await env.KORA_KV.get(KV_KEY, { type: "json" });
    if (!raw || typeof raw !== "object") return fallback;
    return {
      ...fallback,
      ...raw,
      standings: {
        ...fallback.standings,
        ...(raw.standings && typeof raw.standings === "object" ? raw.standings : {})
      }
    };
  } catch {
    return fallback;
  }
}

async function saveSiteData(env, data) {
  const payload = {
    ...data,
    updatedAt: new Date().toISOString()
  };
  if (env && env.KORA_KV) {
    await env.KORA_KV.put(KV_KEY, JSON.stringify(payload));
  }
  return payload;
}

function renderHtml(initialData, isAdmin = false) {
  const safeJson = JSON.stringify(initialData).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>عالم الكرة</title>
  <style>
    :root {
      --bg: #0f172a;
      --card: #1e293b;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #22c55e;
      --border: #334155;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    header {
      background: #020617;
      border-bottom: 1px solid var(--border);
      padding: 16px;
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .wrap { max-width: 960px; margin: 0 auto; padding: 16px; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    h1 { margin: 0; font-size: 1.25rem; }
    .nav-links a {
      color: var(--text);
      text-decoration: none;
      border: 1px solid var(--border);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 0.9rem;
    }
    .tabs {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding: 12px 0 4px;
    }
    .tab-btn {
      background: var(--card);
      color: var(--text);
      border: 1px solid var(--border);
      padding: 8px 14px;
      border-radius: 10px;
      cursor: pointer;
      white-space: nowrap;
      font-size: 0.95rem;
    }
    .tab-btn.active {
      background: var(--accent);
      color: #052e16;
      border-color: var(--accent);
      font-weight: 700;
    }
    .panel { display: none; }
    .panel.active { display: block; }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
      margin-bottom: 12px;
    }
    .meta { color: var(--muted); font-size: 0.85rem; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border-bottom: 1px solid var(--border); padding: 8px; text-align: right; }
    form.admin-form { display: grid; gap: 10px; }
    input, select, button.action {
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: #0f172a;
      color: var(--text);
      font-size: 0.95rem;
    }
    button.action {
      background: var(--accent);
      color: #052e16;
      font-weight: 700;
      cursor: pointer;
    }
    button.secondary {
      background: #334155;
      color: var(--text);
    }
    #status-msg { margin-top: 10px; color: #86efac; min-height: 24px; }
  </style>
</head>
<body>
  <header>
    <div class="wrap" style="padding:0;">
      <div class="top-bar">
        <h1>عالم الكرة</h1>
        <div class="nav-links">
          <a href="/">الرئيسية</a>
          <a href="/admin">الإدارة</a>
        </div>
      </div>
      <nav class="tabs" role="tablist" aria-label="أقسام الموقع">
        <button class="tab-btn active" data-tab="today" type="button">مباريات اليوم (UTC)</button>
        <button class="tab-btn" data-tab="tomorrow" type="button">مباريات الغد</button>
        <button class="tab-btn" data-tab="results" type="button">النتائج</button>
        <button class="tab-btn" data-tab="news" type="button">الأخبار</button>
        <button class="tab-btn" data-tab="standings" type="button">الدوريات الخمس</button>
        <button class="tab-btn" data-tab="admin" type="button">لوحة الإدارة</button>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <section id="panel-today" class="panel active"></section>
    <section id="panel-tomorrow" class="panel"></section>
    <section id="panel-results" class="panel"></section>
    <section id="panel-news" class="panel"></section>
    <section id="panel-standings" class="panel"></section>
    <section id="panel-admin" class="panel">
      <div class="card">
        <h2>إضافة مباراة أو خبر</h2>
        <form id="add-form" class="admin-form">
          <select id="section-select">
            <option value="today">مباريات اليوم</option>
            <option value="tomorrow">مباريات الغد</option>
            <option value="results">النتائج</option>
            <option value="news">الأخبار</option>
          </select>
          <input id="league-input" placeholder="البطولة / المصدر (مثال: الدوري الإنجليزي)" required />
          <input id="home-input" placeholder="الفريق الأول أو عنوان الخبر" required />
          <input id="away-input" placeholder="الفريق الثاني (اتركه فارغاً للأخبار)" />
          <input id="extra-input" placeholder="التوقيت أو النتيجة (مثال: 20:00 UTC أو 2-1)" />
          <button class="action" type="submit">حفظ العنصر</button>
        </form>
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
          <button id="reset-btn" class="action secondary" type="button">استعادة الافتراضي</button>
          <button id="sync-btn" class="action secondary" type="button">مزامنة الآن</button>
        </div>
        <div id="status-msg"></div>
      </div>
    </section>
  </main>

  <script>
    const INITIAL_DATA = ${safeJson};
    const START_ON_ADMIN = ${isAdmin ? "true" : "false"};
    let state = INITIAL_DATA;

    function esc(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function renderMatches(list, emptyText) {
      if (!Array.isArray(list) || !list.length) {
        return '<div class="card meta">' + esc(emptyText) + '</div>';
      }
      return list.map(function (m) {
        const right = m.score ? esc(m.score) : esc(m.time || "");
        return '<div class="card">' +
          '<div class="meta">' + esc(m.league || "") + ' · ' + esc(m.status || "") + '</div>' +
          '<div><strong>' + esc(m.home || "") + '</strong> vs <strong>' + esc(m.away || "") + '</strong></div>' +
          '<div class="meta">' + right + '</div>' +
          '</div>';
      }).join("");
    }

    function renderNews(list) {
      if (!Array.isArray(list) || !list.length) {
        return '<div class="card meta">لا توجد أخبار حالياً.</div>';
      }
      return list.map(function (n) {
        return '<div class="card">' +
          '<div><strong>' + esc(n.title || "") + '</strong></div>' +
          '<div class="meta">' + esc(n.source || "") + ' · ' + esc(n.time || "") + '</div>' +
          '</div>';
      }).join("");
    }

    function renderStandings(standings) {
      const leagues = Object.keys(standings || {});
      if (!leagues.length) return '<div class="card meta">لا يوجد ترتيب متاح.</div>';
      return leagues.map(function (league) {
        const rows = Array.isArray(standings[league]) ? standings[league] : [];
        const body = rows.map(function (r) {
          return '<tr><td>' + esc(r.pos) + '</td><td>' + esc(r.team) + '</td><td>' + esc(r.played) + '</td><td>' + esc(r.pts) + '</td></tr>';
        }).join("");
        return '<div class="card"><h3>' + esc(league) + '</h3>' +
          '<table><thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>نقاط</th></tr></thead><tbody>' + body + '</tbody></table></div>';
      }).join("");
    }

    function renderAll() {
      document.getElementById("panel-today").innerHTML = renderMatches(state.today, "لا توجد مباريات اليوم.");
      document.getElementById("panel-tomorrow").innerHTML = renderMatches(state.tomorrow, "لا توجد مباريات الغد.");
      document.getElementById("panel-results").innerHTML = renderMatches(state.results, "لا توجد نتائج بعد.");
      document.getElementById("panel-news").innerHTML = renderNews(state.news);
      document.getElementById("panel-standings").innerHTML = renderStandings(state.standings);
    }

    function switchTab(tabName) {
      const buttons = document.querySelectorAll(".tab-btn");
      const panels = document.querySelectorAll(".panel");
      buttons.forEach(function (btn) {
        btn.classList.toggle("active", btn.getAttribute("data-tab") === tabName);
      });
      panels.forEach(function (panel) {
        panel.classList.toggle("active", panel.id === "panel-" + tabName);
      });
    }

    async function refreshFromApi() {
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        if (res.ok) {
          state = await res.json();
          renderAll();
        }
      } catch {
        // نبقي على البيانات الأولية المضمّنة
      }
    }

    document.addEventListener("DOMContentLoaded", function () {
      renderAll();
      switchTab(START_ON_ADMIN ? "admin" : "today");

      document.querySelectorAll(".tab-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const target = btn.getAttribute("data-tab");
          if (target) switchTab(target);
        });
      });

      const addForm = document.getElementById("add-form");
      const statusMsg = document.getElementById("status-msg");

      addForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const section = document.getElementById("section-select").value;
        const league = document.getElementById("league-input").value.trim();
        const home = document.getElementById("home-input").value.trim();
        const away = document.getElementById("away-input").value.trim();
        const extra = document.getElementById("extra-input").value.trim();

        const item = section === "news"
          ? { id: "n-" + Date.now(), title: home, source: league || "عالم الكرة", time: extra || "الآن" }
          : {
              id: section + "-" + Date.now(),
              league: league || "بطولة",
              home: home,
              away: away || "منافس",
              time: section === "results" ? undefined : (extra || "19:00 UTC"),
              score: section === "results" ? (extra || "0 - 0") : undefined,
              status: section === "results" ? "انتهت" : "مجدولة"
            };

        const res = await fetch("/api/items", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ section: section, item: item })
        });
        if (res.ok) {
          state = await res.json();
          renderAll();
          addForm.reset();
          statusMsg.textContent = "تم الحفظ بنجاح.";
        } else {
          statusMsg.textContent = "تعذر الحفظ.";
        }
      });

      document.getElementById("reset-btn").addEventListener("click", async function () {
        const res = await fetch("/api/reset", { method: "POST" });
        if (res.ok) {
          state = await res.json();
          renderAll();
          statusMsg.textContent = "تمت استعادة البيانات الافتراضية.";
        }
      });

      document.getElementById("sync-btn").addEventListener("click", async function () {
        const res = await fetch("/api/sync", { method: "POST" });
        if (res.ok) {
          state = await res.json();
          renderAll();
          statusMsg.textContent = "تمت المزامنة.";
        }
      });

      refreshFromApi();
    });
  </script>
</body>
</html>`;
}

async function runSync(env) {
  const current = await getSiteData(env);
  return saveSiteData(env, current);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
    }

    if (path === "/api/ping") {
      return jsonResponse({ ok: true, worker: "football-site", time: new Date().toISOString() });
    }

    if (path === "/api/state") {
      return jsonResponse(await getSiteData(env));
    }

    if (path === "/api/matches/today") {
      const data = await getSiteData(env);
      return jsonResponse(data.today || []);
    }

    if (path === "/api/matches/tomorrow") {
      const data = await getSiteData(env);
      return jsonResponse(data.tomorrow || []);
    }

    if (path === "/api/results") {
      const data = await getSiteData(env);
      return jsonResponse(data.results || []);
    }

    if (path === "/api/news") {
      const data = await getSiteData(env);
      return jsonResponse(data.news || []);
    }

    if (path === "/api/standings") {
      const data = await getSiteData(env);
      return jsonResponse(data.standings || {});
    }

    if (path === "/api/items" && request.method === "POST") {
      try {
        const body = await request.json();
        const section = body && body.section;
        const item = body && body.item;
        const allowed = ["today", "tomorrow", "results", "news"];
        if (!allowed.includes(section) || !item) {
          return jsonResponse({ error: "بيانات غير صالحة" }, 400);
        }
        const data = await getSiteData(env);
        data[section] = [item, ...(Array.isArray(data[section]) ? data[section] : [])];
        const saved = await saveSiteData(env, data);
        return jsonResponse(saved);
      } catch {
        return jsonResponse({ error: "JSON غير صالح" }, 400);
      }
    }

    if (path === "/api/reset" && request.method === "POST") {
      const saved = await saveSiteData(env, cloneSeed());
      return jsonResponse(saved);
    }

    if (path === "/api/sync" && request.method === "POST") {
      const saved = await runSync(env);
      return jsonResponse(saved);
    }

    const data = await getSiteData(env);
    const isAdmin = path === "/admin";

    return new Response(renderHtml(data, isAdmin), {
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
