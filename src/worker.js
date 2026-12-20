const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store"
};

const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store"
};

let jwksCache = { keys: null, exp: 0 };

function b64UrlToBytes(str) {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=");
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJwtPart(part) {
  return JSON.parse(new TextDecoder().decode(b64UrlToBytes(part)));
}

async function getAccessKeys(teamDomain) {
  const now = Date.now();
  if (jwksCache.keys && now < jwksCache.exp) return jwksCache.keys;
  const res = await fetch(`https://${teamDomain}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("certs_error");
  const data = await res.json();
  jwksCache = { keys: data.keys || [], exp: now + 10 * 60 * 1000 };
  return jwksCache.keys;
}

async function verifyAccessJwt(jwt, env) {
  const parts = jwt.split(".");
  if (parts.length !== 3) return null;
  const header = decodeJwtPart(parts[0]);
  const payload = decodeJwtPart(parts[1]);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.email || (payload.exp && nowSec >= payload.exp)) return null;
  const teamDomain = String(env.CF_ACCESS_TEAM_DOMAIN || "").trim();
  if (!teamDomain) return null;
  if (payload.iss !== `https://${teamDomain}.cloudflareaccess.com`) return null;
  if (env.CF_ACCESS_AUD) {
    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(env.CF_ACCESS_AUD)) return null;
  }
  const keys = await getAccessKeys(teamDomain);
  const jwk = keys.find((k) => k.kid === header.kid) || keys[0];
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64UrlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  return ok ? payload : null;
}

function isSafeHttpsUrl(u) {
  try {
    return new URL(String(u || "").trim()).protocol === "https:";
  } catch {
    return false;
  }
}

async function getActor(request, env) {
  const jwt = request.headers.get("Cf-Access-Jwt-Assertion") || "";
  if (!jwt || !env.KORA_KV) return null;
  let payload = null;
  try {
    payload = await verifyAccessJwt(jwt, env);
  } catch {
    return null;
  }
  if (!payload) return null;
  const email = String(payload.email).toLowerCase().trim();
  const owner = String(env.OWNER_EMAIL || "").toLowerCase().trim();
  if (owner && email === owner) return { email, role: "owner" };
  const admins = JSON.parse((await env.KORA_KV.get("admins")) || "[]").map((e) =>
    String(e).toLowerCase().trim()
  );
  if (admins.includes(email)) return { email, role: "admin" };
  return null;
}

const PUBLIC_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>عالم الكرة</title>
  <style>
    :root{--bg:#0b1120;--card:#131c31;--line:#273553;--txt:#f8fafc;--muted:#94a3b8;--acc:#16a34a;--live:#ef4444}
    *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--txt)}
    header{position:sticky;top:0;z-index:10;background:#0f172a;border-bottom:1px solid var(--line);padding:12px 16px}
    .wrap{max-width:1080px;margin:0 auto} .nav,.row,.btns{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .nav{justify-content:space-between} button,input,select{font-family:inherit;border-radius:8px;border:1px solid var(--line);padding:9px 12px;color:var(--txt);background:var(--card)}
    button{cursor:pointer} button.active,button.primary{background:var(--acc);border-color:var(--acc);font-weight:700}
    .ad-box{margin:14px 0;padding:12px;border:1px dashed var(--line);border-radius:12px;background:rgba(19,28,49,.65);text-align:center;min-height:84px;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:.85rem}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;margin-top:12px}
    .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:8px}
    .muted{color:var(--muted);font-size:.9rem} .hidden{display:none}
    .pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.8rem;font-weight:700;background:#1e293b}
    .pill.live{background:rgba(239,68,68,.2);color:#fca5a5}
    .match-head{display:flex;justify-content:space-between;align-items:center;gap:8px}
    .score{font-weight:800;font-size:1.05rem;padding:3px 9px;border-radius:8px;background:#0b1120;border:1px solid var(--line)}
    .news-img{width:100%;height:160px;object-fit:cover;border-radius:8px;background:#0b1120}
    .player{width:100%;min-height:320px;border:1px solid var(--line);border-radius:12px;background:#000;margin-top:10px}
    table{width:100%;border-collapse:collapse;margin-top:12px;background:var(--card);border-radius:10px;overflow:hidden}
    th,td{padding:10px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
    .modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px;z-index:30}
    .modal-bg.hidden{display:none} .modal{max-width:660px;width:100%;max-height:86vh;overflow:auto;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px}
  </style>
</head>
<body>
  <header><div class="wrap nav"><strong>عالم الكرة</strong><div class="btns"><button type="button" class="active" data-tab="matches">المباريات</button><button type="button" data-tab="news">الأخبار</button><button type="button" data-tab="leagues">الدوريات الكبرى</button></div></div></header>
  <main class="wrap" style="padding:14px 16px 28px">
    <div class="ad-box">مساحة إعلانية علوية (Google AdSense)</div>
    <section id="tab-matches">
      <div class="row" style="justify-content:space-between;margin-bottom:8px"><span id="matchesMeta" class="muted">مباريات اليوم (UTC)</span><button type="button" id="syncMatchesNow">تحديث المباريات</button></div>
      <div class="row"><input id="searchMatch" placeholder="ابحث عن فريق أو بطولة..." style="flex:1;min-width:200px" /><select id="filterStatus"><option value="all">كل المباريات</option><option value="live">مباشر</option><option value="soon">لم تبدأ</option><option value="done">انتهت</option></select></div>
      <div id="matchesGrid" class="grid"></div>
      <div id="playerBox" class="hidden" style="margin-top:18px"><div class="row" style="justify-content:space-between"><strong id="playerTitle">متابعة المباراة</strong><button type="button" id="closePlayer">إغلاق</button></div><iframe id="playerFrame" class="player" allowfullscreen referrerpolicy="no-referrer"></iframe></div>
    </section>
    <section id="tab-news" class="hidden">
      <div class="row"><input id="searchNews" placeholder="ابحث في الأخبار..." style="flex:1;min-width:200px" /><select id="filterCat"><option value="all">كل الأقسام</option><option value="بطولات">بطولات</option><option value="انتقالات">انتقالات</option><option value="تقارير">تقارير</option></select></div>
      <div id="newsGrid" class="grid"></div>
    </section>
    <section id="tab-leagues" class="hidden">
      <div class="row" style="justify-content:space-between;margin-bottom:8px"><div id="leagueTabs" class="row"></div><span id="syncMeta" class="muted">آخر تحديث: محلي</span></div>
      <div style="overflow-x:auto"><table><thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>نقاط</th><th>له</th><th>عليه</th><th>الفارق</th></tr></thead><tbody id="leagueBody"></tbody></table></div>
      <div class="row" style="margin-top:12px"><button type="button" id="syncNow">مزامنة الآن</button></div>
    </section>
    <div class="ad-box">مساحة إعلانية وسطية (Google AdSense)</div>
  </main>
  <div id="newsModal" class="modal-bg hidden" onclick="if(event.target===this)closeNews()"><div class="modal"><div class="row" style="justify-content:space-between;margin-bottom:10px"><span id="modalCat" class="pill"></span><button type="button" onclick="closeNews()">إغلاق</button></div><h3 id="modalTitle" style="margin:0 0 8px"></h3><img id="modalImg" class="news-img hidden" alt="" style="height:220px;margin-bottom:10px" /><p id="modalBody" style="line-height:1.7;margin:0;white-space:pre-line"></p></div></div>
  <script>
    const safeUrl = (u) => /^https:\/\//i.test((u || "").trim()) ? u.trim() : "";
    const defaultMatches = [
      { id:101, home:"نادي سندرلاند", away:"كريستال بالاس", score:"1 - 2", time:"14:00 UTC", league:"الدوري الإنجليزي الممتاز", status:"live", embed:"" },
      { id:102, home:"برايتون", away:"إيبسويتش تاون", score:"2 - 0", time:"14:00 UTC", league:"الدوري الإنجليزي الممتاز", status:"live", embed:"" }
    ];
    const defaultNews = [
      { id:1, cat:"بطولات", title:"قمة أرسنال ومانشستر يونايتد", img:"", body:"تتجه الأنظار إلى الجولة القادمة في الدوري الإنجليزي الممتاز." }
    ];
    const defaultLeagues = {
      epl:{name:"الإنجليزي",teams:[{name:"نادي أرسنال",played:15,pts:34,gf:25,ga:12,gd:13},{name:"مانشستر سيتي",played:16,pts:31,gf:32,ga:21,gd:11}]},
      laliga:{name:"الإسباني",teams:[{name:"نادي برشلونة",played:18,pts:51,gf:71,ga:18,gd:53},{name:"ريال مدريد",played:17,pts:40,gf:44,ga:14,gd:30}]},
      seriea:{name:"الإيطالي",teams:[{name:"نادي لاتسيو",played:16,pts:42,gf:40,ga:15,gd:25},{name:"إنتر ميلان",played:16,pts:37,gf:48,ga:25,gd:23}]},
      bundesliga:{name:"الألماني",teams:[{name:"باير 04 ليفركوزن",played:14,pts:31,gf:36,ga:20,gd:16},{name:"نادي فرايبورغ",played:13,pts:27,gf:28,ga:14,gd:14}]},
      ligue1:{name:"الفرنسي",teams:[{name:"باريس سان جيرمان",played:14,pts:35,gf:31,ga:12,gd:19},{name:"أولمبيك مرسيليا",played:14,pts:26,gf:29,ga:18,gd:11}]}
    };
    let stateMatches = JSON.parse(JSON.stringify(defaultMatches));
    let stateNews = JSON.parse(JSON.stringify(defaultNews));
    let stateLeagues = JSON.parse(JSON.stringify(defaultLeagues));
    let activeLeague = "epl";
    document.querySelectorAll("[data-tab]").forEach((btn) => btn.addEventListener("click", () => {
      const t = btn.dataset.tab;
      document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      ["matches","news","leagues"].forEach((s) => document.getElementById("tab-"+s).classList.toggle("hidden", s !== t));
    }));
    function renderMatches(){
      const q = searchMatch.value.trim().toLowerCase(), st = filterStatus.value, label = {live:"مباشر",soon:"لم تبدأ",done:"انتهت"};
      const list = stateMatches.filter((m) => (st==="all"||m.status===st) && (!q||(m.home+" "+m.away+" "+m.league).toLowerCase().includes(q)));
      matchesGrid.innerHTML = list.map((m) => '<article class="card"><div class="match-head"><span class="muted">'+m.league+'</span><span class="pill '+(m.status==="live"?"live":"")+'">'+(label[m.status]||m.status)+'</span></div><div class="match-head"><strong>'+m.home+'</strong><span class="score">'+(m.score||"vs")+'</span><strong>'+m.away+'</strong></div><div class="muted">التوقيت: '+m.time+'</div><div class="row">'+(safeUrl(m.embed)?'<button type="button" class="primary" onclick="openMatch('+m.id+')">فتح المتابعة</button>':'<span class="muted">متابعة نصية</span>')+'</div></article>').join("") || '<p class="muted">لا توجد مباريات.</p>';
    }
    window.openMatch = (id) => { const m = stateMatches.find((x)=>x.id===id), u = safeUrl(m?.embed); if(!u)return; playerTitle.textContent=m.home+" x "+m.away; playerFrame.src=u; playerBox.classList.remove("hidden"); };
    closePlayer.onclick = () => { playerFrame.src=""; playerBox.classList.add("hidden"); };
    function renderNews(){
      const q = searchNews.value.trim().toLowerCase(), cat = filterCat.value;
      const list = stateNews.filter((n) => (cat==="all"||n.cat===cat) && (!q||(n.title+" "+n.body).toLowerCase().includes(q)));
      newsGrid.innerHTML = list.map((n) => '<article class="card">'+(safeUrl(n.img)?'<img class="news-img" src="'+safeUrl(n.img)+'" alt="" loading="lazy"/>':'')+'<span class="pill" style="width:fit-content">'+n.cat+'</span><strong>'+n.title+'</strong><p class="muted" style="margin:0">'+n.body.slice(0,110)+'</p><button type="button" class="primary" onclick="openNews('+n.id+')">قراءة الخبر</button></article>').join("") || '<p class="muted">لا توجد أخبار.</p>';
    }
    window.openNews = (id) => { const n = stateNews.find((x)=>x.id===id); if(!n)return; modalCat.textContent=n.cat; modalTitle.textContent=n.title; modalBody.textContent=n.body; const u=safeUrl(n.img); modalImg.src=u; modalImg.classList.toggle("hidden",!u); newsModal.classList.remove("hidden"); };
    window.closeNews = () => { newsModal.classList.add("hidden"); modalImg.src=""; };
    function renderLeagues(){
      leagueTabs.innerHTML = Object.keys(defaultLeagues).map((k)=>'<button type="button" class="'+(k===activeLeague?"active":"")+'" onclick="pickLeague(\''+k+'\')">'+(stateLeagues[k]?.name||defaultLeagues[k].name)+'</button>').join("");
      const teams = [...(stateLeagues[activeLeague]?.teams||[])].sort((a,b)=>((b.pts||0)-(a.pts||0))||(((b.gd??((b.gf||0)-(b.ga||0)))-(a.gd??((a.gf||0)-(a.ga||0)))))||((b.gf||0)-(a.gf||0)));
      leagueBody.innerHTML = teams.map((t,i)=>{ const gf=t.gf??0,ga=t.ga??0,gd=t.gd??(gf-ga); return '<tr><td>'+(i+1)+'</td><td>'+t.name+'</td><td>'+(t.played??0)+'</td><td><strong>'+(t.pts??0)+'</strong></td><td>'+gf+'</td><td>'+ga+'</td><td>'+(gd>0?"+"+gd:gd)+'</td></tr>'; }).join("");
    }
    window.pickLeague = (k) => { activeLeague=k; renderLeagues(); };
    async function syncAll(){
      try{const r=await fetch("/api/matches?t="+Date.now(),{cache:"no-store"}); if(r.ok){const d=await r.json(); if(Array.isArray(d)&&d.length){stateMatches=d; matchesMeta.textContent="آخر تحديث: "+new Date().toLocaleTimeString("ar"); renderMatches();}}}catch{}
      try{const r=await fetch("/api/news?t="+Date.now(),{cache:"no-store"}); if(r.ok){const d=await r.json(); if(Array.isArray(d)&&d.length){stateNews=d; renderNews();}}}catch{}
      try{const r=await fetch("/api/standings?t="+Date.now(),{cache:"no-store"}); if(r.ok){const d=await r.json(); if(d&&Object.keys(defaultLeagues).some((k)=>Array.isArray(d[k]?.teams)&&d[k].teams.length)){stateLeagues={...defaultLeagues,...d}; if(d.updatedAt)syncMeta.textContent="آخر تحديث: "+new Date(d.updatedAt).toLocaleString("ar"); renderLeagues();}}}catch{}
    }
    syncMatchesNow.onclick=syncAll; syncNow.onclick=syncAll; searchMatch.oninput=renderMatches; filterStatus.onchange=renderMatches; searchNews.oninput=renderNews; filterCat.onchange=renderNews;
    renderMatches(); renderNews(); renderLeagues(); syncAll(); setInterval(syncAll,15*60*1000);
  </script>
</body>
</html>`;

const ADMIN_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>لوحة الإدارة</title>
  <style>
    body{margin:0;font-family:system-ui,sans-serif;background:#0b1120;color:#f8fafc;padding:20px}
    .wrap{max-width:920px;margin:0 auto;display:grid;gap:14px}
    .card{background:#131c31;border:1px solid #273553;border-radius:12px;padding:16px;display:grid;gap:10px}
    input,select,textarea,button{font-family:inherit;border-radius:8px;border:1px solid #273553;padding:10px;background:#0b1120;color:#f8fafc}
    button{background:#16a34a;border-color:#16a34a;font-weight:700;cursor:pointer} button.danger{background:#dc2626;border-color:#dc2626}
    .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center} .hidden{display:none}
    .item{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px;border:1px solid #273553;border-radius:8px;background:#0b1120}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card"><strong>لوحة الإدارة المحمية</strong><div id="who">جاري التحقق...</div></div>
    <form id="matchForm" class="card hidden"><strong>نشر مباراة (مع رابط البث)</strong><div class="row"><input id="home" placeholder="الفريق الأول" required style="flex:1"/><input id="away" placeholder="الفريق الثاني" required style="flex:1"/></div><div class="row"><input id="league" placeholder="البطولة" required style="flex:1"/><input id="time" placeholder="16:30 UTC" required style="width:140px"/><select id="status"><option value="soon">لم تبدأ</option><option value="live">مباشر</option><option value="done">انتهت</option></select></div><input id="score" placeholder="النتيجة (مثال: 1 - 1 أو vs)"/><input id="embed" placeholder="رابط البث (https://...)"/><button type="submit">نشر المباراة</button></form>
    <div id="matchesBox" class="card hidden"><strong>المباريات المنشورة</strong><div id="matchesList"></div></div>
    <form id="newsForm" class="card hidden"><strong>نشر خبر</strong><input id="nTitle" placeholder="عنوان الخبر" required/><div class="row"><select id="nCat"><option value="بطولات">بطولات</option><option value="انتقالات">انتقالات</option><option value="تقارير">تقارير</option></select><input id="nImg" placeholder="رابط صورة (https://...)" style="flex:1"/></div><textarea id="nBody" rows="3" placeholder="نص الخبر..." required></textarea><button type="submit">نشر الخبر</button></form>
    <section id="ownerBox" class="card hidden"><strong>إدارة المشرفين (للمالك فقط)</strong><input id="adminsInput" placeholder="a@gmail.com, b@gmail.com"/><button id="saveAdmins" type="button">حفظ المشرفين</button></section>
    <div id="msg" class="card hidden"></div>
  </div>
  <script>
    let matches = [], news = [];
    const notify = (t) => { msg.classList.remove("hidden"); msg.textContent = t; };
    function renderMatches() {
      matchesList.innerHTML = matches.map((m, i) => '<div class="item"><div><strong>'+m.home+' x '+m.away+'</strong> <span style="color:#94a3b8">('+m.time+' - '+(m.embed || "بدون رابط")+')</span></div><div class="row"><button type="button" onclick="editLink('+i+')">تعديل الرابط</button><button type="button" class="danger" onclick="delMatch('+i+')">حذف</button></div></div>').join("") || "لا توجد مباريات.";
    }
    async function saveMatches() {
      const r = await fetch("/api/admin/matches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(matches) });
      notify(r.ok ? "تم الحفظ للزوار." : "فشل الحفظ.");
      renderMatches();
    }
    window.editLink = async (i) => {
      const v = prompt("رابط البث (https://...):", matches[i].embed || "");
      if (v === null) return;
      matches[i].embed = /^https:\/\//i.test(v.trim()) ? v.trim() : "";
      await saveMatches();
    };
    window.delMatch = async (i) => { matches.splice(i, 1); await saveMatches(); };
    matchForm.onsubmit = async (e) => {
      e.preventDefault();
      matches.unshift({ id: Date.now(), home: home.value.trim(), away: away.value.trim(), league: league.value.trim(), time: time.value.trim(), status: status.value, score: score.value.trim() || "vs", embed: /^https:\/\//i.test(embed.value.trim()) ? embed.value.trim() : "" });
      e.target.reset();
      await saveMatches();
    };
    newsForm.onsubmit = async (e) => {
      e.preventDefault();
      news.unshift({ id: Date.now(), title: nTitle.value.trim(), cat: nCat.value, img: /^https:\/\//i.test(nImg.value.trim()) ? nImg.value.trim() : "", body: nBody.value.trim() });
      const r = await fetch("/api/admin/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(news) });
      notify(r.ok ? "تم نشر الخبر." : "فشل النشر.");
      if (r.ok) e.target.reset();
    };
    saveAdmins.onclick = async () => {
      const admins = adminsInput.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      const r = await fetch("/api/admin/admins", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ admins }) });
      notify(r.ok ? "تم تحديث المشرفين." : "فشل التحديث.");
    };
    (async () => {
      const meRes = await fetch("/api/admin/me");
      if (!meRes.ok) { who.textContent = "غير مصرح بالدخول."; return; }
      const me = await meRes.json();
      who.textContent = "الحساب: " + me.email + " | الدور: " + me.role;
      matchForm.classList.remove("hidden"); matchesBox.classList.remove("hidden"); newsForm.classList.remove("hidden");
      matches = await (await fetch("/api/matches")).json().catch(() => []);
      news = await (await fetch("/api/news")).json().catch(() => []);
      renderMatches();
      if (me.role === "owner") {
        ownerBox.classList.remove("hidden");
        adminsInput.value = (await (await fetch("/api/admin/admins")).json().catch(() => [])).join(", ");
      }
    })();
  </script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const kv = env.KORA_KV;

    if (url.pathname === "/api/matches" && request.method === "GET") {
      return new Response((kv ? await kv.get("matches") : null) || "[]", { headers: JSON_HEADERS });
    }
    if (url.pathname === "/api/news" && request.method === "GET") {
      return new Response((kv ? await kv.get("news") : null) || "[]", { headers: JSON_HEADERS });
    }
    if (url.pathname === "/api/standings" && request.method === "GET") {
      return new Response((kv ? await kv.get("standings") : null) || "{}", { headers: JSON_HEADERS });
    }

    if (url.pathname.startsWith("/api/admin/")) {
      const actor = await getActor(request, env);
      if (!actor) return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: JSON_HEADERS });
      if (url.pathname === "/api/admin/me" && request.method === "GET") return new Response(JSON.stringify(actor), { headers: JSON_HEADERS });
      if (url.pathname === "/api/admin/admins") {
        if (actor.role !== "owner") return new Response(JSON.stringify({ error: "owner_only" }), { status: 403, headers: JSON_HEADERS });
        if (request.method === "GET") return new Response((await kv.get("admins")) || "[]", { headers: JSON_HEADERS });
        if (request.method === "POST") {
          const body = await request.json();
          const admins = [...new Set((Array.isArray(body?.admins) ? body.admins : []).map((e) => String(e).toLowerCase().trim()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))];
          await kv.put("admins", JSON.stringify(admins));
          return new Response(JSON.stringify({ ok: true, admins }), { headers: JSON_HEADERS });
        }
      }
      if (url.pathname === "/api/admin/matches" && request.method === "POST") {
        const list = await request.json();
        if (!Array.isArray(list)) return new Response('{"error":"bad_payload"}', { status: 400, headers: JSON_HEADERS });
        const clean = list.slice(0, 200).map((m) => ({
          id: Number(m.id) || Date.now(),
          home: String(m.home || "").trim().slice(0, 80),
          away: String(m.away || "").trim().slice(0, 80),
          score: String(m.score || "vs").trim().slice(0, 24),
          time: String(m.time || "").trim().slice(0, 32),
          league: String(m.league || "").trim().slice(0, 80),
          status: ["live", "soon", "done"].includes(m.status) ? m.status : "soon",
          embed: isSafeHttpsUrl(m.embed) ? String(m.embed).trim() : ""
        }));
        await kv.put("matches", JSON.stringify(clean));
        return new Response(JSON.stringify({ ok: true, by: actor.email }), { headers: JSON_HEADERS });
      }
      if (url.pathname === "/api/admin/news" && request.method === "POST") {
        const list = await request.json();
        if (!Array.isArray(list)) return new Response('{"error":"bad_payload"}', { status: 400, headers: JSON_HEADERS });
        const clean = list.slice(0, 200).map((n) => ({
          id: Number(n.id) || Date.now(),
          cat: ["بطولات", "انتقالات", "تقارير"].includes(n.cat) ? n.cat : "بطولات",
          title: String(n.title || "").trim().slice(0, 140),
          img: isSafeHttpsUrl(n.img) ? String(n.img).trim() : "",
          body: String(n.body || "").trim().slice(0, 5000)
        }));
        await kv.put("news", JSON.stringify(clean));
        return new Response(JSON.stringify({ ok: true, by: actor.email }), { headers: JSON_HEADERS });
      }
      if (url.pathname === "/api/admin/standings" && request.method === "POST") {
        const data = await request.json();
        if (!data || typeof data !== "object") return new Response('{"error":"bad_payload"}', { status: 400, headers: JSON_HEADERS });
        data.updatedAt = new Date().toISOString();
        await kv.put("standings", JSON.stringify(data));
        return new Response(JSON.stringify({ ok: true, by: actor.email }), { headers: JSON_HEADERS });
      }
    }

    if (url.pathname === "/admin" || url.pathname === "/admin.html") {
      return new Response(ADMIN_HTML, { headers: HTML_HEADERS });
    }
    return new Response(PUBLIC_HTML, { headers: HTML_HEADERS });
  }
};
