{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const kept = () => items.filter(x => x.status !== "no");   // "no" marks a suggestion turned down
const same = (a, b) => norm(a.title) === norm(b.title) && norm(a.artist) === norm(b.artist);

// every main genre of an album; a genre you typed yourself is kept when the album is not in the catalogue
const genres = cd => { const known = CATALOG.find(c => same(c, cd)); return known?.genres || cd.genres || [cd.genre].filter(Boolean); };

// ---------- cover art ----------
const INKS = [["#143d8c","#f7c843","#ef5b3a"],["#e23b4e","#fff0dc","#25203f"],["#0c6b62","#f4a9b8","#fdf3df"],["#f2b632","#1f1c24","#d8412f"],["#3b2168","#ff8a5c","#ffe3c2"],["#ece6da","#d02f55","#1d3b72"],["#1c1a20","#e9dfd0","#e04b72"],["#ee7a4b","#1b2f5b","#fbe6c8"]];
const PICS = [
 (b, c) => `<circle cx="140" cy="150" r="88" fill="${b}"/><circle cx="140" cy="150" r="34" fill="${c}"/>`,
 (b, c) => `<path d="M0 200V130l100-70 100 70v70z" fill="${b}"/><circle cx="150" cy="70" r="26" fill="${c}"/>`,
 (b, c) => [0,1,2,3,4].map(i => `<rect x="${i*42}" y="${165-i*24}" width="28" height="160" fill="${i%2?b:c}"/>`).join(""),
 (b, c) => `<path d="M0 130q50-50 100 0t100 0v70H0z" fill="${b}"/><path d="M0 165q50-40 100 0t100 0v35H0z" fill="${c}"/>`,
 (b, c) => `<path d="M200 60v140H60z" fill="${b}"/><path d="M200 130v70h-70z" fill="${c}"/>`,
 (b, c) => `<path d="M30 200a70 70 0 0 1 140 0z" fill="${b}"/><path d="M65 200a35 35 0 0 1 70 0z" fill="${c}"/>`];
function drawn(cd) {
  let h = 7; for (const ch of cd.title + cd.artist) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const [a, b, c] = INKS[h % 8], pic = PICS[(h >>> 5) % 6];
  const lines = []; for (const w of String(cd.title).split(/\s+/)) { const l = lines.length - 1; l >= 0 && (lines[l] + " " + w).length <= 12 ? lines[l] += " " + w : lines.push(w); }
  const show = lines.slice(0, 4), size = Math.min(30, 250 / Math.max(...show.map(l => l.length)), 96 / show.length);
  const light = parseInt(a.slice(1, 3), 16) * .3 + parseInt(a.slice(3, 5), 16) * .59 + parseInt(a.slice(5), 16) * .11 > 140;
  return `<svg viewBox="0 0 200 200" aria-hidden="true"><rect width="200" height="200" fill="${a}"/>${pic(b, c)}<g fill="${light ? "#17131c" : "#fff"}" stroke="${a}" stroke-width="5" paint-order="stroke" stroke-linejoin="round" font-weight="800" font-size="${size}" font-family="Helvetica,Arial,sans-serif">${show.map((l, i) => `<text x="12" y="${(i + 1) * size * 1.02 + 8}">${esc(l)}</text>`).join("")}</g></svg>`;
}
function art(cd) {
  const known = CATALOG.find(c => same(c, cd));
  const src = picture(cd.photo) || known?.img || picture(cd.cover);
  return `<span class="art">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : drawn(cd)}</span>`;
}

// ---------- saving ----------
let CATALOG = [], SUGGEST = [];   // both come from a backup file
let items = [], ready = false, sheet = null, tab = "own", toastTimer;
async function put(cd) {
  const old = items; items = [...items.filter(x => x.id !== cd.id), cd]; draw();
  try { await store.put(cd); } catch (e) { items = old; draw(); toast("That did not save. Please try again."); throw e; }
}
async function drop(cd) {
  const old = items; items = items.filter(x => x.id !== cd.id); draw();
  try { await store.remove(cd.id); } catch (e) { items = old; draw(); toast("That was not removed. Please try again."); throw e; }
}
// pictures are stored as text; the page shows them as blobs so that they are not copied into every list
const blobs = new Map();
const picture = d => { if (!d) return d; if (!blobs.has(d)) { const [head, body] = d.split(","), b = atob(body); blobs.set(d, URL.createObjectURL(new Blob([Uint8Array.from(b, c => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(";")) }))); } return blobs.get(d); };
async function connect() {
  try {
    const [cds, albums, sug] = await Promise.all([store.list(), store.extra("albums"), store.extra("suggestions")]);
    CATALOG = albums.map(a => ({ ...a, img: picture(a.img), disc: picture(a.disc) })); SUGGEST = sug; items = cds; await finder.load(sug); ready = true; draw();
  } catch { $("#note").textContent = "Your CDs could not be opened. Close the app and open it again."; $("#note").hidden = false; }
}
// ---------- backup ----------
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent), installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
const looks = style => `<div class="looks">${LOOKS.filter(l => l.style === style).map(l => `<button type="button" data-pick="${l.id}" aria-pressed="${l.id === look()}"><i data-look="${l.id}"></i>${l.name}</button>`).join("")}</div>`;
async function settingsSheet() {
  sheet = { kind: "settings" };
  open(bar("Settings") + `<div class="body"><h3>Y2K themes</h3>${looks("y2k")}<h3>Simple themes</h3>${looks("simple")}<h3>Your own colors</h3><div class="own"><div class="looks"><button type="button" data-pick="own" aria-pressed="${look() === "own"}"><i data-look="own"></i>Mine</button></div><label>Main color<input id="own-main" type="color" value="${mine.main}"></label><label>Background<input id="own-back" type="color" value="${mine.back}"></label></div><div class="seg" role="group" aria-label="Style of your own theme"><button type="button" data-own="y2k" aria-pressed="${mine.style === "y2k"}">Y2K</button><button type="button" data-own="simple" aria-pressed="${mine.style === "simple"}">Simple</button></div><p class="note" style="margin:0">Text and button colors adjust so that you can always read them.</p><h3>Backup</h3><p class="say">Your CDs are saved only on this phone. Save a backup now and then, so that you can get them back if you delete the app or change phones.</p><button class="big" id="save" disabled>Getting it ready…</button><label>Restore from a backup file<input id="restore" type="file" accept=".json,application/json"></label><p class="note" id="bnote" role="alert" style="margin:0"></p></div>`);
  $("#sheet").querySelectorAll("[data-pick]").forEach(b => b.onclick = () => {
    chosen(setLook(b.dataset.pick));
  });
  const chosen = saved => {
    if (!saved) toast("The theme could not be saved, so it may go back next time.");
    $("#sheet").querySelectorAll("[data-pick]").forEach(x => x.setAttribute("aria-pressed", x.dataset.pick === look()));
    $("#sheet").querySelectorAll("[data-own]").forEach(x => x.setAttribute("aria-pressed", x.dataset.own === mine.style));
  };
  $("#own-main").oninput = e => chosen(setOwn({ main: e.target.value }));
  $("#own-back").oninput = e => chosen(setOwn({ back: e.target.value }));
  $("#sheet").querySelectorAll("[data-own]").forEach(b => b.onclick = () => chosen(setOwn({ style: b.dataset.own })));
  $("#restore").onchange = async e => {
    const f = e.target.files[0]; if (!f) return; $("#bnote").textContent = "Restoring…";
    try { const n = await store.restore(await f.text()); await connect(); close(); toast(`Restored ${n} CD${n === 1 ? "" : "s"}`); } catch (x) { $("#bnote").textContent = x.friendly || "That did not work. Please try again."; }
  };
  const btn = $("#save");
  try {
    // made ready first: the phone only opens its save menu straight after a tap
    const file = new File([await store.backup()], `cd-shelf-backup-${new Date().toLocaleDateString("en-CA")}.json`, { type: "application/json" });
    if (!btn.isConnected) return; btn.disabled = false; btn.textContent = "Save a backup";
    btn.onclick = async () => {
      if (iphone && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (x) { if (x.name !== "AbortError") $("#bnote").textContent = "The backup could not be saved. Please try again."; } return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
  } catch { if (btn.isConnected) btn.textContent = "The backup could not be made"; }
}

// ---------- main screen ----------
let shown = [];
function draw() {
  $("#title").textContent = { own: "Collection", want: "Wishlist", for: "For you" }[tab];
  const picks = tab === "for"; $("#tools").hidden = $("#grid").hidden = picks; $("#picks").hidden = $("#kinds").hidden = !picks; if (!picks) $("#pull").style.height = 0;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === tab));
  if (!ready) return;
  if (picks) return drawPicks();
  const mine = items.filter(x => x.status === tab), q = norm($("#find").value), sort = $("#sort").value;
  shown = [...mine]
    .filter(x => norm(x.title + " " + x.artist + " " + x.genre + " " + genres(x).join(" ")).includes(q));
  if (sort === "new") shown.sort((a, b) => (b.added || 0) - (a.added || 0));
  else shown.sort((a, b) => norm(a[sort]).localeCompare(norm(b[sort])));
  const n = $("#note"); n.hidden = false;
  n.textContent = !mine.length ? (tab === "own" ? "No CDs here yet. Tap + to add one you own, or restore a backup in Settings." : "Nothing on your wishlist. Tap + to add a CD you want.")
    : !shown.length ? "None of your CDs match that search."
    : mine.length + (mine.length === 1 ? " CD" : " CDs");
  $("#grid").innerHTML = shown.map((c, i) => `<button class="cd" data-i="${i}" aria-label="${esc(c.title)} by ${esc(c.artist)}">${art(c)}<b>${esc(c.title)}</b><i>${esc(c.artist)}</i></button>`).join("");
  if (iphone && !installed) { n.textContent = "First put this app on your Home Screen: tap Share, then Add to Home Screen. Open it from there before you add CDs."; n.hidden = false; }
}
// ---------- suggestions ----------
let picked = [], kind = "gap";   // the tab that is open: "gap" for artists you own, "new" for new artists
const names = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l.at(-1);
function drawPicks() {
  const own = kept().filter(x => x.status === "own"), no = items.filter(x => x.status === "no");
  const mineBy = a => own.filter(x => norm(x.artist) === norm(a));
  picked = finder.page(items, kind).map(s => ({ ...s, gap: kind === "gap", has: s.from.flatMap(mineBy) }));
  const row = s => { const by = [...new Set(s.has.map(x => x.artist))], i = picked.indexOf(s);
    const own = by.length > 1 ? `CDs by ${names(by)}` : `${s.has.length} ${by[0]} CD${s.has.length > 1 ? "s" : ""}`;
    return `<div class="pick"><button class="see" data-see="${i}" aria-label="Songs on ${esc(s.title)}">${art(s)}</button><div><b>${esc(s.title)}</b><span class="by">${esc(s.artist)}, ${esc(s.year)}</span><p>${s.near ? "" : `You own ${esc(own)}. `}${esc(s.why)}</p><div class="acts"><button class="pill" data-want="${i}" aria-label="I want it: add ${esc(s.title)} to wishlist">I want it</button><button class="no" data-no="${i}" aria-label="Not for me: ${esc(s.title)}">Not for me</button></div></div></div>`; };
  const state = finder.state();
  document.querySelectorAll("#kinds button").forEach(b => b.setAttribute("aria-pressed", b.dataset.kind === kind));
  $("#picks").innerHTML = (state === "trouble" ? `<p class="note" role="status">New albums could not be found just now. Check your connection and try again.</p>` : "") + picked.map(row).join("") + `<button class="alt unseen" id="again">Show me different albums</button>` + (no.length ? `<button class="alt" id="back">Bring back ${no.length} you turned down</button>` : "") + (own.length ? `<p class="from">To find these, the app sends the names of artists you own to MusicBrainz and ListenBrainz, two free music sites. Your CD list stays on this phone.</p>` : "");
  spin();
  const n = $("#note"); n.hidden = picked.length > 0;
  n.textContent = own.length ? (state === "busy" ? "Finding albums for you…" : "No suggestions right now. Check your connection, then open this page again.") : "Add a few CDs you own and suggestions will appear here.";
}
const onPicks = () => tab === "for" && !document.hidden;
let coming = new Set();
// looks for more albums while For you is open, and gets the covers of the ones on it
function findMore() { finder.search(onPicks, () => kind, async () => { while (!$("#shade").hidden || touching) await wait(200); if (onPicks()) { draw(); covers(); } }); }
function covers() {
  for (const s of picked) if (s.mbid && s.cover === undefined && !coming.has(s.key)) {
    coming.add(s.key);
    music.small(s.mbid).then(c => { finder.keep(s, c); const i = picked.findIndex(x => x.key === s.key); if (i < 0) return; picked[i].cover = c; if (tab === "for" && c) { const el = $(`[data-see="${i}"]`); if (el && !touching && $("#shade").hidden) el.innerHTML = art(picked[i]); } }).catch(() => { const i = picked.findIndex(x => x.key === s.key), el = $(`[data-see="${i}"]`); if (el && tab === "for" && $("#shade").hidden) el.innerHTML = `<span class="art"><img src="${esc(music.thumb(s.mbid))}" alt=""></span>`; }).finally(() => coming.delete(s.key));
  }
}
// an album found online gets its songs, genres and big cover once it is on a list
async function complete(id) {
  const cd = items.find(x => x.id === id); if (!cd?.mbid || cd.tracks || cd.status === "no") return;
  try { const { year, ...more } = await music.album(cd) || {}, now = items.find(x => x.id === id); if (now && now.status !== "no") await put({ ...now, ...more }); } catch {}
}
// what is kept of a suggestion when it goes on a list
const entry = ({ id, title, artist, year, genre, mbid, tracks, genres, cover }) => ({ id, title, artist, year, genre, ...(mbid ? { mbid } : {}), ...(tracks ? { tracks } : {}), ...(genres?.length ? { genres } : {}), ...(cover ? { cover } : {}) });
// ---------- pull down to refresh ----------
let touching = false, spinUntil = 0, lastly;
// the circle never turns for longer than this, however slow the music sites are
async function settle() { while (!$("#shade").hidden || touching) await wait(200); if (onPicks()) { draw(); covers(); } }
const PULL = 64, OPEN = 52;   // how far to pull, and how tall the space for the circle stays while it turns
const turning = () => finder.waiting(kind) || Date.now() < spinUntil;
function spin() {
  const p = $("#pull"), on = turning(); if (touching) return;
  p.classList.toggle("on", on); p.classList.remove("held"); p.style.height = (on ? OPEN : 0) + "px"; p.style.setProperty("--far", 1); $("#pull span").textContent = on ? "Finding different albums" : "";
}
function refresh() {
  finder.refresh(kind); spinUntil = Date.now() + 700; $("#scroll").scrollTop = 0;
  findMore(); draw(); covers(); setTimeout(() => { if (tab === "for") spin(); }, 750); clearTimeout(lastly); lastly = setTimeout(settle, finder.LONGEST + 100);
}
{
  const box = $("#scroll"), p = $("#pull"); let from = null, side = 0, far = 0;
  box.addEventListener("touchstart", e => { touching = tab === "for" && ready; from = touching && e.touches.length === 1 && box.scrollTop <= 0 && !turning() ? e.touches[0].clientY : null; side = e.touches[0].clientX; far = 0; if (touching) for (const t of ["touchend", "touchcancel"]) e.target.addEventListener(t, x => { if (!x.touches.length && !e.target.isConnected) end(false); }, { once: true }); }, { passive: true });   // a finger lifted from something that was redrawn meanwhile is not heard by the list
  box.addEventListener("touchmove", e => {
    if (from === null) return;
    const down = e.touches[0].clientY - from;
    if (!far && (down <= 0 || !e.cancelable || Math.abs(e.touches[0].clientX - side) > down)) { from = null; return; }   // an ordinary scroll
    e.preventDefault(); far = Math.max(1, Math.min(110, down * .5));
    p.classList.add("held"); p.classList.toggle("ready", far >= PULL); p.style.height = far + "px"; p.style.setProperty("--far", Math.min(1, far / PULL));
  }, { passive: false });
  const end = go => { touching = false; const enough = go && from !== null && far >= PULL; from = null; far = 0; p.classList.remove("held", "ready"); if (tab === "for" && ready) enough ? refresh() : spin(); };
  box.addEventListener("touchend", e => { if (!e.touches.length) end(true); }); box.addEventListener("touchcancel", () => end(false));
}
$("#kinds").onclick = e => { const b = e.target.closest("button"); if (!b || b.dataset.kind === kind) return; kind = b.dataset.kind; spinUntil = 0; $("#scroll").scrollTop = 0; draw(); if (ready) { covers(); findMore(); } };
$("#picks").onclick = async e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "again") return refresh();
  if (b.id === "back") { for (const x of items.filter(x => x.status === "no")) try { await drop(x); } catch { return; } return; }
  if (b.dataset.see) { const { from, why, gap, has, key, weight, score, near, ...s } = picked[b.dataset.see]; return detail({ ...s, id: CATALOG.find(c => same(c, s))?.id || "sug-" + norm(s.artist + s.title), sample: true }); }
  const yes = "want" in b.dataset, s = picked[b.dataset.want ?? b.dataset.no];
  const cd = { ...entry({ ...s, id: CATALOG.find(c => same(c, s))?.id || "sug-" + norm(s.artist + s.title) }), status: yes ? "want" : "no", added: Date.now() }, before = finder.snapshot();
  if (!yes) delete cd.cover;
  try { await put(cd); toast(yes ? `${s.title} is on your wishlist` : `${s.title} won't be suggested`, () => drop(cd).then(() => { finder.putBack(before); draw(); }).catch(() => {})); covers(); findMore(); if (yes) complete(cd.id); } catch {}
};
function toast(text, undo) {
  const t = $("#toast"); t.firstElementChild.textContent = text; t.lastElementChild.hidden = !undo;
  t.lastElementChild.onclick = () => { t.hidden = true; undo?.(); };
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 5000);
}

// ---------- sheets ----------
let opener = null;
function open(html, fit) {
  if ($("#shade").hidden) opener = document.activeElement;
  $("#sheet").className = fit ? "fit" : ""; $("#sheet").removeAttribute("style"); $("#sheet").innerHTML = html;
  $("#shade").hidden = false; $("#main").inert = true; $("#sheet").querySelector("[data-close]").onclick = close;
}
function close() { $("#player")?.remove();   // stops the music
  document.querySelectorAll(".away").forEach(x => x.classList.remove("away")); $("#shade").hidden = true; $("#main").inert = false; sheet = null; (opener?.isConnected ? opener : $("#add")).focus(); }
const bar = t => `<div class="bar"><h2 id="sh">${t}</h2><button class="link" data-close>Close</button></div>`;
const seg = s => `<div class="seg" role="group" aria-label="Which list"><button type="button" data-st="own" aria-pressed="${s === "own"}">I own it</button><button type="button" data-st="want" aria-pressed="${s === "want"}">I want it</button></div>`;
function bindSeg(after) {
  $("#sheet").querySelectorAll("[data-st]").forEach(b => b.onclick = () => { sheet.status = b.dataset.st; $("#sheet").querySelectorAll("[data-st]").forEach(x => x.setAttribute("aria-pressed", x === b)); after?.(); });
}
const goal = () => tab === "own" ? "own" : "want";
function addSheet(q = "", status = goal()) {
  sheet = { kind: "add", status, q };
  open(bar("Add a CD") + `<div class="body">${seg(status)}<input id="cat" type="search" placeholder="Album or artist" aria-label="Search the catalogue" value="${esc(q)}"><button class="alt" id="hand">Type one in yourself</button><p class="note" id="none" style="margin:0"></p><div id="res" style="display:grid;gap:10px"></div><p class="note" id="webnote" role="status" style="margin:0"></p><div id="web" style="display:grid;gap:10px"></div></div>`);
  const list = () => {
    sheet.q = $("#cat").value; const hits = CATALOG.filter(c => norm(c.title + " " + c.artist + " " + c.genre + " " + genres(c).join(" ")).includes(norm(sheet.q)));
    $("#none").textContent = sheet.q.trim() ? "" : CATALOG.length ? "Search for any album, or pick one of these." : "Search for any album."; $("#none").hidden = !!sheet.q.trim();
    $("#res").innerHTML = hits.map(c => { const has = kept().find(x => same(x, c)); return `<div class="row">${art(c)}<div><b>${esc(c.title)}</b><span>${esc(c.artist)}, ${esc(c.year)}</span></div><button class="pill" data-id="${esc(c.id)}" ${has ? "disabled" : ""} aria-label="Add ${esc(c.title)}">${has ? (has.status === "own" ? "Owned" : "Wanted") : "Add"}</button></div>`; }).join("");
  };
  // results from the internet, asked for once typing pauses
  let found = [], asked = 0, pause;
  const web = () => $("#web").innerHTML = found.map((c, i) => { const has = kept().find(x => same(x, c)); return `<div class="row"><span class="art">${c.thumb ? `<img src="${esc(c.thumb)}" alt="" loading="lazy">` : ""}</span><div><b>${esc(c.title)}</b><span>${esc([c.artist, c.year].filter(Boolean).join(", "))}</span></div><button class="pill" data-web="${i}" ${has ? "disabled" : ""} aria-label="Add ${esc(c.title)}">${has ? (has.status === "own" ? "Owned" : "Wanted") : "Add"}</button></div>`; }).join("");
  const seek = () => {
    clearTimeout(pause); const q = sheet.q.trim(), me = ++asked; found = []; web(); $("#webnote").textContent = "";
    if (q.length < 3) return;
    $("#webnote").textContent = "Searching for more albums…";
    pause = setTimeout(async () => {
      let l, bad; try { l = await music.search(q, 20, () => me === asked && sheet?.kind === "add"); } catch { bad = true; }
      if (me !== asked || sheet?.kind !== "add") return;
      found = (l || []).filter(c => !CATALOG.some(x => same(x, c)));
      $("#webnote").textContent = bad ? "The album search did not work. Check your connection, or type the CD in yourself." : found.length ? "More albums" : $("#res").children.length ? "" : "No album matches that. You can type it in yourself.";
      web();
    }, 700);
  };
  $("#web").onclick = async e => {
    const b = e.target.closest("[data-web]"); if (!b || b.disabled || !ready) return;
    const { thumb, ...c } = found[b.dataset.web], st = sheet.status; b.disabled = true; b.textContent = "Adding…";
    let more = {}; try { more = await music.album(c) || {}; } catch {}
    const cd = { ...c, ...more, year: c.year || more.year || "", genre: more.genres?.[0] || "", id: "own-" + c.mbid, status: st, added: Date.now() };
    try { await put(cd); if (b.isConnected) b.textContent = st === "own" ? "Owned" : "Wanted"; toast(more.tracks ? `Added ${cd.title}` : `Added ${cd.title}, without its songs`, () => drop(cd).then(() => sheet?.kind === "add" && web()).catch(() => {})); } catch { if (b.isConnected) { b.disabled = false; b.textContent = "Add"; } }
  };
  list(); if (q) seek(); $("#cat").oninput = () => { list(); seek(); }; bindSeg();
  $("#hand").onclick = () => formSheet({ title: sheet.q }, sheet.status);
  $("#res").onclick = async e => {
    const b = e.target.closest("[data-id]"); if (!b || b.disabled) return;
    if (!ready) return toast("Your CDs are still opening. Try again in a moment.");
    const { id, title, artist, year, genre } = CATALOG.find(x => x.id === b.dataset.id), st = sheet.status, cd = { id, title, artist, year, genre, status: st, added: Date.now() };
    b.disabled = true; b.textContent = st === "own" ? "Owned" : "Wanted";
    try { await put(cd); toast(`Added ${cd.title}`, () => drop(cd).then(() => sheet?.kind === "add" && list()).catch(() => {})); } catch { if (sheet?.kind === "add") list(); }
  };
  $("#cat").focus();
}
function formSheet(v = {}, status = goal()) {
  sheet = { kind: "form", status };
  open(bar("Type in a CD") + `<form class="body" id="form">${seg(status)}<label>Album title<input id="f-title" required maxlength="120" value="${esc(v.title)}"></label><label>Artist<input id="f-artist" required maxlength="120" value="${esc(v.artist)}"></label><div class="two"><label>Year<input id="f-year" inputmode="numeric" pattern="[0-9]{4}" title="Four digits, such as 1997" value="${esc(v.year)}"></label><label>Genre<input id="f-genre" maxlength="40" value="${esc(v.genre)}"></label></div><label>Photo of the cover (optional)<input id="f-photo" type="file" accept="image/*"></label><p class="note" id="err" role="alert" style="margin:0"></p><button class="big">Add CD</button></form>`);
  bindSeg(); $("#f-title").focus();
  $("#form").onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector(".big"), err = $("#err");
    if (!ready) { err.textContent = "Your CDs are still opening. Try again in a moment."; return; }
    const cd = { id: "own-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: $("#f-title").value.trim(), artist: $("#f-artist").value.trim(), year: +$("#f-year").value || "", genre: $("#f-genre").value.trim(), status: sheet.status, added: Date.now() };
    if (!cd.title || !cd.artist) { err.textContent = "Add both an album title and an artist."; return; }
    if (kept().some(x => same(x, cd))) { err.textContent = "That CD is already on one of your lists."; return; }
    btn.disabled = true; btn.textContent = "Adding…";
    try { const f = $("#f-photo").files[0]; if (f) Object.assign(cd, await photo(f)); await put(cd); tab = cd.status; close(); draw(); toast(`Added ${cd.title}`, () => drop(cd).catch(() => {})); }
    catch (x) { err.textContent = x.friendly || "That did not save. Please try again."; btn.disabled = false; btn.textContent = "Add CD"; }
  };
}
async function photo(file) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { throw { friendly: "That picture could not be opened. Try a JPEG or PNG." }; }
  const s = Math.min(bmp.width, bmp.height), out = 600, c = document.createElement("canvas"); c.width = c.height = out;
  c.getContext("2d").drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, out, out);
  return { photo: c.toDataURL("image/jpeg", .85) };
}
// Songs are kept in tracks.js by album id: a list of discs, each a list of [title, length in seconds].
function songs(cd) {
  const known = CATALOG.find(c => same(c, cd)), discs = known?.tracks || cd.tracks;
  if (!discs) return `<h3>Songs</h3><p class="note" id="nosongs" style="margin:0">No song list for this CD yet.</p>${cd.sample ? "" : `<button class="alt" id="lookup">Look up the songs</button>`}`;
  const all = discs.flat(), secs = all.reduce((t, x) => t + (x[1] || 0), 0), time = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  return `<h3>${all.length} songs${all.every(x => x[1]) ? `, ${Math.round(secs / 60)} minutes` : ""}</h3>` + discs.map((d, i) => (discs.length > 1 ? `<h4>Disc ${i + 1}</h4>` : "") + `<ol>${d.map(([t, s]) => `<li><span>${esc(t)}</span>${s ? `<time>${time(s)}</time>` : ""}</li>`).join("")}</ol>`).join("");
}
// ---------- jewel case ----------
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
// ---------- booklet page: colours taken from the cover ----------
const hsl = (h, s, l) => { const f = n => { const k = (n + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return `rgb(${f(0)} ${f(8)} ${f(4)})`; };
function tint(px) {
  const bins = new Array(24).fill(0), faint = new Array(24).fill(0); let light = 0, color = 0; const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255], hi = Math.max(r, g, b), c = hi - Math.min(r, g, b);
    light += .3 * r + .59 * g + .11 * b; color += c; if (c < .02) continue;
    const h = (hi === r ? (g - b) / c + 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) % 6; faint[Math.floor(h * 4) % 24] += c; if (c < .08) continue; bins[Math.floor(h * 4) % 24] += c * c * (h > .2 && h < .75 && c < .6 ? .2 : 1);   // skin tones count for less
  }
  const sum = i => bins[i] + .6 * (bins[(i + 1) % 24] + bins[(i + 23) % 24]);
  const top = bins.reduce((m, _, i) => sum(i) > sum(m) ? i : m, 0), plain = color / n < .07;
  // a nearly colourless cover still lends the lid its faintest real colour
  const pale = sum(top) / n < .0004, hint = faint.indexOf(Math.max(...faint)), some = color / n > .012;
  return { h: plain ? .09 : (top + .5) / 24, s: plain ? .1 : Math.min(.62, .26 + color / n), dark: light / n < .36, lidS: pale ? (some ? .38 : .06) : Math.min(.7, .4 + color / n), lidH: ((pale ? hint : top) + .5) / 24 };
}
function paint({ h, s, dark, lidH = h, lidS = s }) {
  const plain = simple(); if (plain) lidH = lidS = 0;   // simple themes keep their own colours here, with a grey lid
  const set = dark
    ? { bg: hsl(h, s * .8, .17), glow: hsl(h, s, .27), ink: hsl(h, s * .4, .95), dim: hsl(h, s * .4, .78), line: hsl(h, s * .5, .4), print: hsl(h, s * .7, .23), soft: hsl(h, s * .7, .28), hot: hsl(h, Math.max(s, .3), .83), onhot: hsl(h, s, .12) }
    : { bg: hsl(h, s, .8), glow: hsl(h, s, .88), ink: hsl(h, s * .6, .11), dim: hsl(h, s * .5, .25), line: hsl(h, s * .6, .56), print: hsl(h, s, .74), soft: hsl(h, s, .9), hot: hsl(h, Math.max(s, .3), .22), onhot: "#fff" };
  set.lid = hsl(lidH, lidS, .2); set.lidglow = hsl(lidH, lidS, .34); set.lidline = hsl(lidH, lidS, .52); set.lidhot = hsl(lidH, plain ? 0 : Math.min(1, lidS + .3), .84);
  for (const k in set) if (!plain || k.startsWith("lid")) $("#sheet").style.setProperty("--" + k, set[k]);
  if (!plain) $("#sheet").style.colorScheme = dark ? "dark" : "light";
}
function booklet(cd) {
  $("#sheet").classList.add("page"); $("#sheet").insertAdjacentHTML("afterbegin", `<div class="paper"></div>`);
  let seed = 0; for (const ch of cd.artist + cd.title) seed = (seed * 31 + ch.codePointAt(0)) >>> 0;
  paint({ h: seed % 24 / 24, s: .45, dark: false });
  const img = $("#case .front img"), mine = sheet; if (!img) return;
  const read = pic => { try { const c = document.createElement("canvas"); c.width = c.height = 40; const x = c.getContext("2d"); x.drawImage(pic, 0, 0, 40, 40); paint(tint(x.getImageData(0, 0, 40, 40).data)); } catch {} };
  const small = shelf(cd)?.querySelector("img");
  if (small?.complete && small.naturalWidth) read(small); else img.decode().then(() => sheet === mine && read(img)).catch(() => {});
}
// the title is set as large as the page allows
function setTitle() {
  const box = $("#case .info"), b = $("#case .info b"), i = $("#case .info .when");
  for (let s = 28; s >= 14; s--) { b.style.fontSize = s + "px"; if (box.scrollHeight <= box.clientHeight && b.scrollWidth <= b.clientWidth && b.offsetHeight <= 76 && i.offsetTop - b.offsetTop - b.offsetHeight >= 28) break; }
}
const jewel = cd => { const known = CATALOG.find(c => same(c, cd)), disc = picture(cd.discPhoto) || known?.disc, pic = art(cd).replace(' loading="lazy"', ""); return `<button class="stage" id="case" aria-label="Open the case" aria-expanded="false"><span class="case"><span class="tray"><span class="disc${disc ? " real" : ""}">${disc ? `<span class="art"><img src="${esc(disc)}" alt=""></span>` : pic}</span></span><span class="lid"><span class="front">${pic}</span><span class="leaf"><span class="info"><b>${esc(cd.title)}</b><i>${esc(cd.artist)}</i><i class="when">${[esc(cd.year || ""), genres(cd).map((g, i, all) => `<span>${esc(g)}${i < all.length - 1 ? "," : ""}</span>`).join(" ")].filter(Boolean).join(" · ")}</i></span></span></span></span></button><p class="tip" id="tip">Tap the case to open it</p>`; };
// the small cover on the shelf that this CD came from, if it is on screen
function shelf(cd) {
  const i = (tab === "for" ? picked : shown).findIndex(x => same(x, cd)), box = $("#scroll").getBoundingClientRect();
  const el = document.querySelector(tab === "for" ? `[data-see="${i}"] .art` : `.cd[data-i="${i}"] .art`), b = el?.getBoundingClientRect();
  return b && b.bottom > box.top && b.top < box.bottom ? el : null;
}
// keyframe that lays the closed case exactly over the small cover
function over(el) {
  const s = $("#case").getBoundingClientRect(), c = $("#case .front .art").getBoundingClientRect(), t = el.getBoundingClientRect(), k = t.width / c.width;
  return { transform: `translate(${t.left - s.left - k * (c.left - s.left)}px,${t.top - s.top - k * (c.top - s.top)}px) scale(${k})` };
}
const around = () => [$("#sheet .paper"), $("#sheet .bar"), ...$("#sheet .body").children].filter(x => x.id !== "case");
const clear = { backgroundColor: "transparent" };
function openCase(cd) {
  const box = $("#case .case"), stage = $("#case");
  // the case arrives closed and opens only when tapped
  stage.onclick = () => {
    const on = box.classList.toggle("open"); stage.setAttribute("aria-expanded", on);
    stage.setAttribute("aria-label", on ? "Close the case" : "Open the case"); $("#tip").textContent = on ? "Tap again to close it" : "Tap the case to open it";
  };
  if (still()) return;
  const el = shelf(cd), ease = "cubic-bezier(.2,.7,.2,1)";
  $("#shade").animate([clear, {}], { duration: 350 });
  around().forEach(x => x.animate(x.className === "paper" ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }], { duration: x.className === "paper" ? 350 : 650 }));
  if (el) {
    stage.animate([over(el), { transform: "none" }], { duration: 420, easing: ease });
    el.classList.add("away");
  } else stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
}
let leaving = false;
async function closeCase(cd) {
  if (leaving) return; leaving = true;
  const box = $("#case .case"), el = shelf(cd);
  if (!still()) {
    if (box.classList.contains("open")) { box.classList.remove("open"); $("#sheet .body").scrollTo({ top: 0 }); await wait(520); }
    if (box.isConnected) {
      const o = { duration: 300, easing: "ease-in-out", fill: "forwards" };
      around().forEach(x => x.animate([{}, { opacity: 0 }], { ...o, duration: x.className === "paper" ? 300 : 180 }));
      const all = [], dim = $("#shade").animate([{}, clear], o); all.push(dim);
      all.push($("#case").animate(el ? [{}, over(el)] : [{}, { opacity: 0 }], o));
      await wait(300); if (box.isConnected) close(); all.forEach(x => x.cancel());
    }
  } else close();
  leaving = false;
}
// ---------- song previews ----------
// Spotify's own player, shown as Spotify provides it. It is loaded only when asked for, and nothing is kept but the album's id.
const heard = new Map();
function previews(cd) {
  const box = $("#hear"), ask = `<form><input id="link" type="url" inputmode="url" placeholder="Spotify album link" aria-label="Spotify album link"><button class="pill">Use</button></form>`;
  const keep = id => { heard.set(cd.id, id); cd.spotify = id; if (!cd.sample) store.put(cd).catch(() => {}); };
  const say = t => { let n = box.querySelector("[role=status]"); if (!n) box.insertAdjacentHTML("beforeend", `<p class="note" role="status"></p>`), n = box.querySelector("[role=status]"); n.textContent = t; };
  const paste = () => box.querySelector("form").onsubmit = e => { e.preventDefault(); const id = $("#link").value.match(/open\.spotify\.com\/(?:intl-[\w-]+\/)?album\/(\w{22})/)?.[1]; if (!id) return say("That is not a Spotify album link. In Spotify, open the album, tap Share, then Copy link."); keep(id); show(id); };
  const show = id => {
    if (!/^\w{22}$/.test(id)) return;
    box.innerHTML = `<iframe id="player" title="Spotify player: ${esc(cd.title)}" src="https://open.spotify.com/embed/album/${id}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe><p class="note">Tap a song in the player to hear it. The player belongs to Spotify, which may use cookies: see its <a href="https://www.spotify.com/legal/privacy-policy/" target="_blank" rel="noopener">privacy policy</a>. This app collects nothing about you.</p><details><summary>Wrong album?</summary>${ask}</details>`;
    paste();
  };
  $("#play").onclick = async () => {
    const b = $("#play"), known = cd.spotify || heard.get(cd.id); if (/^\w{22}$/.test(known)) return show(known);
    if (!navigator.onLine) return say("Previews need the internet.");
    b.disabled = true; b.textContent = "Finding the album…";
    try {
      const id = await music.spotify(cd); if (!b.isConnected) return;
      if (id) { keep(id); return show(id); }
      box.innerHTML = ask; paste(); say("This album was not found on its own. Paste its Spotify link to hear it.");
    } catch { if (b.isConnected) { b.disabled = false; b.textContent = "Play song previews"; say("The previews could not be found just now. Check your connection and try again."); } }
  };
}
function detail(cd) {
  sheet = { kind: "cd" }; const own = cd.status === "own";
  const main = cd.sample ? `<div class="two"><button class="big" data-add="own">I own it</button><button class="alt" data-add="want">I want it</button></div>`
    : own ? "" : `<button class="big" id="move">I bought it, add to collection</button>`;
  const manage = cd.sample ? "" : `<h3>Manage this CD</h3><label>Use your own cover photo<input id="swap" type="file" accept="image/*"></label><label>Use a photo of your disc (fill the frame with it)<input id="swapdisc" type="file" accept="image/*"></label>${own ? `<button class="alt" id="move">Move to wishlist</button>` : ""}<button class="alt" id="gone">Remove this CD</button>`;
  open(bar(esc(cd.title)) + `<div class="body">${jewel(cd)}${main}<div id="hear"><button class="alt" id="play">Play song previews</button></div>${songs(cd)}${manage}</div>`);
  $("#sheet [data-close]").onclick = sheet.leave = () => closeCase(cd);
  $("#sheet [data-close]").focus({ preventScroll: true }); booklet(cd); setTitle(); openCase(cd);
  const go = async (next, text) => { close(); try { await put(next); if (cd.sample) { covers(); findMore(); complete(next.id); } toast(text, () => (cd.sample ? drop(next) : put(cd)).catch(() => {})); } catch {} };
  $("#sheet").querySelectorAll("[data-add]").forEach(b => b.onclick = () => { const c = entry(cd); go({ ...c, status: b.dataset.add, added: Date.now() }, `Added ${cd.title}`); });
  previews(cd);
  if (cd.sample && cd.mbid && $("#nosongs")) {
    const note = $("#nosongs"); note.textContent = "Looking up the songs…";
    music.album(cd).then(found => {
      if (!found?.tracks) throw 0; cd.tracks = found.tracks; if (found.genres) cd.genres = found.genres; if (found.cover) cd.cover = found.cover;
      if (!note.isConnected) return; note.previousElementSibling.remove(); note.insertAdjacentHTML("afterend", songs(cd)); note.remove();
    }).catch(() => { if (note.isConnected) note.textContent = "No song list was found for this album."; });
  }
  if (cd.sample) return;
  $("#move").onclick = () => go({ ...cd, status: own ? "want" : "own", added: Date.now() }, own ? "Moved to your wishlist" : "Moved to your collection");
  $("#gone").onclick = async () => { close(); try { await drop(cd); toast(`Removed ${cd.title}`, () => put(cd).catch(() => {})); } catch {} };
  const swap = (input, use, text) => $(input).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { go({ ...cd, ...use(await photo(f)) }, text); } catch (x) { toast(x.friendly || "That photo did not save. Please try again."); } };
  const look = $("#lookup"); if (look) look.onclick = async () => {
    look.disabled = true; look.textContent = "Looking…";
    try {
      const mine = sheet, found = await music.album({ title: cd.title, artist: cd.artist, mbid: cd.mbid });
      if (!found?.tracks) { $("#nosongs").textContent = "No song list was found. Check the spelling of the title and artist."; look.remove(); return; }
      const { cover, ...rest } = found, next = { ...cd, ...rest, ...(cover && !cd.photo ? { cover } : {}), year: cd.year || rest.year };
      await put(next); if (sheet === mine) { close(); detail(next); }
    } catch { if (look.isConnected) { look.disabled = false; look.textContent = "Look up the songs"; $("#nosongs").textContent = "The lookup did not work. Check your connection and try again."; } }
  };
  swap("#swap", p => p, "Cover changed");
  swap("#swapdisc", p => ({ discPhoto: p.photo }), "Disc picture changed");
}

// ---------- events ----------
$("#add").onclick = () => addSheet();
$("#grid").onclick = e => { const b = e.target.closest(".cd"); if (b) detail(shown[b.dataset.i]); };
$("#find").oninput = draw; $("#sort").onchange = draw;
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { tab = b.dataset.tab; $("#scroll").scrollTop = 0; draw(); if (tab === "for" && ready) { covers(); findMore(); } });
document.addEventListener("visibilitychange", () => { if (ready && onPicks()) { covers(); findMore(); } });
const leave = () => (sheet?.leave || close)();
$("#shade").onclick = e => { if (e.target.id === "shade") leave(); };
addEventListener("keydown", e => { if (e.key === "Escape" && !$("#shade").hidden) leave(); });

$("#gear").onclick = settingsSheet;
document.addEventListener("error", e => { const see = e.target.closest?.("#picks [data-see]"); if (see) see.innerHTML = art({ ...picked[see.dataset.see], cover: "" }); else if (e.target.closest?.("#web")) e.target.remove(); }, true);   // no cover online: leave the plain square
draw(); connect();

// ---------- opening offline, and updates ----------
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller; let fresh = false;
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => { fresh = had; });
  // a new version is shown once the app is out of sight and nothing is half done
  document.addEventListener("visibilitychange", () => { if (document.hidden && fresh && !sheet) location.reload(); });
}
}
