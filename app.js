{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const kept = () => items.filter(x => x.status !== "no");   // "no" marks a suggestion turned down
const same = (a, b) => norm(a.title) === norm(b.title) && norm(a.artist) === norm(b.artist);

// every main genre of an album; a genre you typed yourself is kept when the album is not in the catalogue
const genres = cd => { const known = !cd.release && CATALOG.find(c => same(c, cd)); return known?.genres || cd.genres || [cd.genre].filter(Boolean); };

// ---------- cover art ----------
const INKS = [["#143d8c","#f7c843","#ef5b3a"],["#e23b4e","#fff0dc","#25203f"],["#0c6b62","#f4a9b8","#fdf3df"],["#f2b632","#1f1c24","#d8412f"],["#3b2168","#ff8a5c","#ffe3c2"],["#ece6da","#d02f55","#1d3b72"],["#1c1a20","#e9dfd0","#e04b72"],["#ee7a4b","#1b2f5b","#fbe6c8"]];
const PICS = [
 (b, c) => `<circle cx="140" cy="150" r="88" fill="${b}"/><circle cx="140" cy="150" r="34" fill="${c}"/>`,
 (b, c) => `<path d="M0 200V130l100-70 100 70v70z" fill="${b}"/><circle cx="150" cy="70" r="26" fill="${c}"/>`,
 (b, c) => [0,1,2,3,4].map(i => `<rect x="${i*42}" y="${165-i*24}" width="28" height="160" fill="${i%2?b:c}"/>`).join(""),
 (b, c) => `<path d="M0 130q50-50 100 0t100 0v70H0z" fill="${b}"/><path d="M0 165q50-40 100 0t100 0v35H0z" fill="${c}"/>`,
 (b, c) => `<path d="M200 60v140H60z" fill="${b}"/><path d="M200 130v70h-70z" fill="${c}"/>`,
 (b, c) => `<path d="M30 200a70 70 0 0 1 140 0z" fill="${b}"/><path d="M65 200a35 35 0 0 1 70 0z" fill="${c}"/>`];
const inkOf = cd => { let h = 7; for (const ch of cd.title + cd.artist) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };
function drawn(cd) {
  const h = inkOf(cd);
  const [a, b, c] = INKS[h % 8], pic = PICS[(h >>> 5) % 6];
  const lines = []; for (const w of String(cd.title).split(/\s+/)) { const l = lines.length - 1; l >= 0 && (lines[l] + " " + w).length <= 12 ? lines[l] += " " + w : lines.push(w); }
  const show = lines.slice(0, 4), size = Math.min(30, 250 / Math.max(...show.map(l => l.length)), 96 / show.length);
  const light = parseInt(a.slice(1, 3), 16) * .3 + parseInt(a.slice(3, 5), 16) * .59 + parseInt(a.slice(5), 16) * .11 > 140;
  return `<svg viewBox="0 0 200 200" aria-hidden="true"><rect width="200" height="200" fill="${a}"/>${pic(b, c)}<g fill="${light ? "#17131c" : "#fff"}" stroke="${a}" stroke-width="5" paint-order="stroke" stroke-linejoin="round" font-weight="800" font-size="${size}" font-family="Helvetica,Arial,sans-serif">${show.map((l, i) => `<text x="12" y="${(i + 1) * size * 1.02 + 8}">${esc(l)}</text>`).join("")}</g></svg>`;
}
const cover = cd => picture(cd.photo) || (cd.release && picture(cd.cover)) || CATALOG.find(c => same(c, cd))?.img || picture(cd.cover);
function art(cd) {
  const src = cover(cd);
  return `<span class="art">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : drawn(cd)}</span>`;
}

const STAR = "M11 3l2.4 5.2 5.6.7-4.1 3.9 1 5.6L11 15.6l-4.9 2.8 1-5.6L3 8.9l5.6-.7z";   // the outline of a star

// ---------- saving ----------
let CATALOG = [], SUGGEST = [];   // both come from a backup file
let items = [], ready = false, sheet = null, tab = "own", toastTimer;
async function put(cd) {
  const old = items, was = items.find(x => x.id === cd.id)?.status;
  const undone = !was && Date.now() - (removed.get(cd.id) || 0) < 2e4; removed.delete(cd.id);   // Undo right after removing it
  if (cd.status !== "no" && was !== cd.status && !undone) arrived.set(cd.id, was === "want" && cd.status === "own");
  const now = () => { items = [...items.filter(x => x.id !== cd.id), cd]; draw(); }; undone ? reshelve(cd.id, now, true) : now();
  try { await store.put(cd); } catch (e) { items = old; arrived.delete(cd.id); draw(); toast("That did not save. Please try again."); throw e; }
}
async function drop(cd) {
  const old = items; removed.set(cd.id, Date.now()); reshelve(cd.id, () => { items = items.filter(x => x.id !== cd.id); draw(); });
  try { await store.remove(cd.id); } catch (e) { items = old; draw(); toast("That was not removed. Please try again."); throw e; }
}
// pictures are stored as text; the page shows them as blobs so that they are not copied into every list
const blobs = new Map();
const picture = d => { if (!d) return d; if (!blobs.has(d)) { const [head, body] = d.split(","), b = atob(body); blobs.set(d, URL.createObjectURL(new Blob([Uint8Array.from(b, c => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(";")) }))); } return blobs.get(d); };
async function connect() {
  try {
    const [cds, albums, sug] = await Promise.all([store.list(), store.extra("albums"), store.extra("suggestions")]);
    CATALOG = albums.map(a => ({ ...a, img: picture(a.img), disc: picture(a.disc) })); SUGGEST = sug; items = cds; await finder.load(sug); ready = true; draw(); if (ear.waiting() && !sheet) { $("#hello")?.remove(); songSheet(); }   // the phone may have closed the app while Shazam was listening
  } catch { $("#note").textContent = "Your CDs could not be opened. Close the app and open it again."; $("#note").hidden = false; }
}
// ---------- backup ----------
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent), installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
const looks = style => `<div class="looks">${LOOKS.filter(l => l.style === style).map(l => `<button type="button" data-pick="${l.id}" aria-pressed="${l.id === look()}"><i data-look="${l.id}"></i>${l.name}</button>`).join("")}</div>`;
// little drawings of each way to show the CDs
const SKETCH = (() => {
  const r = (x, y, w, h, o = 1, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" opacity="${o}" ${more}/>`, many = (n, f) => Array.from({ length: n }, (x, i) => f(i)).join("");
  return { grid: many(6, i => r(9 + i % 3 * 15, 6 + Math.floor(i / 3) * 17, 12, 12, i % 2 ? .55 : 1)), list: many(3, i => r(9, 5 + i * 12, 9, 9) + r(22, 6 + i * 12, 28, 3) + r(22, 11 + i * 12, 18, 2, .5)),
    rack: many(9, i => r(8 + i * 5, 6, 4, 28, [1, .5, .75][i % 3])) + r(5, 36, 50, 3), tower: many(7, i => r(17, 4 + i * 5, 26, 4, [1, .5, .75][i % 3])) + r(13, 2, 2, 39) + r(45, 2, 2, 39),
    bin: many(3, i => r(18 - i * -1, 3 + i * 4, 24, 20, .35 + i * .3)) + r(9, 28, 42, 13), flow: `<path d="M6 10l11 4v16l-11 4zM54 10l-11 4v16l11 4z" opacity=".5"/>` + r(19, 9, 22, 26) };
})();
// ---------- the version of the app ----------
const VERSION = VERSIONS[0][0], onDay = d => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const renew = () => { try { sessionStorage.setItem("cd-shelf-new", 1); } catch {} location.reload(); };
// the CD that opens the app: it leaves by itself, or at a tap. HELLO keeps a copy, to play it again from the Developer part
const HELLO = $("#hello")?.outerHTML;
function intro(h) {
  if (!h) return; const gone = () => h.remove(); h.addEventListener("animationend", e => { if (e.target === h) gone(); }); h.onclick = () => { h.classList.add("skip"); setTimeout(gone, 170); }; setTimeout(gone, 3500);
}
// The Developer part of Settings is out of sight, so that nobody opens it by accident: seven quick taps on the version number show it, until the app is closed.
let dev = false;
function devPart() {
  const show = () => {
    $("#dev").hidden = false; $("#dev").innerHTML = `<h3>Developer</h3><button class="alt" id="playintro">Play the intro</button><button class="link more" id="undev">Hide this part</button>`;
    $("#playintro").onclick = () => { if (still()) return toast("The intro is off because Reduce Motion is on"); $("#hello")?.remove(); document.body.insertAdjacentHTML("afterbegin", HELLO); intro($("#hello")); };
    $("#undev").onclick = () => { dev = false; $("#dev").hidden = true; $("#dev").innerHTML = ""; };
  };
  if (dev) show(); let n = 0, last = 0;
  $("#version").onclick = () => { const t = Date.now(); n = t - last < 900 ? n + 1 : 1; last = t; if (n < 7 || dev) return; dev = true; show(); $("#dev").scrollIntoView({ block: "nearest", behavior: still() ? "instant" : "smooth" }); };
}
function versionPart() {
  const b = $("#check"), say = t => { if (b.isConnected) $("#version").textContent = `You have version ${VERSION}. ${t}`; };
  const offer = () => { if (!b.isConnected) return; b.disabled = false; b.className = "big"; b.textContent = "Update now"; b.onclick = () => { b.disabled = true; b.textContent = "Updating…"; renew(); }; say("A newer version is ready. Your CDs stay."); };
  say(`It came out on ${onDay(VERSIONS[0][1])}.`); $("#news").onclick = newsSheet; if (fresh) offer();
  b.onclick = fresh ? b.onclick : async () => {
    b.disabled = true; b.textContent = "Checking…"; const again = t => { say(t); b.disabled = false; b.textContent = "Check for updates"; };
    try {
      if (!navigator.onLine) throw 0;
      const r = await navigator.serviceWorker.getRegistration(); await r.update();
      for (let n = 0; !fresh && (r.installing || r.waiting) && n < 100; n++) await wait(300);   // the new files are being fetched
      // what the app would show if it were opened now
      if (!fresh) { const next = (await (await fetch("versions.js")).text()).match(/\[\s*\["([\d.]+)"/)?.[1]; if (next && next !== VERSION) fresh = true; }
      fresh ? offer() : again("That is the newest one.");
    } catch { again("The check did not work. See if you are connected to the internet, then try again."); }
  };
}
function newsSheet() {
  sheet = { kind: "news" };
  open(bar("What's new") + `<div class="body news"><button class="link more" id="back">‹ Settings</button>${VERSIONS.map(([v, day, ...did]) => `<section><h3>Version ${v}<small>${onDay(day)}</small></h3><ul>${did.map(t => `<li>${esc(t)}</li>`).join("")}</ul></section>`).join("")}</div>`);
  $("#back").onclick = () => { settingsSheet(); $("#about").scrollIntoView(); $("#news").focus({ preventScroll: true }); }; $("#back").focus({ preventScroll: true });
}
async function settingsSheet() {
  sheet = { kind: "settings" };
  open(bar("Settings") + `<div class="body"><h3>How your CDs are shown</h3><div class="looks views">${VIEWS.map(([id, name]) => `<button type="button" data-view="${id}" aria-pressed="${id === shelfLook.view}"><svg viewBox="0 0 60 44" width="60" height="44" aria-hidden="true">${SKETCH[id]}</svg>${name}</button>`).join("")}</div><div class="seg" id="sizes" role="group" aria-label="Size"></div><h3>Y2K themes</h3>${looks("y2k")}<h3>Simple themes</h3>${looks("simple")}<h3>Your own colors</h3><div class="own"><div class="looks"><button type="button" data-pick="own" aria-pressed="${look() === "own"}"><i data-look="own"></i>Mine</button></div><label>Main color<input id="own-main" type="color" value="${mine.main}"></label><label>Background<input id="own-back" type="color" value="${mine.back}"></label></div><div class="seg" role="group" aria-label="Style of your own theme"><button type="button" data-own="y2k" aria-pressed="${mine.style === "y2k"}">Y2K</button><button type="button" data-own="simple" aria-pressed="${mine.style === "simple"}">Simple</button></div><p class="note" style="margin:0">Text and button colors adjust so that you can always read them.</p>${lock.can ? `<h3>Lock screen (trial)</h3><p class="say">While you listen to a CD, show the song on the lock screen, with buttons to pause, skip and go back. For this your phone plays silence, so other music on it stops.</p><div class="seg" role="group" aria-label="Lock screen">${["Off", "On"].map((t, i) => `<button type="button" data-lock="${i}" aria-pressed="${lock.wanted() === !!i}">${t}</button>`).join("")}</div>` : ""}<h3>Backup</h3><p class="say">Your CDs are saved only on this phone. Save a backup now and then, so that you can get them back if you delete the app or change phones.</p><p class="say" id="lastsave" role="status"></p><button class="big" id="save" disabled>Getting it ready…</button><label>Restore from a backup file<input id="restore" type="file" accept=".json,application/json"></label><p class="note" id="bnote" role="alert" style="margin:0"></p><h3 id="about">App version</h3><p class="say" id="version" role="status"></p><button class="alt" id="check">Check for updates</button><button class="alt" id="news">What's new</button><div id="dev" hidden></div></div>`);
  versionPart(); devPart();
  $("#sheet").querySelectorAll("[data-lock]").forEach((b, _, all) => b.onclick = () => { if (!lock.choose(b.dataset.lock === "1")) toast("The choice could not be saved."); all.forEach(x => x.setAttribute("aria-pressed", lock.wanted() === (x.dataset.lock === "1"))); });
  const sizes = () => {
    const v = shelfLook.view, l = SIZED[v]; $("#sizes").hidden = !l; $("#sizes").innerHTML = (l || []).map((t, i) => `<button type="button" data-size="${i}" aria-pressed="${shelfLook.sizes[v] === i}">${t}</button>`).join("");
    $("#sheet").querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === v));
  };
  const showAs = change => { if (!setView(change)) toast("The choice could not be saved, so it may go back next time."); sizes(); glide(() => { $("#scroll").scrollTop = 0; draw(); }); }; sizes();
  $("#sheet").querySelectorAll("[data-view]").forEach(b => b.onclick = () => showAs({ view: b.dataset.view }));
  $("#sizes").onclick = e => { const b = e.target.closest("button"); if (b) { showAs({ sizes: { ...shelfLook.sizes, [shelfLook.view]: +b.dataset.size } }); $(`[data-size="${b.dataset.size}"]`).focus({ preventScroll: true }); } };
  $("#sheet").querySelectorAll("[data-pick]").forEach(b => b.onclick = () => {
    const id = b.dataset.pick; if (id === look()) return; spread(b, id, () => chosen(setLook(id)));
  });
  const chosen = saved => {
    if (!saved) toast("The theme could not be saved, so it may go back next time.");
    $("#sheet").querySelectorAll("[data-pick]").forEach(x => x.setAttribute("aria-pressed", x.dataset.pick === look()));
    $("#sheet").querySelectorAll("[data-own]").forEach(x => x.setAttribute("aria-pressed", x.dataset.own === mine.style));
  };
  $("#own-main").oninput = e => chosen(setOwn({ main: e.target.value }));
  $("#own-back").oninput = e => chosen(setOwn({ back: e.target.value }));
  $("#sheet").querySelectorAll("[data-own]").forEach(b => b.onclick = () => spread(b, "own", () => chosen(setOwn({ style: b.dataset.own }))));
  $("#restore").onchange = async e => {
    const f = e.target.files[0]; if (!f) return; $("#bnote").textContent = "Restoring…";
    try { const text = await f.text(); e.target.value = ""; const { n, at, ids } = await store.restore(text); await connect(); if (at > (saves.get().at || 0) && items.every(x => ids.has(x.id))) saves.set({ at }); close(); toast(`Restored ${n} CD${n === 1 ? "" : "s"}`); } catch (x) { $("#bnote").textContent = x.friendly || "That did not work. Please try again."; }
  };
  const btn = $("#save"), lastSaved = () => {
    const { at } = saves.get(), n = unsaved().length, days = at && Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY), p = $("#lastsave"); if (!p) return;
    p.hidden = !at; if (at) p.textContent = `Last backup: ${days < 1 ? "today" : days === 1 ? "yesterday" : days + " days ago"}. ${n ? `${n} CD${n === 1 ? "" : "s"} added since then.` : "Every CD you added is in it."}`;
  }; lastSaved();
  try {
    const save = await backupFile(); if (!btn.isConnected) return; btn.disabled = false; btn.textContent = "Save a backup";
    btn.onclick = async () => { try { if (await save()) lastSaved(); } catch { $("#bnote").textContent = "The backup could not be saved. Please try again."; } };
  } catch { if (btn.isConnected) btn.textContent = "The backup could not be made"; }
}

// ---------- swiping sideways ----------
// The page follows the finger; the tab beside it opens when it is let go far enough or fast enough.
// "beside" gives the next tab (1) or the one before (-1), and nothing at the ends; "go" opens it, coming from that side.
function swiping(area, page, beside, go) {
  let from = null, way = "", dx = 0; const to = x => beside(x < 0 ? 1 : -1);
  const end = done => {
    if (!from || way !== "side") return from = null;
    const next = to(dx), quick = Date.now() - from.at < 300 && Math.abs(dx) > 30, p = page(), was = dx; from = null; p.style.transform = "";
    if (done && next && (quick || Math.abs(was) > area.clientWidth * .25)) return go(next, was < 0 ? 1 : -1);
    if (!still()) p.animate([{ transform: `translateX(${was}px)` }, { transform: "none" }], { duration: 220, easing: "ease-out" });
  };
  area.addEventListener("touchstart", e => {
    if (e.touches.length > 1) return end(false);
    const t = e.touches[0]; from = { x: t.clientX, y: t.clientY, at: Date.now() }; way = ""; dx = 0;
    for (const k of ["touchend", "touchcancel"]) e.target.addEventListener(k, () => { if (!e.target.isConnected) end(false); }, { once: true });   // redrawn under the finger: the area no longer hears it
  }, { passive: true });
  area.addEventListener("touchmove", e => {
    if (!from || $("#hold")) return from = null; const x = e.touches[0].clientX - from.x, y = e.touches[0].clientY - from.y;
    if (!way) { if (Math.hypot(x, y) < 8) return; way = Math.abs(x) > Math.abs(y) * 1.2 && e.cancelable && !$("#pull.held") ? "side" : "scroll"; }
    if (way !== "side") return;
    e.preventDefault(); dx = to(x) ? x : x / 4; page().style.transform = `translateX(${dx}px)`;   // it pulls back at the first and last tab
  }, { passive: false });
  area.addEventListener("touchend", () => end(true)); area.addEventListener("touchcancel", () => end(false));
}
const slideIn = (el, side) => { if (side && !still()) el.animate([{ transform: `translateX(${side * 70}%)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" }); };

// ---------- little animations ----------
const removed = new Map();   // when a CD was taken off the shelf, to know an Undo from a new CD
// A CD leaves the shelf, or comes back: it shrinks away or pops in, and the others glide to their new places.
// "change" draws the new shelf at once; only the pictures are still on their way, so nothing has to wait for them.
function reshelve(id, change, back) {
  if (still() || tab === "for" || !$("#shade").hidden || document.hidden) return change();
  const grid = $("#grid"), cards = () => [...grid.querySelectorAll(".cd[data-i]")].map(el => [shown[el.dataset.i]?.id, el]), seen = r => r.width && r.bottom > -60 && r.top < innerHeight + 60;
  const before = new Map(cards().map(([k, el]) => [k, el.getBoundingClientRect()])), mine = !back && cards().find(([k]) => k === id)?.[1], r = mine && before.get(id), ghost = r && seen(r) && !mine.hidden && mine.cloneNode(true);
  change(); const piled = $("#scroll").classList.contains("piled"), all = cards(), it = all.find(([k]) => k === id)?.[1];
  if (ghost) {
    ghost.classList.add("gone"); ghost.classList.remove("held", "front", "press"); ghost.removeAttribute("data-i"); ghost.setAttribute("aria-hidden", "true"); ghost.tabIndex = -1;
    ghost.style.cssText += `;left:0;top:0;transform:none;width:${r.width}px;height:${r.height}px`; grid.append(ghost); const at = ghost.getBoundingClientRect(); ghost.style.left = r.left - at.left + "px"; ghost.style.top = r.top - at.top + "px";
    ghost.animate([{ scale: "1", rotate: "0deg", opacity: 1 }, { scale: "1.06", rotate: "-2deg", opacity: 1, offset: .25 }, { scale: ".15", rotate: "14deg", opacity: 0 }], { duration: 340, easing: "ease-in", fill: "forwards" }).finished.then(() => ghost.remove()).catch(() => {});
  }
  if (back && it) {
    piled ? deck.go(+it.dataset.i) : it.scrollIntoView({ block: "nearest" });
    it.animate([{ scale: "0", rotate: "-10deg", opacity: 0 }, { scale: "1.1", rotate: "2deg", opacity: 1, offset: .6 }, { scale: ".97", offset: .8 }, { scale: "1", rotate: "0deg", opacity: 1 }], { duration: 420, delay: 140, easing: "ease-out", fill: "backwards" });
  }
  if (piled) { const f = !back && grid.querySelector(".cd.front"); if (ghost && f) f.animate([{ scale: ".88", opacity: .4 }, { scale: "1", opacity: 1 }], { duration: 320, delay: 120, easing: "ease-out", fill: "backwards" }); return; }
  const moves = all.map(([k, el]) => [el, before.get(k), k !== id && el.getBoundingClientRect()]).filter(([, a, b]) => a && b && (seen(a) || seen(b)) && (Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1));
  for (const [el, a, b] of moves) el.animate([{ translate: `${a.left - b.left}px ${a.top - b.top}px` }, { translate: "0 0" }], { duration: 380, delay: back ? 0 : 130, easing: "cubic-bezier(.3,.8,.3,1)", fill: "backwards" });
}
// Covers glide to their new places after sorting, filtering or another way to show them. Under a sheet they wait: "places0" keeps
// where they were at first, and they set off when the sheet goes away.
let places0 = null;
const spots = () => new Map([...$("#grid").querySelectorAll(".cd[data-i]:not([hidden])")].map(el => [shown[el.dataset.i]?.id, [el, (el.querySelector(".art,.print") || el).getBoundingClientRect()]]));
function glide(change) {
  if (still() || !ready || tab === "for" || document.hidden) { places0 = null; return change(); }
  places0 ??= { tab, at: spots() }; change(); if ($("#shade").hidden) setOff();
}
function setOff() {
  const was = places0; places0 = null; if (!was || was.tab !== tab || still()) return;
  const H = innerHeight, on = p => p.width && p.bottom > -40 && p.top < H + 40, piled = $("#scroll").classList.contains("piled"), todo = []; let n = 0;
  for (const [id, [el, p]] of spots()) {
    const a = was.at.get(id)?.[1]; if (arrived.has(id) || !on(p) && !(a && on(a))) continue; if (todo.length > 70) break;
    if (!a) { todo.push([el, { scale: ".7", opacity: 0 }]); continue; }
    const k = piled ? 1 : Math.max(.4, Math.min(2.2, a.width / p.width)), e = el.getBoundingClientRect(), mid = [e.left + e.width / 2, e.top + e.height / 2], far = (from, to, c) => from - c - (to - c) * k;
    const x = far(a.left + a.width / 2, p.left + p.width / 2, mid[0]), y = Math.max(-H, Math.min(H, far(a.top + a.height / 2, p.top + p.height / 2, mid[1])));
    if (Math.abs(x) + Math.abs(y) > 2 || Math.abs(k - 1) > .03) todo.push([el, { translate: `${x}px ${y}px`, ...(piled ? {} : { scale: String(k) }), ...(Math.abs(k - 1) > .03 ? { opacity: .25 } : {}) }]);
  }
  for (const [el, from] of todo) el.animate([from, {}], { duration: 460, delay: Math.min(n++, 12) * 14, easing: "cubic-bezier(.3,.8,.25,1)", fill: "backwards" });
}
// The number of CDs rolls up or down to the new one, once it can be seen. Each list remembers the number that was seen last.
const counted = {}; let toRoll = null;
function rollCount(n, plain) { toRoll = plain ? { tab, n } : null; if ($("#shade").hidden) roll(); }
function roll() {
  const r = toRoll; toRoll = null; if (!r || r.tab !== tab) return; const was = counted[tab]; counted[tab] = r.n; if (was === undefined || was === r.n || !was || !r.n || still() || document.hidden) return;
  const note = $("#note"), text = note.textContent, rest = text.slice(String(r.n).length), up = r.n > was ? 1 : -1, o = { duration: 420, delay: 120, easing: "cubic-bezier(.3,.8,.3,1)", fill: "both" }; if (!text.startsWith(r.n + " CD")) return;
  note.innerHTML = `<span class="count"><span>${r.n}</span><span class="was" aria-hidden="true">${was}</span></span>${esc(rest)}`; const [now, old] = note.firstElementChild.children;
  old.animate([{ translate: "0 0" }, { translate: `0 ${up * -100}%` }], o); now.animate([{ translate: `0 ${up * 100}%` }, { translate: "0 0" }], o).finished.catch(() => {}).then(() => { if (now.isConnected) note.textContent = text; });
}
// Covers from a search or a suggestion fade in the first time they are there. Nothing hides them before that, so none can stay invisible.
const seenPics = new Set();
document.addEventListener("load", e => { const i = e.target; if (i.tagName !== "IMG" || seenPics.has(i.src) || !i.closest("#res,#web,#picks,#hit")) return; seenPics.add(i.src); if (!still()) i.animate([{ opacity: 0, scale: "1.05" }, { opacity: 1, scale: "1" }], { duration: 320, easing: "ease-out" }); }, true);
// the highlight glides from one tab to the other
function slideTab(a, b) {
  const nav = b.parentElement, old = nav.querySelector(".slip"), from = old ? old.getBoundingClientRect().left - nav.getBoundingClientRect().left : a.offsetLeft; old?.remove(); if (still()) return nav.classList.remove("sliding");
  const el = document.createElement("i"); el.className = "slip"; el.setAttribute("aria-hidden", "true"); el.style.cssText = `left:${b.offsetLeft}px;top:${b.offsetTop}px;width:${b.offsetWidth}px;height:${b.offsetHeight}px`; nav.prepend(el); nav.classList.add("sliding");
  el.animate([{ transform: `translateX(${from - b.offsetLeft}px)` }, { transform: `translateX(${(b.offsetLeft - from) * .04}px)`, offset: .72 }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.3,.7,.3,1)" }).finished.catch(() => {}).then(() => { if (el.isConnected) { el.remove(); nav.classList.remove("sliding"); } });
}
// A new theme spreads out as a circle from where it was tapped. A phone that cannot show two looks at once gets a wash of its background instead.
function spread(from, id, change) {
  if (still() || document.hidden) return change();
  const r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 30), far = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))), clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`], o = { duration: 480, easing: "cubic-bezier(.4,.1,.4,1)" };
  if (document.startViewTransition) {
    const v = document.startViewTransition(change); v.finished.catch(() => {});
    return v.ready.then(() => document.documentElement.animate({ clipPath }, { ...o, pseudoElement: "::view-transition-new(root)" })).catch(() => {});
  }
  document.querySelectorAll(".wash").forEach(e => e.remove()); const w = document.createElement("div"); w.className = "wash"; w.dataset.look = id; if (id === "own") w.style.background = mine.back; $("#app").append(w); w.animate({ clipPath }, { ...o, duration: 300, fill: "backwards" });
  setTimeout(() => { change(); w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "forwards" }); setTimeout(() => w.remove(), 240); }, 300);
}
const arrived = new Map();   // CDs just put on a list, waiting to drop into their spot; true for one that was on the wishlist
let landing;
// plays once the shelf can be seen, so after the sheet is closed or the right tab is opened
function land() {
  clearTimeout(landing); if (!arrived.size) return;
  landing = setTimeout(() => {
    if (!$("#shade").hidden || $("#hold") || tab === "for") return;
    for (const id of arrived.keys()) if (!items.some(x => x.id === id)) arrived.delete(id);
    const now = shown.map((c, i) => [c, i]).filter(([c]) => arrived.has(c.id)); if (!now.length) return;
    now.forEach(([c, i], n) => {
      const got = arrived.get(c.id), el = $(`.cd[data-i="${i}"]`); arrived.delete(c.id); if (still() || n > 5) return;
      if (!n) $("#scroll").classList.contains("piled") ? deck.go(i) : el.scrollIntoView({ block: "nearest" });
      const delay = n * 110, flash = document.createElement("span"); flash.className = "flash"; el.append(flash); el.classList.add("landing");
      el.animate([
        { translate: "0 -170px", rotate: "-9deg", scale: "1.3", opacity: 0, easing: "cubic-bezier(.5,0,.9,.6)" }, { opacity: 1, offset: .2 },
        { translate: "0 0", rotate: "0deg", scale: "1", opacity: 1, offset: .55, easing: "ease-out" }, { translate: "0 3px", scale: "1.07 .93", offset: .66 }, { translate: "0 -5px", scale: ".98 1.02", offset: .82 }, { translate: "0 0", scale: "1" }], { duration: 620, delay, fill: "backwards" });
      flash.animate([{ opacity: 0, transform: "scale(.7)" }, { opacity: 1, transform: "scale(1)", offset: .25 }, { opacity: 0, transform: "scale(1.5)" }], { duration: 460, delay: delay + 330, fill: "both" }).finished.then(() => { flash.remove(); el.classList.remove("landing"); }).catch(() => {});
      if (got) setTimeout(() => { if (el.isConnected) stars(el); }, delay + 330);
    });
  }, 90);
}
// A burst of stars for a CD you wanted and now have. All of them are drawn on one canvas from ready-made pictures:
// a separate masked and shadowed element for each star was too much work for a phone. It goes by the clock, so a missed frame never slows it.
function stars(el) {
  const r = (el.querySelector(".art") || el).getBoundingClientRect(), at = $("#app").getBoundingClientRect(), SIZE = 440, LONG = 750, k = Math.min(2, devicePixelRatio || 1), probe = document.createElement("i"), c = document.createElement("canvas"), g = c.getContext("2d");
  $("#app").append(probe); const color = v => { probe.style.color = v; return getComputedStyle(probe).color; };
  const looks = (simple() ? ["var(--hot)", "var(--dim)", "var(--line)"] : ["var(--hot)", "#fff", "#ffe14d", "#7fe7ff", "#c9a2ff"]).map(v => {
    const one = document.createElement("canvas"), d = one.getContext("2d"), n = one.width = one.height = 36 * k, m = n / 2, e = n * .46, q = n * .055;
    d.beginPath(); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2, u = t + Math.PI / 4; d.lineTo(m + Math.cos(t) * e, m + Math.sin(t) * e); d.quadraticCurveTo(m + Math.cos(u) * q, m + Math.sin(u) * q, m + Math.cos(t + Math.PI / 2) * e, m + Math.sin(t + Math.PI / 2) * e); }
    d.closePath(); d.fillStyle = color(v); d.fill(); d.lineWidth = k * .6; d.strokeStyle = "#0004"; d.stroke(); return one;
  });
  probe.remove(); c.className = "stars"; c.setAttribute("aria-hidden", "true"); c.width = c.height = SIZE * k;
  c.style.cssText = `width:${SIZE}px;height:${SIZE}px;left:${r.left - at.left + r.width / 2 - SIZE / 2}px;top:${r.top - at.top + r.height / 2 - SIZE / 2}px`;
  const all = Array.from({ length: 24 }, (x, i) => { const a = (i + Math.random() * .8) / 24 * Math.PI * 2, far = 80 + Math.random() * 115; return { x: Math.cos(a) * far, y: Math.sin(a) * far, size: 13 + Math.random() * 21, turn: Math.random() * 3 - 1.5, look: looks[i % looks.length] }; });
  let from; $("#app").append(c);
  requestAnimationFrame(function step(now) {
    from ??= now; const t = (now - from) / LONG; if (t >= 1 || !c.isConnected) return c.remove();
    const out = 1 - (1 - t) ** 4, size = Math.min(1, t * 6) * (t > .55 ? 1 - ((t - .55) / .45) ** 2 : 1);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    for (const s of all) { const w = s.size * size * k, a = s.turn * out; g.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), (SIZE / 2 + s.x * out) * k, (SIZE / 2 + s.y * out + 26 * t * t) * k); g.drawImage(s.look, -w / 2, -w / 2, w, w); }
    requestAnimationFrame(step);
  });
}
// A rainbow glint slides over the disc once the lid is out of the way. Only moved and faded, never redrawn, so that it stays smooth on a phone.
function glint(tray, on) {
  tray.querySelector(".holo")?.remove(); if (!on || still()) return;
  const h = document.createElement("span"), rays = document.createElement("i"), band = document.createElement("i"), time = { duration: 1150, delay: 330, fill: "both" };
  h.className = "holo"; rays.className = "rays"; band.className = "band"; h.append(rays, band); tray.append(h);
  rays.animate([{ transform: "rotate(-70deg)", opacity: 0 }, { opacity: 1, offset: .35 }, { opacity: .8, offset: .65 }, { transform: "rotate(75deg)", opacity: 0 }], { ...time, easing: "ease-in-out" });
  band.animate([{ transform: "translateX(-115%) rotate(20deg)" }, { transform: "translateX(115%) rotate(20deg)" }], { ...time, easing: "cubic-bezier(.4,.1,.4,1)" }).finished.then(() => h.remove()).catch(() => {});
}
// buttons press in under the finger, bounce back, and the glossy ones catch the light; the tap itself is never delayed
{
  let down = null; const SOFT = ".big,.alt,.pill,.plus,.link,.no,nav button,.seg button,.jump button,.looks button,#toast button";
  const up = tapped => {
    if (!down) return; const b = down; down = null; b.classList.remove("press"); if (still() || !b.isConnected) return;
    b.animate(tapped ? [{ transform: "scale(.92)" }, { transform: "scale(1.06,1.03)", offset: .4 }, { transform: "scale(.985)", offset: .7 }, { transform: "none" }] : [{ transform: "scale(.92)" }, { transform: "none" }], { duration: tapped ? 380 : 140, easing: "ease-out" });
    if (tapped && !simple() && b.matches(".big,.alt,.pill,.plus,nav button,.seg button,.jump button")) b.animate([{ transform: "translateX(-110%)" }, { transform: "translateX(110%)" }], { duration: 480, easing: "ease-out", pseudoElement: "::after" });
  };
  document.addEventListener("pointerdown", e => { up(false); const b = e.target.closest?.(SOFT); if (b && !b.disabled) { down = b; b.classList.add("press"); } });
  document.addEventListener("pointerup", () => up(true)); document.addEventListener("pointercancel", () => up(false));
}

// ---------- main screen ----------
let shown = [], lastSeen = "", frontId = null;
// A spine is printed in the colours of its cover: the paper in the one there is most of, stripes in two others, and a small piece of the
// cover itself. Worked out once for each picture, a few at a time.
const spineInks = new Map();
const rgb = c => `rgb(${c.map(Math.round).join(" ")})`, blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const bright = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, differ = (a, b) => { const [x, y] = [bright(a), bright(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// list: [colour, how much of it]. The title is black or white, whichever reads best; the artist may take a colour of the cover if that can be read too
function printed(list) {
  const vivid = c => Math.max(...c) - Math.min(...c), all = list.reduce((t, x) => t + x[1], 0), top = l => l.sort((a, b) => b[1] - a[1])[0]?.[0];
  let paper = top([...list]); const others = [paper], next = score => { const c = top(list.filter(x => x[1] > all * .004 && others.every(o => apart(o, x[0]) > 70)).map(x => [x[0], score(x)])); if (c) others.push(c); return c; };
  const two = next(([c, n]) => Math.sqrt(n) * (40 + vivid(c))) || blend(paper, bright(paper) > .4 ? [0, 0, 0] : [255, 255, 255], .4), three = next(([c, n]) => Math.sqrt(n) * (15 + vivid(c))) || blend(paper, two, .5);
  const word = differ([255, 255, 255], paper) >= differ([20, 18, 24], paper) ? [255, 255, 255] : [20, 18, 24];
  for (let i = 0; i < 10 && differ(word, paper) < 6; i++) paper = blend(paper, word[0] > 99 ? [0, 0, 0] : [255, 255, 255], .1);   // a middling colour goes a little darker or lighter
  const by = [two, three].find(c => differ(c, paper) >= 5) || blend(word, paper, .12);
  return { paper: rgb(paper), two: rgb(two), three: rgb(three), word: rgb(word), by: rgb(by) };
}
function spineOf(pic) {
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = c.height = 40; g.drawImage(pic, 0, 0, 40, 40);
  const px = g.getImageData(0, 0, 40, 40).data, bins = new Map();
  for (let i = 0; i < px.length; i += 4) { const k = (px[i] >> 5) << 6 | (px[i + 1] >> 5) << 3 | px[i + 2] >> 5, b = bins.get(k) || [0, 0, 0, 0]; b[0] += px[i]; b[1] += px[i + 1]; b[2] += px[i + 2]; b[3]++; bins.set(k, b); }
  c.width = c.height = 96; g.imageSmoothingQuality = "high"; g.drawImage(pic, 0, 0, 96, 96);
  return { ...printed([...bins.values()].map(([r, g, b, n]) => [[r / n, g / n, b / n], n])), pic: `url(${c.toDataURL("image/jpeg", .8)})` };
}
async function paintSpines() {
  const all = [...document.querySelectorAll("#grid .spine")].map((el, i) => [el, shown[i], cover(shown[i])]), dress = (el, k) => { const v = spineInks.get(k); for (const n in v) el.style.setProperty("--" + n, v[n]); el.classList.toggle("bare", !v.pic); };
  const late = all.filter(([el, cd, src]) => { const k = src || cd.id; if (!src && !spineInks.has(k)) spineInks.set(k, printed(INKS[inkOf(cd) % 8].map((c, i) => [[1, 3, 5].map(n => parseInt(c.slice(n, n + 2), 16)), 9 - i * 3]))); if (spineInks.has(k)) dress(el, k); return !spineInks.has(k); });
  for (let i = 0; i < late.length; i += 6) {
    if (!late[i][0].isConnected) return;   // drawn again meanwhile
    await Promise.all(late.slice(i, i + 6).map(async ([el, cd, src]) => { try { const pic = new Image(); pic.src = src; await pic.decode(); const t = colors(pic); if (t) tints.set(src, t); spineInks.set(src, spineOf(pic)); dress(el, src); } catch {} }));
  }
}
// what the lists are sorted by. Only CDs you own have stars, so the wishlist does not offer that; it comes back on the collection
let sorted = "new"; try { const s = localStorage.getItem("cd-shelf-sort"); if (["artist", "title", "stars"].includes(s)) sorted = s; } catch {} const byStars = $("#sort [value=stars]");
function order() {
  const s = $("#sort"); if (tab === "want") byStars.remove(); else if (!byStars.isConnected) s.append(byStars);
  return s.value = tab === "want" && sorted === "stars" ? "new" : sorted;
}
const starred = n => `${n} star${n === 1 ? "" : "s"}`, few = c => c.stars ? `<span class="few" aria-hidden="true">${"★".repeat(c.stars)}</span>` : "";
function draw() {
  $("#title").textContent = { own: "Collection", want: "Wishlist", for: "For you" }[tab];
  const picks = tab === "for"; $("#tools").hidden = $("#grid").hidden = picks; $("#picks").hidden = $("#kinds").hidden = !picks; $("#quick").hidden = picks; if (picks) $("#chosen").hidden = true; if (!picks) $("#pull").style.height = 0;
  const lit = $("nav [aria-pressed=true]"), next = $(`nav [data-tab=${tab}]`); if (lit !== next) { document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-pressed", b === next)); slideTab(lit, next); }
  if (!ready) return;
  showPlaying();
  if (picks) return drawPicks();
  const mine = items.filter(x => x.status === tab), chosen = tab === "own" ? filters(mine) : [], q = norm($("#find").value), sort = order();
  const place = deck.front(); if ($("#grid .deck")) frontId = shown[place]?.id;
  // a song only counts from the beginning of a word, and not for what was tapped in Stats, which is a genre, an artist or a decade
  const said = visit === null ? plainWords(q) : "", bySong = new Map(), hasSong = x => { if (said.length < (/[a-z0-9]/.test(said) ? 3 : 1)) return false; const s = (discsOf(x) || []).flat().find(s => (" " + plainWords(s[0])).includes(" " + said)); if (s) bySong.set(x.id, s[0]); return !!s; };
  // what was tapped in Stats shows just the CDs that were counted there: Pop is not K-pop
  const exact = visit === null ? [] : mine.filter(x => norm(x.artist) === q || genres(x).some(g => norm(g) === q));
  shown = (exact.length ? exact : [...mine])
    .filter(x => chosen.every(f => f[2](x)))
    .filter(x => norm(x.title + " " + x.artist + " " + x.genre + " " + genres(x).join(" ") + (+x.year ? ` ${x.year} ${Math.floor(x.year / 10) * 10}s` : "")).includes(q) || hasSong(x));
  if (sort === "new" || sort === "stars") shown.sort((a, b) => (b.added || 0) - (a.added || 0));
  else shown.sort((a, b) => norm(a[sort]).localeCompare(norm(b[sort])) || (sort === "artist" ? (+a.year || 9999) - (+b.year || 9999) || norm(a.title).localeCompare(norm(b.title)) : 0));   // the CDs of one artist from the oldest to the newest
  if (sort === "stars") shown.sort((a, b) => (b.stars || 0) - (a.stars || 0));   // the newest first among equals
  if (tab === "want") shown.sort((a, b) => !!b.top - !!a.top);   // most wanted first
  $("#filter").hidden = tab !== "own" || !mine.length; const count = $("#filter b"); count.hidden = !chosen.length; count.textContent = chosen.length; $("#filter").setAttribute("aria-label", chosen.length ? `Filters, ${chosen.length} on` : "Filters");
  $("#chosen").hidden = !chosen.length; $("#chosen").innerHTML = chosen.map(([k, name]) => `<button data-k="${k}" aria-label="Remove the filter ${esc(name)}">${esc(name)} ×</button>`).join("") + (chosen.length > 1 ? `<button class="all">Clear all</button>` : "");
  $("#quick").innerHTML = !mine.length ? "" : tab === "own" ? visit !== null && visit === $("#find").value ? `<button class="alt" id="stats">‹ Back to stats</button>` : `<button class="alt" id="pick">Pick a CD for me</button><button class="alt" id="stats">Stats</button>` : `<button class="alt" id="share">Share wishlist</button>`;
  const n = $("#note"); n.hidden = false;
  n.textContent = !mine.length ? (tab === "own" ? "No CDs here yet. Tap + to add one you own, or restore a backup in Settings." : "Nothing on your wishlist. Tap + to add a CD you want.")
    : !shown.length ? chosen.length ? q ? "None of your CDs match that search and these filters." : "None of your CDs fit these filters." : "None of your CDs match that search."
    : (shown.length < mine.length ? shown.length + " of " : "") + mine.length + (mine.length === 1 ? " CD" : " CDs") + (bySong.size ? bySong.size === 1 ? `. “${[...bySong.values()][0]}” is on ${shown.length === 1 ? "this one" : shown.find(c => bySong.has(c.id)).title}` : `, ${bySong.size} found by a song` : "");
  rollCount(mine.length, !q && !chosen.length);
  // the wishlist is always a grid; a search that finds nothing needs no shelf
  const view = tab === "own" && shown.length ? shelfLook.view : "grid", grid = $("#grid"), spine = view === "rack" || view === "tower", piled = view === "bin" || view === "flow";
  const seen = [sort, q, JSON.stringify(only)].join("|"), keep = seen === lastSeen ? frontId : null; lastSeen = seen;   // the same CD stays in front, unless you search or sort
  grid.className = view; grid.dataset.size = tab === "own" ? shelfLook.sizes[view] ?? 1 : 1; $("#scroll").classList.toggle("piled", piled);
  const each = shown.map((c, i) => `<button class="cd${spine ? ` spine v${inkOf(c) % 3}` : ""}" data-i="${i}" aria-label="${esc(c.title)} by ${esc(c.artist)}${tab === "want" && c.top ? ", most wanted" : ""}${tab === "own" && c.stars ? `, ${starred(c.stars)}` : ""}">${spine ? `<span class="print"></span>` : piled ? now(c) : art(c)}${tab === "want" && c.top ? `<em aria-hidden="true">★</em>` : ""}${piled ? "" : `${spine ? `<span class="line">` : ""}<b>${esc(c.title)}</b>${bySong.has(c.id) && !spine ? `<i class="hit">♪ ${esc(bySong.get(c.id))}</i>` : `<i>${esc(c.artist)}</i>`}${spine ? "</span>" : ""}`}${view === "list" ? `<u>${esc(c.year || "")}${few(c)}</u>` : view === "grid" && tab === "own" && sort === "stars" ? few(c) : ""}</button>`).join("");
  if (piled) {
    grid.innerHTML = deck.html(view, each, shown.map((c, i) => `<b>${esc(c.title)}</b>${esc(c.artist)}<small>${c.stars ? "★".repeat(c.stars) + " · " : ""}${i + 1} of ${shown.length}</small>`)); const at = shown.findIndex(c => c.id === keep); deck.start(grid, view, at < 0 && keep ? Math.min(place, shown.length - 1) : at);   // when the front one was removed, the next one takes its place
  } else grid.innerHTML = each;
  if (spine) paintSpines();
  if (iphone && !installed) { n.textContent = "First put this app on your Home Screen: tap Share, then Add to Home Screen. Open it from there before you add CDs."; n.hidden = false; }
  land();
}
// ---------- suggestions ----------
let picked = [], kind = "gap";   // the tab that is open: "gap" for artists you own, "new" for new artists
const names = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l.at(-1);
function drawPicks() {
  const own = kept().filter(x => x.status === "own"), no = items.filter(x => x.status === "no");
  const mineBy = a => own.filter(x => norm(x.artist) === norm(a) || music.flat(a) !== "" && music.flat(x.artist) === music.flat(a));   // also with another kind of apostrophe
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
const PULL = 64, OPEN = 58;   // how far to pull, and how tall the space for the circle stays while it turns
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
$("#kinds").onclick = e => { const b = e.target.closest("button"); if (!b || b.dataset.kind === kind) return; keepPlace(); kind = b.dataset.kind; spinUntil = 0; draw(); toPlace(); if (ready) { covers(); findMore(); } };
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
const UNDO = 5000;   // how long a message, and its Undo button, stays
const TOAST_ICON = { Undo: "M8 4L3.5 8.5 8 13M4 8.5h8.5a5 5 0 0 1 0 10H9", Refresh: "M18 11a7 7 0 1 1-2.1-5M18 3v4.5h-4.5", "Back up": "M11 3v11M6.5 9.5L11 14l4.5-4.5M4 18.5h14" };
// act: what the button does. time 0 leaves the message until it is answered; notice marks one that the app shows by itself, and
// over is called when its time has run out
function toast(text, act, { label = "Undo", time = UNDO, notice = "", over, later } = {}) {
  const t = $("#toast"), b = $("#toast .big"), bar = $("#toast i"), x = $("#toast .later"); t.firstElementChild.textContent = text; b.hidden = !act; x.hidden = !later; t.dataset.notice = notice;
  b.innerHTML = `<svg width="20" height="20" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${TOAST_ICON[label]}"/></svg>${label}`;
  clearTimeout(toastTimer); bar.getAnimations().forEach(a => a.cancel()); const hide = () => { t.hidden = true; }; b.onclick = () => { hide(); act?.(); }; x.onclick = () => { hide(); later(); };
  t.classList.toggle("timed", !!(act && time)); b.onpointerdown = b.onpointerup = b.onpointercancel = b.onpointerleave = null;
  askGone(); t.hidden = false; if (!time) return; if (!act) return toastTimer = setTimeout(hide, time);
  // The bar is the clock itself, so it is empty at the very moment that the button goes away. It waits while a finger is on the button.
  const left = bar.animate([{ transform: "none" }, { transform: "scaleX(0)" }], { duration: time, easing: still() ? "steps(5)" : "linear", fill: "forwards" }); left.onfinish = () => { hide(); over?.(); };
  b.onpointerdown = () => left.pause(); b.onpointerup = b.onpointercancel = b.onpointerleave = () => { if (left.playState === "paused") left.play(); };
}
// ---------- messages that the app shows by itself: a new version, and a reminder to save a backup ----------
let fresh = false, putOff = false, sharing = false, finger = false;   // fresh: a new version is ready and shows after a reload
const DAY = 864e5, saves = (() => {   // when the last backup was made, and when the reminder was last shown
  const read = () => { try { return JSON.parse(localStorage.getItem("cd-shelf-backup")) || {}; } catch { return {}; } };
  return { get: read, set: change => { try { localStorage.setItem("cd-shelf-backup", JSON.stringify({ ...read(), ...change })); } catch {} } };
})();
const unsaved = () => { const { at = 0 } = saves.get(); return kept().filter(x => (x.added || 0) > at); };
// Three new CDs, or any that has waited for a week; then at most once a week, so that it stays a gentle reminder
function backupDue() {
  if (!ready || iphone && !installed) return false; const l = unsaved(), { shown = 0 } = saves.get();
  return l.length > 0 && Date.now() - shown > 7 * DAY && (l.length >= 3 || l.some(x => Date.now() - x.added > 7 * DAY));
}
// a backup file, made ready beforehand: the phone only opens its save menu straight after a tap
async function backupFile() {
  const at = Date.now(), text = await store.backup();
  // gives true when it was saved, and false when the save menu was closed
  return async () => {
    const file = new File([text()], `cd-shelf-backup-${new Date().toLocaleDateString("en-CA")}.json`, { type: "application/json" });
    if (iphone && navigator.canShare?.({ files: [file] })) {
      sharing = true; try { await navigator.share({ files: [file] }); } catch (x) { if (x.name === "AbortError") return false; throw x; } finally { sharing = false; }
    } else { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    saves.set({ at }); return true;
  };
}
const calm = () => ready && !document.hidden && !sheet && !sharing && !finger && $("#shade").hidden && !$("#hold") && $("#toast").hidden && $("#ask").hidden && !$(".leaving");
const quiet = () => { askGone(); const t = $("#toast"); if (t.dataset.notice && !t.hidden) { $("#toast i").getAnimations().forEach(a => a.cancel()); t.hidden = true; } };   // out of the way of a sheet; it comes back afterwards
let making = false;
async function remind() {
  if (making || !calm() || askStars()) return;
  if (fresh && !putOff) return toast("A new version is ready", renew, { label: "Refresh", time: 0, notice: "update", later: () => { putOff = true; } });
  if (!backupDue()) return;
  making = true;
  try {
    const save = await backupFile(), n = unsaved().length, had = saves.get().at; if (!calm() || !n) return;
    toast(had ? `${n} new CD${n === 1 ? "" : "s"} since your last backup` : `Your ${n === 1 ? "CD is" : n + " CDs are"} saved only on this phone`, async () => {
      try { if (await save()) toast("Backup saved"); else saves.set({ shown: Date.now() }); } catch { toast("The backup could not be saved. You can try again in Settings."); saves.set({ shown: Date.now() }); }
    }, { label: "Back up", time: 10000, notice: "backup", over: () => saves.set({ shown: Date.now() }) });
  } catch {} finally { making = false; }
}
setInterval(remind, 1500);
for (const [k, v] of [["touchstart", true], ["touchend", false], ["touchcancel", false]]) document.addEventListener(k, e => { finger = v || e.touches.length > 0; }, { capture: true, passive: true });

// The outline that shows where the keyboard is appears only once someone moves around with a keyboard, and goes at the next touch.
addEventListener("keydown", e => { if (e.key === "Tab" || e.key.startsWith("Arrow")) document.documentElement.dataset.keys = ""; }, true);
addEventListener("pointerdown", () => { delete document.documentElement.dataset.keys; }, true);
// Buttons react to the finger itself, not to the tap that an iPhone makes of it afterwards. The iPhone leaves that tap out when a pull or a
// swipe took hold of a tiny move, and also while something else to tap is just appearing, such as the rows of Artists in Stats:
// the button lights up and nothing happens. So a touch that ends about where it began is the tap.
{
  let tap = null, rolled = 0; document.addEventListener("scroll", () => { rolled = Date.now(); if (tap) tap.rolled = true; }, { capture: true, passive: true });
  document.addEventListener("touchstart", e => { const t = e.touches[0], el = e.touches.length === 1 && e.target.closest("button,a,label"); tap = el ? { el, x: t.clientX, y: t.clientY, at: Date.now(), taken: el.matches("button"), rolled: Date.now() - rolled < 120 } : null; }, { passive: true });
  document.addEventListener("touchmove", e => { if (!tap) return; const t = e.touches[0]; if (Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 14) tap = null; else if (e.defaultPrevented) tap.taken = true; }, { passive: true });
  document.addEventListener("touchcancel", () => { tap = null; });
  document.addEventListener("touchend", e => {
    const t = tap; tap = null; if (!t?.taken || t.rolled || !e.cancelable || e.defaultPrevented || $("#hold") || !t.el.isConnected || t.el.disabled || Date.now() - t.at > (t.el.closest(".cd") ? 400 : 800)) return;
    e.preventDefault(); const f = document.activeElement; if (f !== t.el && f?.matches("input,textarea,select")) f.blur();   // as a tap does: what was typed is kept first
    if (t.el.isConnected) t.el.click();   // the phone makes no tap of its own then, so it never counts twice
  }, { passive: false });
}

// ---------- sheets ----------
let opener = null;
function open(html, fit) {
  quiet(); hopped();
  // a sheet pops up from the bottom, once everything in it is set; the page of a CD does this together with its case
  if ($("#shade").hidden) { opener = document.activeElement; if (sheet?.kind !== "cd" && !still()) queueMicrotask(() => { $("#sheet").animate([{ transform: "translateY(100%)" }, { transform: "none" }], RISE); $("#shade").animate([clear, {}], { duration: 300 }); }); }
  $("#sheet").className = fit ? "fit" : ""; $("#sheet").removeAttribute("style"); $("#sheet").innerHTML = html;
  $("#shade").hidden = false; $("#main").inert = true; $("#sheet").querySelector("[data-close]").onclick = leave;
}
const RISE = { duration: 420, easing: "cubic-bezier(.2,.85,.25,1)" };
// leaving a sheet: it goes back down, from where the finger let go of it
const leave = () => sheet?.kind === "closing" ? undefined : sheet?.leave ? sheet.leave() : sink();
function sink(y = 0) {
  const box = $("#sheet"), shade = $("#shade"), me = { kind: "closing" }, listened = sheet?.kind === "playing"; sheet?.stop?.(); sheet = me; landed(); if (listened) hop(box.querySelector(".turn .disc"), $("#playing .disc")); rise(); setOff();
  if (still()) { box.style.transform = shade.style.background = ""; return close(); }
  const h = box.offsetHeight, o = { duration: Math.max(130, 260 * (1 - y / h)), easing: "ease-in", fill: "forwards" };
  const all = [box.animate([{ transform: `translateY(${y}px)` }, { transform: `translateY(${h}px)` }], o), shade.animate([{}, clear], o)]; shade.style.pointerEvents = "none";
  all[0].finished.catch(() => {}).then(() => { if (sheet === me) close(); box.style.transform = shade.style.background = shade.style.pointerEvents = ""; all.forEach(a => a.cancel()); });
}
// The phone's keyboard covers the bottom of the page without making it smaller: sheets get that much more room to scroll,
// so that the last results can be reached. When it goes away, the page goes back to where it was.
{
  const v = window.visualViewport; let was = 0;
  const fit = () => { const k = Math.max(0, Math.round(innerHeight - v.height)), open = k > 120 ? k : 0; if (open === was) return; document.documentElement.style.setProperty("--keys", open + "px"); if (!open) scrollTo(0, 0); was = open; };
  v?.addEventListener("resize", fit);
  // An iPhone sometimes makes the page's window shorter by the strip around the clock, while the page keeps its height. The page can then slip up
  // under the clock and stay there. Nothing here ever scrolls the page itself, so without a keyboard it is put back, and the app made to fit.
  const app = $("#app"), root = document.documentElement, typing = () => document.activeElement?.matches("textarea,input:not([type=file],[type=color],[type=checkbox])");
  const slipped = () => Math.max(scrollY, root.scrollTop, document.body.scrollTop, app.scrollTop, v?.offsetTop || 0) > 0;
  const suit = () => { if (!v) return; app.style.height = ""; const d = app.offsetHeight - v.height; if (d > 1 && d < 120) app.style.height = Math.floor(v.height) + "px"; };
  const level = () => {
    if (document.hidden || finger || typing() || v && (v.scale !== 1 || innerHeight - v.height > 120) || !slipped()) return;
    scrollTo(0, 0); root.scrollTop = document.body.scrollTop = app.scrollTop = 0;
    suit();
  };
  const again = () => { if (app.style.height) suit(); for (const t of [0, 120, 500]) setTimeout(level, t); };   // the window has another size: measured afresh
  // coming back to the app: one step down and up makes the phone look again at where the page is, also when it reports that nothing is wrong
  const nudge = () => { if (document.hidden || finger || typing() || !iphone) return; root.style.minHeight = "calc(100% + 1px)"; scrollTo(0, 1); requestAnimationFrame(() => { scrollTo(0, 0); root.style.minHeight = ""; again(); }); };
  addEventListener("resize", again); addEventListener("pageshow", again); v?.addEventListener("scroll", () => setTimeout(level, 60)); addEventListener("scroll", () => setTimeout(level, 60), { passive: true });
  for (const k of ["touchend", "touchcancel", "focusout"]) document.addEventListener(k, () => setTimeout(level, 80), { passive: true });
  document.addEventListener("visibilitychange", () => setTimeout(nudge, 150)); setInterval(level, 1000);
}
// pulling a sheet down closes it, unless what is in it can still be scrolled up
{
  const box = $("#sheet"), typing = () => document.activeElement?.matches("textarea,input:not([type=file],[type=color],[type=checkbox])"); let rolled = 0;
  box.addEventListener("scroll", () => { rolled = Date.now(); }, { capture: true, passive: true });
  let from = null, held = false, y = 0, path = [];   // path: where the finger was in the last tenth of a second, for its speed
  const end = done => {
    if (!from) return; const now = performance.now(), last = path.filter(p => now - p[0] < 100), quick = y > 30 && last.length > 1 && (y - last[0][1]) / (now - last[0][0]) > .4; from = null; if (!held) return; held = false;
    if (done && (quick || y > Math.min(150, box.offsetHeight * .25))) return sink(y);
    box.style.transform = $("#shade").style.background = ""; if (!still()) box.animate([{ transform: `translateY(${y}px)` }, { transform: "none" }], { duration: 240, easing: "ease-out" });
  };
  box.addEventListener("touchstart", e => {
    if (e.touches.length > 1) return end(false);
    const t = e.touches[0], body = box.querySelector(".body"); held = false; y = 0; path = [[performance.now(), 0]];
    // Where you search or type, only the top of the sheet pulls it down, so that looking through the results never closes it.
    // Elsewhere it has to be at its top, and not still rolling from the swipe before, or with the keyboard open.
    const grip = e.target.closest(".bar,.body>.seg"), search = sheet?.kind === "add" || sheet?.kind === "form", busy = body?.contains(e.target) && (body.scrollTop > 0 || Date.now() - rolled < 350 || typing());
    from = leaving || sheet?.kind === "closing" || !grip && (search || busy) || e.target.matches("input,textarea") && typing() ? null : { x: t.clientX, y: t.clientY };
    for (const k of ["touchend", "touchcancel"]) e.target.addEventListener(k, () => { if (!e.target.isConnected) end(false); }, { once: true });
  }, { passive: true });
  box.addEventListener("touchmove", e => {
    if (!from) return; const x = e.touches[0].clientX - from.x, d = e.touches[0].clientY - from.y;
    if (!held) {
      if (d > Math.abs(x) && e.cancelable) e.preventDefault();   // from the very first move, or the phone starts scrolling
      if (Math.hypot(x, d) < 8) return; if (d <= Math.abs(x) || !e.cancelable) return from = null; held = true;
    }
    e.preventDefault(); y = Math.max(0, d); path = [...path.slice(-12), [performance.now(), y]]; box.style.transform = `translateY(${y}px)`; $("#shade").style.background = `color-mix(in srgb,var(--p51,#000000a0) ${Math.round(100 - 70 * Math.min(1, y / box.offsetHeight))}%,#0000)`;
  }, { passive: false });
  box.addEventListener("touchend", () => end(true)); box.addEventListener("touchcancel", () => end(false));
}
function close() { $("#player")?.remove();   // stops the music
  landed();
  document.querySelectorAll(".away").forEach(x => x.classList.remove("away")); $("#shade").hidden = true; $("#main").inert = false; sheet = null; rise(); setOff(); roll(); land(); (opener?.isConnected ? opener : $("#add")).focus({ preventScroll: true }); }
const bar = t => `<div class="bar"><h2 id="sh">${t}</h2><button class="link" data-close>Close</button></div>`;
const seg = s => `<div class="seg" role="group" aria-label="Which list"><button type="button" data-st="own" aria-pressed="${s === "own"}">I own it</button><button type="button" data-st="want" aria-pressed="${s === "want"}">I want it</button></div>`;
function bindSeg(after) {
  $("#sheet").querySelectorAll("[data-st]").forEach(b => b.onclick = () => { sheet.status = b.dataset.st; $("#sheet").querySelectorAll("[data-st]").forEach(x => x.setAttribute("aria-pressed", x === b)); after?.(); });
}
// goes to the list a CD was just put on, without a search that could hide it
const showList = to => { if (to !== tab) { keepPlace(); $("#scroll").scrollTop = 0; } tab = to; noFilters(); visit = null; $("#find").value = ""; };
const goal = () => tab === "own" ? "own" : "want";
function addSheet(q = "", status = goal()) {
  sheet = { kind: "add", status, q };
  open(bar("Add a CD") + `<div class="body">${seg(status)}<input id="cat" type="search" placeholder="Album or artist" aria-label="Search the catalogue" value="${esc(q)}"><div class="two"><button class="alt" id="scan">Scan a barcode</button><button class="alt" id="hand">Type it in</button></div><p class="note" id="none" style="margin:0"></p><div id="res" style="display:grid;gap:10px"></div><p class="note" id="webnote" role="status" style="margin:0"></p><div id="web" style="display:grid;gap:10px"></div></div>`);
  const list = () => {
    sheet.q = $("#cat").value; const hits = CATALOG.filter(c => norm(c.title + " " + c.artist + " " + c.genre + " " + genres(c).join(" ")).includes(norm(sheet.q)));
    $("#none").textContent = sheet.q.trim() ? "" : CATALOG.length ? "Search for any album, or pick one of these." : "Search for any album."; $("#none").hidden = !!sheet.q.trim();
    $("#res").innerHTML = hits.map(c => { const has = kept().find(x => same(x, c)); return `<div class="row">${art(c)}<div><b>${esc(c.title)}</b><span>${esc(c.artist)}, ${esc(c.year)}</span></div><button class="pill" data-id="${esc(c.id)}" ${has ? "disabled" : ""} aria-label="Add ${esc(c.title)}">${has ? (has.status === "own" ? "Owned" : "Wanted") : "Add"}</button></div>`; }).join("");
  };
  // results from the internet, asked for once typing pauses
  let found = [], asked = 0, pause;
  const alike = (a, b) => same(a, b) || music.flat(a.title) !== "" && music.flat(a.title) === music.flat(b.title) && music.flat(a.artist) === music.flat(b.artist);   // also with another kind of apostrophe
  const web = () => $("#web").innerHTML = found.map((c, i) => { const has = kept().find(x => alike(x, c)); return `<div class="row"><span class="art">${c.thumb ? `<img src="${esc(c.thumb)}"${c.other ? ` data-other="${esc(c.other)}"` : ""} alt="" loading="lazy">` : ""}</span><div><b>${esc(c.title)}</b><span>${esc([c.artist, c.year].filter(Boolean).join(", "))}</span></div><button class="pill" data-web="${i}" ${has ? "disabled" : ""} aria-label="Add ${esc(c.title)}">${has ? (has.status === "own" ? "Owned" : "Wanted") : "Add"}</button></div>`; }).join("");
  const seek = () => {
    clearTimeout(pause); const q = sheet.q.trim(), me = ++asked; found = []; web(); $("#webnote").textContent = "";
    if (q.length < 3) return;
    $("#webnote").textContent = "Searching for more albums…";
    pause = setTimeout(async () => {
      const here = () => me === asked && sheet?.kind === "add", fresh = l => l.filter(c => !CATALOG.some(x => alike(x, c)));
      let l, bad; try { l = await music.search(q, 20, here); } catch { bad = true; }
      if (!here()) return;
      found = fresh(l || []); web(); $("#webnote").textContent = found.length ? "More albums. Looking for special editions…" : "Looking for special editions…";
      // an edition goes right after its album, or to the top when that is what was typed
      try {
        const extra = fresh(await music.editions(q, here)); if (!here()) return; bad = false;
        for (const c of extra.filter(c => !c.asked)) { const i = found.findIndex(x => x.mbid === c.mbid); if (i >= 0) found.splice(i + 1, 0, c); else if (!found.length) found.push(c); }
        found = [...extra.filter(c => c.asked), ...found];
      } catch { bad ||= !found.length; }
      if (!here()) return;
      $("#webnote").textContent = bad ? "The album search did not work. Check your connection, or type the CD in yourself." : found.length ? "More albums" : $("#res").children.length ? "" : "No album matches that. You can type it in yourself.";
      web();
    }, 700);
  };
  $("#web").onclick = async e => {
    const b = e.target.closest("[data-web]"); if (!b || b.disabled || !ready) return;
    const { thumb, other, asked: typed, ...c } = found[b.dataset.web], st = sheet.status; b.disabled = true; b.textContent = "Adding…";
    let more = {}; try { more = await (c.release ? music.version(c) : music.album(c)) || {}; } catch {}
    const cd = { ...c, ...more, year: c.year || more.year || "", genre: more.genres?.[0] || "", id: "own-" + (c.release || c.mbid),   // an edition can be owned beside the album itself
      status: st, added: Date.now() };
    try { await put(cd); if (b.isConnected) b.textContent = st === "own" ? "Owned" : "Wanted"; toast(more.tracks ? `Added ${cd.title}` : `Added ${cd.title}, without its songs`, () => drop(cd).then(() => sheet?.kind === "add" && web()).catch(() => {})); } catch { if (b.isConnected) { b.disabled = false; b.textContent = "Add"; } }
  };
  list(); if (q) seek(); $("#cat").oninput = () => { list(); seek(); }; bindSeg();
  $("#scan").onclick = () => scanSheet(sheet.status);
  $("#hand").onclick = () => formSheet({ title: sheet.q }, sheet.status);
  $("#res").onclick = async e => {
    const b = e.target.closest("[data-id]"); if (!b || b.disabled) return;
    if (!ready) return toast("Your CDs are still opening. Try again in a moment.");
    const { id, title, artist, year, genre } = CATALOG.find(x => x.id === b.dataset.id), st = sheet.status, cd = { id, title, artist, year, genre, status: st, added: Date.now() };
    b.disabled = true; b.textContent = st === "own" ? "Owned" : "Wanted";
    try { await put(cd); toast(`Added ${cd.title}`, () => drop(cd).then(() => sheet?.kind === "add" && list()).catch(() => {})); } catch { if (sheet?.kind === "add") list(); }
  };
  // not on a phone: its keyboard would open while the sheet is still coming up, and the phone would move the whole page down to follow it
  (matchMedia("(pointer:fine)").matches ? $("#cat") : $("#sheet [data-close]")).focus({ preventScroll: true });
}
function formSheet(v = {}, status = goal()) {
  sheet = { kind: "form", status };
  open(bar("Type in a CD") + `<form class="body" id="form">${seg(status)}<label>Album title<input id="f-title" required maxlength="120" value="${esc(v.title)}"></label><label>Artist<input id="f-artist" required maxlength="120" value="${esc(v.artist)}"></label><div class="two"><label>Year<input id="f-year" inputmode="numeric" pattern="[0-9]{4}" title="Four digits, such as 1997" value="${esc(v.year)}"></label><label>Genre<input id="f-genre" maxlength="40" value="${esc(v.genre)}"></label></div><label>Photo of the cover (optional)<input id="f-photo" type="file" accept="image/*"></label><p class="note" id="err" role="alert" style="margin:0"></p><button class="big">Add CD</button></form>`);
  bindSeg(); $("#f-title").focus();
  $("#form").onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector(".big"), err = $("#err");
    if (!ready) { err.textContent = "Your CDs are still opening. Try again in a moment."; return; }
    const cd = { id: "own-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: $("#f-title").value.trim(), artist: $("#f-artist").value.trim(), year: +$("#f-year").value || "", genre: $("#f-genre").value.trim(), ...(v.barcode ? { barcode: v.barcode } : {}), status: sheet.status, added: Date.now() };
    if (!cd.title || !cd.artist) { err.textContent = "Add both an album title and an artist."; return; }
    if (kept().some(x => same(x, cd))) { err.textContent = "That CD is already on one of your lists."; return; }
    btn.disabled = true; btn.textContent = "Adding…";
    try { const f = $("#f-photo").files[0]; if (f) Object.assign(cd, await photo(f)); await put(cd); showList(cd.status); close(); draw(); toast(`Added ${cd.title}`, () => drop(cd).catch(() => {})); }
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
const plainWords = s => norm(s).replace(/['’‘`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const discsOf = cd => (cd.release && cd.tracks) || CATALOG.find(c => same(c, cd))?.tracks || cd.tracks;
function songs(cd) {
  const discs = discsOf(cd);
  if (!discs) return `<h3>Songs</h3><p class="note" id="nosongs" style="margin:0">No song list for this CD yet.</p>${cd.sample ? "" : `<button class="alt" id="lookup">Look up the songs</button>`}`;
  const all = discs.flat(), secs = all.reduce((t, x) => t + (x[1] || 0), 0), time = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  const go = cd.status === "own" && !cd.sample && lengthOf(cd); let at = 0;   // the player needs to know how long every song is
  return `<h3>${all.length} songs${all.every(x => x[1]) ? `, ${Math.round(secs / 60)} minutes` : ""}</h3>${go ? `<p class="note" style="margin:0">Tap a song to start listening there.</p>` : ""}` + discs.map((d, i) => (discs.length > 1 ? `<h4>Disc ${i + 1}</h4>` : "") + `<ol>${d.map(([t, s]) => go ? `<li class="go"><button type="button" data-from="${at++}" aria-label="Listen from ${esc(t)}, ${time(s)}"><span>${esc(t)}</span><time>${time(s)}</time><svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M0 0l10 6-10 6z"/></svg></button></li>` : `<li><span>${esc(t)}</span>${s ? `<time>${time(s)}</time>` : ""}</li>`).join("")}</ol>`).join("");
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
const colors = pic => { try { const c = document.createElement("canvas"); c.width = c.height = 40; const x = c.getContext("2d"); x.drawImage(pic, 0, 0, 40, 40); return tint(x.getImageData(0, 0, 40, 40).data); } catch { return null; } };
const tints = new Map();   // the colours of each cover seen so far
function booklet(cd) {
  $("#sheet").classList.add("page"); $("#sheet").insertAdjacentHTML("afterbegin", `<div class="paper"></div>`);
  let seed = 0; for (const ch of cd.artist + cd.title) seed = (seed * 31 + ch.codePointAt(0)) >>> 0;
  paint({ h: seed % 24 / 24, s: .45, dark: false });
  const src = cover(cd), mine = sheet, img = $("#case .front img") || src && Object.assign(new Image(), { src }); if (!img) return;
  const read = pic => { const t = colors(pic); if (t) { tints.set(src, t); paint(t); } };
  if (tints.has(src)) return paint(tints.get(src));   // known already: no change of colour while it opens
  const small = shelf(cd)?.querySelector("img");
  if (small?.complete && small.naturalWidth) read(small); else img.decode().then(() => sheet === mine && read(img)).catch(() => {});
}
// the title is set as large as the page allows
function setTitle() {
  const box = $("#case .info"), b = $("#case .info b"), i = $("#case .info .when");
  for (let s = 28; s >= 14; s--) { b.style.fontSize = s + "px"; if (box.scrollHeight <= box.clientHeight && b.scrollWidth <= b.clientWidth && b.offsetHeight <= 76 && i.offsetTop - b.offsetTop - b.offsetHeight >= 28) break; }
}
const discOf = cd => { const disc = picture(cd.discPhoto) || CATALOG.find(c => same(c, cd))?.disc; return `<span class="disc${disc ? " real" : ""}">${disc ? `<span class="art"><img src="${esc(disc)}" alt=""></span>` : now(cd)}</span>`; };
const now = cd => art(cd).replace(' loading="lazy"', ' decoding="sync"');   // a cover that is needed at once
const jewel = cd => { const pic = now(cd); return `<button class="stage" id="case" aria-label="Open the case" aria-expanded="false"><span class="case"><span class="tray">${discOf(cd)}</span><span class="lid"><span class="front">${pic}</span><span class="leaf"><span class="info"><b>${esc(cd.title)}</b><i>${esc(cd.artist)}</i><i class="when">${[esc(cd.year || ""), genres(cd).map((g, i, all) => `<span>${esc(g)}${i < all.length - 1 ? "," : ""}</span>`).join(" ")].filter(Boolean).join(" · ")}</i></span></span></span></span></button><p class="tip" id="tip">Tap the case to open it</p>`; };
// the small cover on the shelf that this CD came from, if it is on screen
function shelf(cd) {
  const l = tab === "for" ? picked : shown, exact = l.findIndex(x => x.id && x.id === cd.id), i = exact < 0 ? l.findIndex(x => same(x, cd)) : exact, box = $("#scroll").getBoundingClientRect();
  const el = document.querySelector(tab === "for" ? `[data-see="${i}"] .art` : `.cd[data-i="${i}"] .art,.spine[data-i="${i}"]`), b = el?.getBoundingClientRect();
  return b && b.bottom > box.top && b.top < box.bottom ? el : null;
}
// keyframe that lays the closed case exactly over the small cover
function over(el) {
  const s = $("#case").getBoundingClientRect(), c = $("#case .front .art").getBoundingClientRect(), t = el.getBoundingClientRect();
  if (el.matches?.(".spine")) {   // from a spine: the case is seen from its side, and turns to face you
    const up = t.height > t.width, k = Math.max(t.width, t.height) / s.height * 1.5;
    return { transform: `translate(${t.left + t.width / 2 - s.left - s.width / 2}px,${t.top + t.height / 2 - s.top - s.height / 2}px) perspective(900px) ${up ? "rotateY(84deg)" : "rotateX(-84deg)"} scale(${Math.min(1, k)})` };
  }
  const k = t.width / c.width;
  return { transform: `translate(${t.left - s.left - k * (c.left - s.left)}px,${t.top - s.top - k * (c.top - s.top)}px) scale(${k})` };
}
const around = () => [$("#sheet .paper"), $("#sheet .bar"), ...$("#sheet .body").children].filter(x => x.id !== "case");
const clear = { backgroundColor: "transparent" };
// The case flies on its own above the page, as a copy, while the whole sheet moves as one piece. Moving every part of the page
// by itself made an iPhone draw the ones that started below the screen only once they had arrived.
function fly(frames, options) {
  const stage = $("#case"), r = stage.getBoundingClientRect(), at = $("#app").getBoundingClientRect(), copy = stage.cloneNode(true);
  copy.removeAttribute("id"); copy.className = "stage flyer"; copy.setAttribute("aria-hidden", "true"); copy.inert = true;
  copy.style.cssText = `left:${r.left - at.left}px;top:${r.top - at.top}px;width:${r.width}px;height:${r.height}px`;
  stage.style.opacity = 0; $("#app").append(copy); return copy.animate(frames, options);
}
const landed = () => { document.querySelectorAll(".flyer").forEach(x => x.remove()); const s = $("#case"); if (s) s.style.opacity = ""; };
function openCase(cd, from) {   // from: where the cover is now, when it is not on the shelf
  const box = $("#case .case"), stage = $("#case");
  // the case arrives closed and opens only when tapped
  stage.onclick = () => {
    const on = box.classList.toggle("open"); glint(box.querySelector(".tray"), on); stage.setAttribute("aria-expanded", on);
    stage.setAttribute("aria-label", on ? "Close the case" : "Open the case"); $("#tip").textContent = on ? "Tap again to close it" : "Tap the case to open it";
  };
  if (still()) return;
  const el = shelf(cd), ease = "cubic-bezier(.2,.7,.2,1)";
  if (el || from) fly([over(from || el), { transform: "none" }], { duration: 420, easing: ease }).finished.then(landed).catch(() => {});
  el?.classList.add("away");
  if (!from) { $("#sheet").animate([{ transform: "translateY(100%)" }, { transform: "none" }], RISE); $("#shade").animate([clear, {}], { duration: 300 }); }   // the page pops up while the case flies to its place
  else {   // the page it came from stays behind until this one has faded in, so the shelf does not show through
    const old = document.createElement("div"); old.className = "behind"; Object.assign(old.style, from.page); old.append(from.glow); $("#sheet").prepend(old); setTimeout(() => old.remove(), 400);
    around().forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320 }));
  }
}
let leaving = false;
async function closeCase(cd) {
  if (leaving) return; leaving = true;
  const box = $("#case .case"), el = shelf(cd); landed();
  if (!still()) {
    if (box.classList.contains("open")) { box.classList.remove("open"); $("#sheet .body").scrollTo({ top: 0 }); await wait(520); }
    if (box.isConnected) {
      const o = { duration: 300, easing: "ease-in-out", fill: "forwards" };
      const all = [], dim = $("#shade").animate([{}, clear], o); all.push(dim);
      // a case that has been scrolled out of sight stays with its page
      if (el && $("#case").getBoundingClientRect().bottom > $("#sheet .bar").getBoundingClientRect().bottom + 60) all.push(fly([{}, over(el)], o));
      all.push($("#sheet").animate([{}, { transform: `translateY(${$("#sheet").offsetHeight}px)` }], o));
      await wait(300); if (box.isConnected) close(); else landed(); all.forEach(x => x.cancel());
    }
  } else close();
  leaving = false;
}
// ---------- song previews ----------
// Spotify's own player, shown as Spotify provides it. It is loaded only when asked for, and nothing is kept but the album's id.
const heard = new Map(), newest = cd => items.find(x => x.id === cd.id) || cd;   // a CD as it is now: its songs can arrive while its page is open
function previews(cd) {
  const box = $("#hear"), ask = `<form><input id="link" type="url" inputmode="url" placeholder="Spotify album link" aria-label="Spotify album link"><button class="pill">Use</button></form>`;
  const keep = id => { heard.set(cd.id, id); const c = newest(cd); cd.spotify = c.spotify = id; if (!cd.sample && items.includes(c)) store.put(c).catch(() => {}); };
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
function detail(cd, chosen, from) {
  sheet = { kind: "cd" }; const own = cd.status === "own";
  const main = cd.sample ? `<div class="two"><button class="big" data-add="own">I own it</button><button class="alt" data-add="want">I want it</button></div>`
    : own ? `<button class="big" id="hearing">${on?.id === cd.id ? "Now playing" : "I'm listening to this"}</button>${played(cd).length ? `<p class="tip">${heardLine(cd)}</p>` : ""}` : `<button class="big" id="move">I bought it, add to collection</button>`;
  const manage = cd.sample ? "" : `<h3>Manage this CD</h3>${cd.barcode ? `<p class="note" style="margin:0">${esc(["Barcode " + cd.barcode.replace(/^0/, ""), place(cd.place)].filter(Boolean).join(", "))}</p>` : ""}<label>Use your own cover photo<input id="swap" type="file" accept="image/*"></label><label>Use a photo of your disc (fill the frame with it)<input id="swapdisc" type="file" accept="image/*"></label>${own ? `<button class="alt" id="move">Move to wishlist</button>` : ""}<button class="alt" id="gone">Remove this CD</button>`;
  open(bar(esc(cd.title)) + `<div class="body">${jewel(cd)}${chosen ? `<button class="big" id="another">${chosen.only ? "Spin all my CDs" : `Pick another${chosen.from ? ` from ${esc(chosen.from)}` : ""}`}</button>` : ""}${main}${own && !cd.sample ? rating(cd) : ""}${cd.status === "want" ? wishes(cd) : ""}<div id="hear"><button class="alt" id="play">Play song previews</button></div>${songs(cd)}${manage}</div>`);
  sheet.leave = () => closeCase(cd);
  $("#sheet [data-close]").focus({ preventScroll: true }); booklet(cd); setTitle(); openCase(cd, from);
  const go = async (next, text) => { const was = newest(cd); close(); try { await put(next); if (cd.sample) { covers(); findMore(); complete(next.id); } toast(text, () => (cd.sample ? drop(next) : put(was)).catch(() => {})); } catch {} };
  $("#sheet").querySelectorAll("[data-add]").forEach(b => b.onclick = () => { const c = entry(cd); go({ ...c, status: b.dataset.add, added: Date.now() }, `Added ${cd.title}`); });
  if (own && !cd.sample) { $("#hearing").onclick = () => nowPlaying(cd); $("#sheet").querySelectorAll("[data-from]").forEach(b => b.onclick = () => nowPlaying(cd, false, +b.dataset.from)); }
  if (cd.status === "want") bindWishes(cd); else if (!cd.sample) bindRating(cd);
  if (chosen) { const mine = sheet; $("#another").onclick = () => { document.querySelectorAll(".away").forEach(x => x.classList.remove("away")); pickOne(chosen.only ? EVERY : chosen); }; setTimeout(() => { if (sheet === mine && !$("#case .case").classList.contains("open")) $("#case").click(); }, still() ? 0 : 950); }
  previews(cd);
  if (cd.sample && cd.mbid && $("#nosongs")) {
    const note = $("#nosongs"); note.textContent = "Looking up the songs…";
    music.album(cd).then(found => {
      if (!found?.tracks) throw 0; cd.tracks = found.tracks; if (found.genres) cd.genres = found.genres; if (found.cover) cd.cover = found.cover;
      if (!note.isConnected) return; note.previousElementSibling.remove(); note.insertAdjacentHTML("afterend", songs(cd)); note.remove();
    }).catch(() => { if (note.isConnected) note.textContent = "No song list was found for this album."; });
  }
  if (cd.sample) return;
  $("#move").onclick = () => { if (!own) { $("#find").value = ""; noFilters(); openTab("own", 0, { top: true }); } go({ ...newest(cd), status: own ? "want" : "own", added: Date.now() }, own ? "Moved to your wishlist" : "Moved to your collection"); };
  $("#gone").onclick = async () => { const was = newest(cd); close(); try { await drop(cd); toast(`Removed ${cd.title}`, () => put(was).catch(() => {})); } catch {} };
  const swap = (input, use, text) => $(input).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const p = use(await photo(f)); go({ ...newest(cd), ...p }, text); } catch (x) { toast(x.friendly || "That photo did not save. Please try again."); } };
  const look = $("#lookup"); if (look) look.onclick = async () => {
    look.disabled = true; look.textContent = "Looking…";
    try {
      const mine = sheet, found = cd.release && cd.mbid ? await music.version(cd) : await music.album({ title: cd.title, artist: cd.artist, mbid: cd.mbid });
      if (!found?.tracks) { $("#nosongs").textContent = "No song list was found. Check the spelling of the title and artist."; look.remove(); return; }
      const { cover, ...rest } = found, next = { ...newest(cd), ...rest, ...(cover && !cd.photo ? { cover } : {}), year: cd.year || rest.year };
      await put(next); if (sheet === mine) { close(); detail(next); }
    } catch { if (look.isConnected) { look.disabled = false; look.textContent = "Look up the songs"; $("#nosongs").textContent = "The lookup did not work. Check your connection and try again."; } }
  };
  swap("#swap", p => p, "Cover changed");
  swap("#swapdisc", p => ({ discPhoto: p.photo }), "Disc picture changed");
}

// ---------- filters ----------
// One choice from each kind at most; a CD has to fit all of them. They last until they are cleared or the app is closed.
let only = {};   // decade, genre, stars, heard
const KINDS = {
  decade: ["Decade", own => tally(own.map(decade).filter(x => x !== null)).map(x => x[0]).sort((a, b) => a - b).map(d => [String(d), d + "s", c => decade(c) === d])],
  genre: ["Genre", own => mainsOf(own).map(m => [m.name, m.name, c => genres(c).some(g => m.tags.includes(g))])],
  stars: ["Your stars", () => [["5", "5 stars", c => c.stars === 5], ["4", "4 and up", c => c.stars >= 4], ["0", "Not rated", c => !c.stars]]],
  heard: ["Listening", () => [["no", "Not played yet", c => !played(c).length], ["yes", "Played", c => played(c).length > 0]]]
};
// the chosen ones: [kind, name to show, test]. A genre that is no longer there fits nothing
const filters = (own, but) => Object.keys(KINDS).filter(k => k !== but && only[k] !== undefined).map(k => { const f = KINDS[k][1](own).find(x => x[0] === only[k]); return [k, f ? f[1] : k === "decade" ? only[k] + "s" : only[k], f ? f[2] : () => false]; });
const noFilters = () => { only = {}; };
function filterSheet() {
  sheet = { kind: "filter" }; const own = items.filter(x => x.status === "own");
  open(bar("Filters") + `<div class="body picky"></div><div class="foot"><button class="big" id="showthem"></button></div>`);
  const body = $("#sheet .body"), fill = () => {
    body.innerHTML = Object.entries(KINDS).map(([k, [title, list]]) => {
      const others = filters(own, k), left = own.filter(c => others.every(f => f[2](c))), l = list(own); if (!l.length) return "";
      return `<h3>${title}</h3><div class="chips${k === "genre" || k === "heard" ? " two" : ""}">${l.map(([id, name, test]) => { const n = left.filter(test).length, me = only[k] === id; return `<button type="button" class="alt" data-k="${k}" data-v="${esc(id)}" aria-pressed="${me}" ${n || me ? "" : "disabled"} aria-label="${esc(name)}, ${n} CD${n === 1 ? "" : "s"}">${esc(name)}<small>${n}</small></button>`; }).join("")}</div>`;
    }).join("") + `<button class="alt" id="clearall" ${Object.keys(only).length ? "" : "disabled"}>Clear all filters</button>`;
    const n = own.filter(c => filters(own).every(f => f[2](c))).length; $("#showthem").textContent = Object.keys(only).length ? n ? `Show ${n} CD${n === 1 ? "" : "s"}` : "No CDs fit" : `Show all ${own.length} CDs`;
  };
  const change = () => { const y = body.scrollTop; fill(); body.scrollTop = y; if (visit !== null) { visit = null; $("#find").value = ""; } glide(() => { $("#scroll").scrollTop = 0; draw(); }); };
  body.onclick = e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    if (b.id === "clearall") { noFilters(); change(); return $("#sheet [data-close]").focus({ preventScroll: true }); }
    const { k, v } = b.dataset; if (only[k] === v) delete only[k]; else only = { ...only, [k]: v }; change();
    [...body.querySelectorAll("[data-k]")].find(x => x.dataset.k === k && x.dataset.v === v)?.focus({ preventScroll: true });
  };
  fill(); $("#showthem").onclick = () => leave(); $("#sheet [data-close]").focus({ preventScroll: true });
}
$("#filter").onclick = () => { if (ready) filterSheet(); };
$("#chosen").onclick = e => { const b = e.target.closest("button"); if (!b) return; b.dataset.k ? delete only[b.dataset.k] : noFilters(); glide(() => { $("#scroll").scrollTop = 0; draw(); }); $("#filter").focus({ preventScroll: true }); };
// ---------- pick a CD ----------
let latest = [];   // picked a moment ago, so not again right away
const decade = c => +c.year ? Math.floor(c.year / 10) * 10 : null, EVERY = { from: "", has: () => true };
// A few main genres, each with the words that belong to it. The last word of a name says what it is (pop rap is rap, funk rock is rock),
// so names are read from the end until a word is known.
const MAINS = Object.entries({
  "Pop": "pop hyperpop electropop synthpop europop ballad chanson schlager contemporary",
  "Rock": "rock metal punk grunge indie alternative emo wave shoegaze hardcore psychedelic psychedelia metalcore deathcore gothic britpop aor screamo thrash djent rockabilly progressive",
  "Hip-hop": "hiphop rap trap drill grime bap crunk gfunk horrorcore phonk",
  "R&B and soul": "r&b rnb soul funk motown newjackswing doowop gospel storm",
  "Dance and electronic": "electronic electronica indietronica electro dance edm house techno trance disco breakbeat breakbeats bass dnb dubstep garage ambient chillout downtempo triphop idm synthwave vaporwave chillwave darkwave jungle club beat industrial nrg eurodance electroclash glitch rave step",
  "Jazz and blues": "jazz blues swing bop bebop band vocal standards crooner ragtime fusion lounge listening",
  "Country and folk": "country folk americana bluegrass songwriter acoustic",
  "Latin": "latin latino cubano cubana reggaeton salsa bachata cumbia nova bolero merengue corrido corridos mariachi ranchera tango samba mpb flamenco tropical norteño mexicano urbano",
  "Reggae and Afrobeats": "reggae ska dub dancehall rocksteady afrobeat afrobeats amapiano",
  "Classical and soundtrack": "classical soundtrack score opera orchestral musical baroque piano tunes" }).flatMap(([main, words]) => words.split(" ").map(w => [w, main]));
const MAIN = new Map(MAINS), mainOf = g => {
  const words = g.toLowerCase().replace(/(hip|trip|doo)[ -](hop|wop)/g, "$1$2").replace("g-funk", "gfunk").replace("new jack swing", "newjackswing").split(/[\s/-]+/);
  return MAIN.get(words.findLast(w => MAIN.has(w))) || "Other";
};
// the main genres of a collection, six at most, each with its own genres and its CDs
function mainsOf(own) {
  const kinds = tally(own.flatMap(c => [...new Set(genres(c))])), inside = l => own.filter(c => genres(c).some(g => l.includes(g)));
  const mains = [...new Set(kinds.map(([g]) => mainOf(g)))].map(name => { const tags = kinds.map(k => k[0]).filter(g => mainOf(g) === name); return { name, tags, cds: inside(tags) }; }).sort((a, b) => (a.name === "Other") - (b.name === "Other") || b.cds.length - a.cds.length);
  // a small collection of odd ones goes together at the end
  if (mains.length > 6) { const rest = mains.splice(5), tags = rest.flatMap(m => m.tags); mains.push({ name: "More genres", tags, cds: inside(tags) }); }
  return mains;
}
// What to pick from: everything, a decade or a main genre. A main genre opens its own short page, to spin all of it or one kind inside it.
function pickSheet(group) {
  const own = items.filter(x => x.status === "own"), count = (n, w = "CD") => `${n} ${w}${n === 1 ? "" : "s"}`, decs = tally(own.map(decade).filter(x => x !== null)).sort((a, b) => a[0] - b[0]);
  const kinds = tally(own.flatMap(c => [...new Set(genres(c))])), inside = l => own.filter(c => genres(c).some(g => l.includes(g)));
  const mains = mainsOf(own);
  if (own.length < 2 || !mains.length && !decs.length) return pickOne(EVERY);
  // the kinds inside a main genre; one that has the same name, or holds the very same CDs, adds nothing
  const within = m => kinds.filter(([g, n]) => m.tags.includes(g) && g !== m.name && n < m.cds.length);
  const face = m => [...m.cds].sort((a, b) => m.tags.includes(genres(b)[0]) - m.tags.includes(genres(a)[0])).slice(0, 3);   // the covers that suit it best
  const spin = (from, has) => () => pickOne({ from, has }), all = m => spin(m.name, c => genres(c).some(g => m.tags.includes(g)));
  const m = typeof group === "string" && mains.find(x => x.name === group); sheet = { kind: "pick" };
  const chip = (label, n, i) => `<button class="alt" data-n="${i}" aria-label="${esc(label)}, ${count(n)}">${esc(label)}<small>${n}</small></button>`;
  if (m) {
    const subs = within(m);
    open(bar(esc(m.name)) + `<div class="body"><button class="link more" id="back">‹ All genres</button><button class="big" id="every">Spin all ${count(m.cds.length)}</button><h3>Or pick one kind</h3><div class="chips two">${subs.map(([g, n], i) => chip(g, n, i)).join("")}</div></div>`);
    $("#every").onclick = all(m); $("#back").onclick = () => { pickSheet(); [...$("#sheet").querySelectorAll("[data-main]")].find(b => b.dataset.main === m.name)?.focus({ preventScroll: true }); };
    $("#sheet").querySelectorAll("[data-n]").forEach(b => { const g = subs[b.dataset.n][0]; b.onclick = spin(g, c => genres(c).includes(g)); });
  } else {
    open(bar("Pick a CD for me") + `<div class="body"><button class="big" id="every">Spin all ${own.length} CDs</button>${decs.length ? `<h3>Or pick a decade</h3><div class="chips">${decs.map(([d, n], i) => chip(d + "s", n, i)).join("")}</div>` : ""}${mains.length ? `<h3>Or pick a genre</h3><div class="mains">${mains.map(x => `<button data-main="${esc(x.name)}" aria-label="${esc(x.name)}, ${count(x.cds.length)}"><span>${esc(x.name)}<small>${count(x.cds.length)}</small></span><span class="fan" aria-hidden="true">${face(x).map(art).join("")}</span><i aria-hidden="true">${within(x).length ? "›" : ""}</i></button>`).join("")}</div>` : ""}</div>`);
    $("#every").onclick = () => pickOne(EVERY);
    $("#sheet").querySelectorAll("[data-n]").forEach(b => { const d = decs[b.dataset.n][0]; b.onclick = spin(`the ${d}s`, c => decade(c) === d); });
    $("#sheet").querySelectorAll("[data-main]").forEach(b => { const x = mains.find(y => y.name === b.dataset.main); b.onclick = within(x).length ? () => pickSheet(x.name) : all(x); });
  }
  $("#every").focus({ preventScroll: true });
}
function pickOne(pool) {
  const own = items.filter(x => x.status === "own" && pool.has(x)); if (!own.length) return;
  const recent = latest.filter(id => own.some(x => x.id === id)).slice(-Math.min(8, Math.floor(own.length / 2)) || latest.length);
  const left = own.filter(x => !recent.includes(x.id)), cd = left[Math.floor(Math.random() * left.length)];
  latest = [...latest.slice(-30), cd.id]; pool = { ...pool, only: own.length < 2 && !!pool.from };   // nothing else to pick there
  if (own.length < 2 || still()) detail(cd, pool); else roulette(own, cd, pool);
}
// The covers of owned CDs roll past in front of a big spinning disc: the middle one faces you, the others tilt away.
// They stop on the picked one, whose own disc slides out in a glow of the cover's colour; then its page opens. A tap skips the rolling.
async function roulette(own, cd, pool) {
  sheet = { kind: "roulette" }; const mine = sheet, FROM = 3, WIN = 22, LONG = 3400;
  // built outward from the winner, so that no cover comes again until all the others have been
  const row = (n, seed) => { const l = [...seed]; while (l.length < seed.length + n) { const near = l.slice(-(own.length - 1)), left = own.filter(x => !near.includes(x)); l.push(left[Math.floor(Math.random() * left.length)]); } return l.slice(seed.length); };
  const before = row(WIN, [cd]), after = row(4, [...before.slice(0, 3).reverse(), cd]), all = [...before.reverse(), cd, ...after];
  open(`<div class="glow"></div>` + bar(pool.from ? `Picking from ${esc(pool.from)}` : "Picking a CD") + `<div class="body roulette"><div class="reel" aria-hidden="true"><div class="player"><i></i></div><div class="roll">${all.map((x, i) => `<span>${i === WIN ? `<span class="slide">${discOf(x)}</span>` : ""}${now(x)}</span>`).join("")}</div></div><p class="won" role="status"></p><p class="tip">Tap to skip</p></div>`);
  $("#sheet [data-close]").focus({ preventScroll: true });
  const body = $("#sheet .body"), roll = body.querySelector(".roll"), won = roll.children[WIN], cover = won.lastElementChild;
  // When each quarter of a cover's step is reached: a short run-up, then slower and slower. From this, every movement is worked out
  // beforehand and handed to the browser at once, so that the phone does not have to work it out while the covers move.
  const UP = .12, K = 2.8, V = 1 / (UP / 2 + (1 - UP) / K), when = p => p < V * UP / 2 ? Math.sqrt(2 * UP * p / V) : 1 - (1 - UP) * Math.pow(Math.max(0, 1 - p) * K / (V * (1 - UP)), 1 / K);
  const steps = Array.from({ length: (WIN - FROM) * 4 + 1 }, (x, i) => ({ at: FROM + i / 4, offset: Math.min(1, when(i / 4 / (WIN - FROM))) }));
  const place = d => { const near = Math.max(-1, Math.min(1, d)), far = Math.abs(d - near) * Math.sign(d); return `translate3d(${near * 124 + far * 58}px,0,${-Math.abs(near) * 90 - Math.abs(far) * 14}px) rotateY(${-near * 56}deg)`; };
  const play = (el, frames) => { const a = el.animate(frames, { duration: LONG, fill: "both" }); a.pause(); return a; };
  const spin = play(body.querySelector(".player i"), steps.map(s => ({ offset: s.offset, transform: `rotate(${(s.at - WIN) * 75}deg)` })));
  const moves = [spin, ...[...roll.children].map((el, i) => play(el, steps.filter((s, n) => !n || n === steps.length - 1 || Math.abs(i - s.at) <= 4.25).map(s => ({ offset: s.offset, transform: place(i - s.at) }))))];
  let skip = false; body.onclick = () => { skip = true; moves.forEach(a => a.finish()); };
  // every cover is ready before it rolls, but a slow one is not waited for
  await Promise.race([Promise.all([...roll.querySelectorAll("img")].map(i => i.decode().catch(() => {}))), wait(500)]);
  if (sheet !== mine) return; if (!skip) moves.forEach(a => a.play());
  await spin.finished.catch(() => {}); if (sheet !== mine) return;
  const pic = cover.querySelector("img"), t = pic && !simple() && colors(pic), glow = $("#sheet .glow"), HOLD = 1650;
  if (t) glow.style.setProperty("--lit", hsl(t.h, Math.max(t.s, .5), .55)); glow.classList.add("on");
  body.onclick = null; body.classList.add("done"); won.className = "win"; body.querySelector(".won").innerHTML = `<b>${esc(cd.title)}</b>${esc(cd.artist)}`;
  won.animate([{ transform: "none" }, { transform: "translate3d(-20px,0,30px) scale(1.16) rotate(-3deg)", offset: .35 }, { transform: "translate3d(-48px,0,30px) scale(1.01) rotate(1deg)", offset: .7 }, { transform: "translate3d(-44px,0,30px) scale(1.04)" }], { duration: 560, easing: "ease-out", fill: "forwards" });
  // the disc comes out, and is back in its case when the page opens
  won.firstElementChild.animate([{ transform: "none", visibility: "visible", easing: "cubic-bezier(.2,.7,.2,1)" }, { transform: "translateX(56%) rotate(200deg)", offset: .45 }, { transform: "translateX(56%) rotate(215deg)", offset: .82, easing: "ease-in" }, { transform: "rotate(90deg)", visibility: "visible" }], { duration: HOLD - 150, delay: 150, fill: "forwards" });
  stars(won); await wait(HOLD); if (sheet !== mine) return;
  const from = cover.getBoundingClientRect(), { backgroundImage, backgroundColor } = getComputedStyle($("#sheet")); detail(cd, pool, { getBoundingClientRect: () => from, page: { backgroundImage, backgroundColor }, glow });
}
// ---------- collection stats ----------
const tally = l => [...l.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
// one part at a time, each on its own tab, so there is no long page to find your way in
let part = "totals", visit = null;   // the open tab, and what was tapped there to see its CDs
function statsSheet() {
  sheet = { kind: "stats" }; const me = sheet, own = items.filter(x => x.status === "own"), all = own.length, many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const tracks = own.flatMap(c => ((c.release && c.tracks) || CATALOG.find(x => same(x, c))?.tracks || c.tracks || []).flat()), hours = Math.round(tracks.reduce((t, x) => t + (x[1] || 0), 0) / 3600);
  const artists = tally(own.map(c => c.artist)), kinds = tally(own.flatMap(genres)), years = own.filter(c => +c.year).sort((a, b) => a.year - b.year), decs = tally(years.map(c => Math.floor(c.year / 10) * 10));
  // who leads, in words: says so when several share the first place
  const lead = (l, one, tie, none) => { const top = l.filter(x => x[1] === l[0][1]); return top.length === 1 ? one(...top[0]) : top.length <= 3 && l[0][1] > 1 ? tie(names(top.map(x => x[0])), l[0][1]) : none(l[0][1]); };
  const ICON = { heard: `<path d="M4 14v-3a7 7 0 0 1 14 0v3"/><path d="M4 13h3v5H5.5A1.5 1.5 0 0 1 4 16.5zM18 13h-3v5h1.5a1.5 1.5 0 0 0 1.5-1.5z"/>`, waiting: `<path d="M18 12.5A7.5 7.5 0 1 1 9.5 4a6 6 0 0 0 8.5 8.5z"/>`, artists: `<path d="M4 7l3.5 4L11 4l3.5 7L18 7l-1.5 10h-11z"/>`, genres: `<path d="M4 18v-5M9 18V5M14 18v-9M19 18V8"/>`, decades: `<circle cx="11" cy="11" r="8"/><path d="M11 6v5l3.5 2"/>`, ends: `<path d="M3 11h16M7 7l-4 4 4 4M15 7l4 4-4 4"/>` };
  const card = (id, title, say, html) => `<section class="card" id="st-${id}"><div class="head"><span class="badge" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg></span><div><h3>${title}</h3><p>${esc(say)}</p></div></div>${html}</section>`;
  const num = (n, w) => `<div aria-label="${many(n, w)}"><b data-count="${n}" aria-hidden="true">${n}</b><span aria-hidden="true">${w}${n === 1 ? "" : "s"}</span></div>`;
  const parts = [["totals", "Overview"], ["artists", "Artists"]], html = {};
  html.totals = `<section class="card totals"><div class="spin" aria-label="${many(all, "CD")}"><i aria-hidden="true"></i><p aria-hidden="true"><b data-count="${all}">${all}</b>CD${all === 1 ? "" : "s"}</p></div><div class="nums">${num(artists.length, "artist")}${num(tracks.length, "song")}<div aria-label="${many(hours, "hour")} of music"><b data-count="${hours}" aria-hidden="true">${hours}</b><span aria-hidden="true">hour${hours === 1 ? "" : "s"} of music</span></div></div></section>`;
  html.artists = card("artists", "Top artists", lead(artists, (a, n) => `${a} leads with ${many(n, "CD")}.`, (a, n) => `${a} share first place with ${n} CDs each.`, n => n === 1 ? "One CD each so far." : `Several artists share first place with ${n} CDs each.`),
    `<div class="ranks">${artists.slice(0, 5).map(([a, n], i) => { const his = own.filter(c => c.artist === a); return `<button type="button" data-look-for="${esc(a)}" style="--i:${i}" aria-label="${esc(a)}: ${many(n, "CD")}. Show them"><em>${artists.findIndex(x => x[1] === n) + 1}</em><span>${esc(a)}<small>${many(n, "CD")}</small></span><span class="fan">${his.slice(0, 4).map(art).join("")}</span></button>`; }).join("")}</div><p class="note">Tap an artist to see their CDs.</p>`);
  if (kinds.length) {
    parts.push(["genres", "Genres"]);
    html.genres = card("genres", "Top genres", lead(kinds, (g, n) => `${g} is on ${n} of your ${many(all, "CD")}.`, (g, n) => `${g} are each on ${n} of your ${all} CDs.`, () => "A good mix, with no clear winner yet."),
      `<div class="meters">${kinds.slice(0, 6).map(([g, n], i) => `<button type="button" data-look-for="${esc(g)}" style="--i:${i};--n:${Math.min(all, 24)}" aria-label="${esc(g)}: ${n} of ${many(all, "CD")}. Show them"><span>${esc(g)}</span><b>${n}</b><u><i style="width:calc(${n / all * 100}% - 1px)"></i></u></button>`).join("")}</div><p class="note">Each row is your whole collection, and the lit part is that genre. A CD can have several. Tap a genre to see its CDs.</p>`);
  }
  if (years.length) {
    parts.push(["decades", "Decades"]);
    const count = new Map(decs), from = Math.min(...count.keys()), to = Math.max(...count.keys()), most = decs[0][1], list = []; for (let d = from; d <= to; d += 10) list.push([d, count.get(d) || 0]);
    html.decades = card("decades", "Decades", lead(decs, (d, n) => `The ${d}s lead with ${many(n, "CD")}.`, (d, n) => `The ${d.replace(/\d{4}/g, "$&s")} share first place with ${n} CDs each.`, () => "Spread evenly over the years."),
      `<div class="cols">${list.map(([d, n], i) => `<button type="button" ${n ? `data-look-for="${d}s"` : "disabled"} class="${n === most ? "most" : ""}" style="--i:${i}" aria-label="${d}s: ${many(n, "CD")}${n ? ". Show them" : ""}"><b>${n || ""}</b><i style="height:${n / most * 120}px"></i><span>${list.length > 6 ? "’" + String(d).slice(2) : d}s</span></button>`).join("")}</div><p class="note">Tap a decade to see its CDs.</p>`);
    const [a, z] = [years[0], years.at(-1)], apart = z.year - a.year;
    if (apart) html.totals += card("ends", "Oldest and newest", `${many(apart, "year")} apart.`, `<div class="ends">${[["Oldest", a], ["Newest", z]].map(([w, c]) => `<button type="button" data-cd="${esc(c.id)}" aria-label="${w}: ${esc(c.title)} by ${esc(c.artist)}, ${esc(c.year)}. Open it">${art(c)}<em>${w}</em><b>${esc(c.year)}</b><span>${esc(c.title)}</span></button>`).join("")}</div>`);
  }
  parts.push(["diary", "Diary"]); html.diary = diaryPart(own, card);
  if (!html[part]) part = "totals";
  open(bar("Your stats") + `<div class="jump" role="group" aria-label="Kind of stats">${parts.map(([id, t]) => `<button type="button" data-to="${id}">${t}</button>`).join("")}</div><div class="body stats"></div>`);
  const box = $("#sheet .stats"), tabs = [...$("#sheet").querySelectorAll("[data-to]")];
  const counting = b => { const n = +b.dataset.count, from = performance.now(), step = t => { if (sheet !== me || !b.isConnected) return; const k = Math.min(1, Math.max(0, (t - from) / 900)); b.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); }; b.textContent = 0; requestAnimationFrame(step); };
  const go = (id, side = 0) => {
    part = id; tabs.forEach(b => b.setAttribute("aria-pressed", b.dataset.to === id));
    box.className = "body stats" + (still() ? "" : " moving"); box.innerHTML = `<div class="page">${html[id]}</div>`; box.scrollTop = 0;
    if (!still()) { box.querySelectorAll("[data-count]").forEach(counting); box.offsetWidth; box.classList.add("in"); slideIn(box.firstElementChild, side); }   // measured first, so that the motion starts from the beginning
  };
  const order = parts.map(x => x[0]);
  tabs.forEach(b => b.onclick = () => go(b.dataset.to));
  swiping(box, () => box.firstElementChild, d => order[order.indexOf(part) + d], go);
  box.onclick = e => {
    if (e.target.closest("#todiary")) return diarySheet();
    const b = e.target.closest("[data-look-for],[data-cd]"); if (!b) return;
    if (b.dataset.cd) { const c = items.find(x => x.id === b.dataset.cd); if (c) { close(); detail(c); } return; }
    close(); tab = "own"; noFilters(); visit = $("#find").value = b.dataset.lookFor; $("#scroll").scrollTop = 0; draw();
  };
  go(part);
}
// ---------- now playing, and the listening diary ----------
// A CD keeps the times it was played itself ("plays", oldest first), so they are in every backup and move along with it.
const played = cd => cd.plays || [], times = n => n === 1 ? "once" : n === 2 ? "twice" : `${n} times`, clock = t => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const daysAgo = t => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
const dayName = t => { const n = daysAgo(t), d = new Date(t); return n < 1 ? "today" : n === 1 ? "yesterday" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }); };
const onThe = t => daysAgo(t) < 2 ? dayName(t) : "on " + dayName(t), heardLine = cd => `Played ${times(played(cd).length)}, last ${onThe(played(cd).at(-1))}`;
const forget = (cd, t) => { const { plays, ...rest } = newest(cd), left = (plays || []).filter(x => x !== t); return put(left.length ? { ...rest, plays: left } : rest); };
// The listen that is going on: which CD, when it began, since when it runs (0 while paused) and for how long it ran before that.
// It is kept on this phone, so it goes on when the app is closed. The app cannot hear the CD: it only counts the time.
let on = null; try { on = JSON.parse(localStorage.getItem("cd-shelf-now")); } catch {}
let scrub = null;   // where a finger is holding a slider, until it lets go
const keepOn = next => { on = next; scrub = null; try { next ? localStorage.setItem("cd-shelf-now", JSON.stringify(next)) : localStorage.removeItem("cd-shelf-now"); } catch {} showPlaying(); };
const ran = () => (scrub !== null && !$("#shade").hidden && $("#sheet .held") ? scrub : null) ?? on.ran + (on.run ? Math.max(0, Date.now() - on.run) : 0), onNow = () => on && items.find(x => x.id === on.id && x.status === "own");
const lengthOf = cd => { const l = (discsOf(cd) || []).flat(); return l.length && l.every(x => x[1]) ? l.reduce((t, x) => t + x[1], 0) * 1000 : 0; };
const KEY = { pause: `<path d="M5 3h4v16H5zM13 3h4v16h-4z"/>`, play: `<path d="M5 2.5l14 8.5-14 8.5z"/>`, stop: `<rect x="4" y="4" width="14" height="14" rx="2"/>`, next: `<path d="M3 3.5L13.5 11 3 18.5zM15 3.5h3.5v15H15z"/>`, back: `<path d="M19 3.5L8.5 11 19 18.5zM3.5 3.5H7v15H3.5z"/>` }, keyIcon = k => `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">${KEY[k]}</svg>`;
// the two bars of pause grow together into the triangle of play, and back
const HALVES = { pause: [5,3, 9,3, 9,19, 5,19, 13,3, 17,3, 17,19, 13,19], play: [5,2.5, 12.1,6.8, 12.1,15.2, 5,19.5, 12,6.75, 19,11, 19,11, 12,15.25] };
function morph(b, to, had) {
  cancelAnimationFrame(b.frame); if (!had || still() || document.hidden) { b.shape = null; b.innerHTML = keyIcon(to); return; }
  const a = b.shape || HALVES[had], z = HALVES[to]; let from; b.innerHTML = keyIcon(had); const p = b.querySelector("path");
  const step = t => {
    from ??= t; const k = Math.min(1, (t - from) / 200), e = 1 - (1 - k) ** 3; if (k === 1 || !b.isConnected) { b.shape = null; b.innerHTML = keyIcon(to); return; }
    const s = b.shape = a.map((v, i) => +(v + (z[i] - v) * e).toFixed(2)), half = i => `M${s[i]} ${s[i + 1]}L${s.slice(i + 2, i + 8).join(" ")}z`; p.setAttribute("d", half(0) + half(8)); b.frame = requestAnimationFrame(step);
  }; b.shape = a; b.frame = requestAnimationFrame(step);
}
const pauseOn = () => on && keepOn(on.run ? { ...on, ran: ran(), run: 0, seen: Date.now() } : { ...on, run: Date.now() });
// Which song it is by now, from the lengths of the songs; null when they are not known. at: when that song begins
function songNow(cd) {
  if (!lengthOf(cd)) return null; const l = discsOf(cd).flat(), t = ran(); let at = 0, n = 0;
  while (n < l.length - 1 && t >= at + l[n][1] * 1000) at += l[n++][1] * 1000;
  return { n, of: l.length, title: l[n][0], at, end: at + l[n][1] * 1000 };
}
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
// Two sliders in Now playing. "to" gives the time in the album for a place on the slider, from 0 to 1; it takes effect when the finger lets go.
function slider(el, to, step) {
  const move = e => { const r = el.getBoundingClientRect(); scrub = to(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); showPlaying(); };
  const end = keep => { if (!el.classList.contains("held")) return; el.classList.remove("held"); const t = scrub; scrub = null; if (keep && on && t !== null) keepOn({ ...on, ran: t, run: on.run ? Date.now() : 0 }); else showPlaying(); };
  el.addEventListener("touchstart", e => e.stopPropagation(), { passive: true });   // sideways or not, this never pulls the page down
  el.onpointerdown = e => { if (!on || e.button || el.classList.contains("held")) return; el.setPointerCapture(e.pointerId); el.classList.add("held"); move(e); };
  el.onpointermove = e => { if (el.classList.contains("held") && on) move(e); };
  el.onpointerup = () => end(true); el.onpointercancel = el.onlostpointercapture = () => end(false);
  el.onkeydown = e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d && on) { e.preventDefault(); step(d); } };
}
function sliders(cd) {
  const song = $("#sheet .slide-song"), album = $("#sheet .slide-album"); if (!song) return;
  const l = discsOf(cd).flat(), all = lengthOf(cd), begins = []; l.reduce((t, x) => (begins.push(t), t + x[1] * 1000), 0);
  let mine = null;   // the song that was playing when it was touched: the slider stays inside it
  song.addEventListener("pointerdown", () => { mine = songNow(cd); }, true);
  slider(song, k => mine.at + Math.min(k * (mine.end - mine.at), mine.end - mine.at - 500), d => { const s = songNow(cd); keepOn({ ...on, ran: Math.max(s.at, Math.min(s.end - 500, ran() + d * 5000)), run: on.run ? Date.now() : 0 }); });
  slider(album, k => { let n = 0; while (n < l.length - 1 && k * all >= begins[n + 1]) n++; return begins[n]; }, skip);   // lands at the beginning of a song, as the CD player does
}
// to the next song, or back: to the start of this one, or to the one before when this one has only just begun
function skip(way) {
  const cd = onNow(), s = cd && songNow(cd); if (!s) return; const to = t => keepOn({ ...on, ran: t, run: on.run ? Date.now() : 0 });
  if (way > 0) return s.n === s.of - 1 ? ended(cd) : to(s.end);
  if (ran() - s.at > 4000 || !s.n) return to(s.at); to(s.at - discsOf(cd).flat()[s.n - 1][1] * 1000);
}
// the album has ended: asks for stars if it has none yet
function ended(cd, late) {
  const view = sheet?.kind === "playing" && $("#sheet .listen"), show = !late && !still() && !document.hidden && (view || $("#shade").hidden), me = sheet;
  playedOut = show && !view ? cd : null; keepOn(null); playedOut = null; if (!cd.stars) askLater.set({ id: cd.id, at: Date.now() });
  if (view) show ? encase(cd, view).then(() => { if (sheet === me) leave(); }) : leave();
  if (cd.stars && !late && !document.hidden) setTimeout(() => { if (!on) toast(`${cd.title} has finished`); }, !show ? 0 : view ? 1900 : 1500);
}
let playedOut = null;   // the CD that has just played to its end, while the bar goes away
// the disc slows down, and its case slides over it
async function encase(cd, view) {
  view.querySelectorAll(".keys,.track-time,.slide-album,#nolog").forEach(x => { x.inert = true; }); const t = view.querySelector(".turn"), s = document.createElement("span"); s.className = "sleeve"; s.setAttribute("aria-hidden", "true"); s.innerHTML = art(cd); t.append(s); platter.turn(false, [view]);
  s.animate([{ transform: "translateX(-140%)" }, { transform: "none" }], { duration: 460, delay: 700, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" });
  t.querySelector(".disc").animate([{ scale: "1" }, { scale: ".9" }], { duration: 300, delay: 700, easing: "ease-out", fill: "both" }); t.animate([{ scale: "1" }, { scale: "1.04" }, { scale: "1" }], { duration: 220, delay: 1130, easing: "ease-out" });
  await wait(1600);
}
// the bar comes up from behind the tabs, once it can be seen, and goes back down there
let due = false, first = true;
function rise() {
  if (!due) return; due = false; if (!still()) $("#playing").animate([{ translate: "0 calc(100% + 12px)" }, { translate: "0 -5px", offset: .7 }, { translate: "0 0" }], { duration: 420, delay: 60, easing: "cubic-bezier(.3,.7,.3,1)", fill: "backwards" });
}
function sinkBar(bar) {
  $(".leaving")?.remove(); const r = bar.getBoundingClientRect(), app = $("#app").getBoundingClientRect(); if (still() || document.hidden || !$("#shade").hidden || !r.width) return;
  const el = bar.cloneNode(false); el.append(...bar.childNodes); el.classList.add("leaving"); el.inert = true; el.setAttribute("aria-hidden", "true"); el.style.cssText = `left:${r.left - app.left}px;top:${r.top - app.top}px;width:${r.width}px;height:${r.height}px`; $("nav").before(el);
  let after = 0; if (playedOut) {
    after = 1000; platter.turn(false, [el]); const s = document.createElement("span"); s.className = "sleeve"; s.innerHTML = art(playedOut); el.querySelector(".mini").append(s);
    s.animate([{ transform: "translateX(-140%)" }, { transform: "none" }], { duration: 320, delay: 500, easing: "ease-out", fill: "backwards" });
  }
  el.animate([{ translate: "0 0" }, { translate: "0 calc(100% + 12px)" }], { duration: 260, delay: after, easing: "ease-in", fill: "both" }).finished.catch(() => {}).then(() => el.remove());
}
function stopOn() {
  const cd = onNow(), was = on && { ...on, ran: ran() }, most = cd && lengthOf(cd) && was.ran > lengthOf(cd) * .8; keepOn(null); if (sheet?.kind === "playing") leave(); if (!cd) return;
  if (most && !cd.stars) askLater.set({ id: cd.id, at: Date.now() });   // nearly all of it was played; asked once Undo has gone
  toast(`Stopped ${cd.title}`, () => { askLater.set(null); keepOn({ ...was, run: was.run ? Date.now() : 0 }); });
}
const askLater = { get: () => { try { return JSON.parse(localStorage.getItem("cd-shelf-ask")); } catch { return null; } }, set: v => { try { v ? localStorage.setItem("cd-shelf-ask", JSON.stringify(v)) : localStorage.removeItem("cd-shelf-ask"); } catch {} } };
const askGone = () => { const a = $("#ask"); if (!a.hidden) { a.hidden = true; a.innerHTML = ""; } };
// true when it is asking. The question waits for a calm moment, for a day at most
function askStars() {
  const q = askLater.get(); if (!q) return false; const cd = items.find(x => x.id === q.id), a = $("#ask");
  if (!cd || cd.status !== "own" || cd.stars || Date.now() - q.at > DAY) { askLater.set(null); return false; }
  a.innerHTML = `<p>How was ${esc(cd.title)}?</p><button class="later" aria-label="Not now">×</button>${starRow(0)}`; a.hidden = false;
  a.querySelector(".later").onclick = () => { askLater.set(null); askGone(); };
  a.querySelectorAll("[data-star]").forEach((b, i, all) => b.onclick = async () => {
    if (a.dataset.busy) return; a.dataset.busy = 1; const n = i + 1; all.forEach((x, k) => x.classList.toggle("on", k < n)); popStars([...all].slice(0, n)); if (n === 5 && !still()) stars(b);
    askLater.set(null); try { await put({ ...newest(cd), stars: n }); await wait(still() ? 300 : 700); askGone(); if ($("#toast").hidden && !sheet) toast(`You gave ${cd.title} ${starred(n)}`, () => { const { stars: out, ...rest } = newest(cd); put(rest).catch(() => {}); }); } catch { askGone(); } finally { delete a.dataset.busy; }
  });
  if (!still()) a.animate([{ transform: "translateY(24px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "ease-out" });
  return true;
}
// how far it is, in words and as a line; both are left out when the length of the album is not known
function progress(cd) {
  const all = lengthOf(cd), gone = Math.floor(ran() / 6e4), k = all ? Math.min(1, ran() / all) : 0;
  return { all, k, words: (on.run ? "" : "Paused, ") + (all ? `${Math.min(gone, Math.round(all / 6e4))} of ${Math.round(all / 6e4)} min` : `${gone} min`) };
}
// the name of the song: the old one slides out and the new one in, the way you skipped. Not while a slider is held, when names fly by
function songName(el, t, n, album) {
  const was = el.dataset.t, key = album + "|" + n; if (was === t && el.dataset.n === key) return; const [of, old] = (el.dataset.n || "").split("|"), way = n < +old ? -1 : 1; el.dataset.t = t; el.dataset.n = key; el.classList.add("swap");
  el.innerHTML = t ? `<span>${esc(t)}</span>` : ""; if (!was || !t || of !== String(album) || scrub !== null || still() || document.hidden) return;
  const old2 = document.createElement("span"), o = { duration: 280, easing: "cubic-bezier(.3,.7,.3,1)" }; old2.className = "old"; old2.setAttribute("aria-hidden", "true"); old2.textContent = was; el.append(old2);
  el.firstElementChild.animate([{ translate: `${way * 60}%`, opacity: 0 }, { translate: "0", opacity: 1 }], o); old2.animate([{ translate: "0", opacity: 1 }, { translate: `${way * -60}%`, opacity: 0 }], { ...o, fill: "forwards" }).finished.catch(() => {}).then(() => old2.remove());
}
const write = (el, t) => { if (el.textContent !== t) el.textContent = t; };
// The disc turns like in a CD player: it takes a moment to get up to speed, and runs out slowly. All discs on screen turn as one.
const platter = (() => {
  const ROUND = 4000; let speed = 0, goal = 0, from = 0, since = 0, next = 0, live = new Map(), last = 0;
  const each = f => { for (const [el, a] of live) if (el.isConnected) f(a); else { last = a.currentTime || last; a.cancel(); live.delete(el); } };
  const set = v => { speed = v; each(a => { if (v) { a.playbackRate = v; if (a.playState !== "running") a.play(); } else a.pause(); }); };
  const step = now => {
    next = 0; const k = Math.min(1, Math.max(0, now - since) / (goal ? 900 : 1300)), e = 1 - (1 - k) ** 2;
    set(k === 1 ? goal : Math.max(.01, from + (goal - from) * e)); if (k < 1) next = requestAnimationFrame(step);
  };
  const add = box => {
    const el = box && box.querySelector(".disc .art"); if (!el || live.has(el) || still()) return;
    let t = last; each(a => { t = a.currentTime || t; });
    const a = el.animate([{ transform: "rotate(0)" }, { transform: "rotate(1turn)" }], { duration: ROUND, iterations: Infinity }); a.currentTime = t; if (speed) a.playbackRate = speed; else a.pause(); live.set(el, a);
  };
  return { add, turn: (run, boxes) => { each(() => {}); boxes.forEach(add); const to = run ? 1 : 0; if (to === goal) return; goal = to; from = speed; since = performance.now(); if (!next) next = requestAnimationFrame(step); } };
})();
// the disc shrinks into the listening bar, or grows out of it; both places stay empty until it is there
let hops = 0; const hopped = () => { hops++; document.querySelectorAll(".hop").forEach(x => x.remove()); document.querySelectorAll(".hopping").forEach(x => x.classList.remove("hopping")); };
function hop(a, b) {
  hopped(); const cd = onNow(), p = a?.getBoundingClientRect(), q = b?.getBoundingClientRect(); if (!cd || still() || !p?.width || !q?.width) return;
  const big = Math.max(p.width, q.width), me = hops, el = document.createElement("span"); el.className = "hop"; el.setAttribute("aria-hidden", "true"); el.style.width = el.style.height = big + "px"; el.innerHTML = discOf(cd); $("#app").append(el); platter.add(el);
  a.classList.add("hopping"); b.classList.add("hopping"); const at = r => `translate(${r.left}px,${r.top}px) scale(${r.width / big})`, down = q.width < p.width;
  el.animate([{ transform: at(p) }, { transform: at(q) }], { duration: down ? 440 : 480, easing: "cubic-bezier(.35,.75,.25,1)", fill: "forwards" }).finished.then(() => { if (me !== hops) return; hopped(); if (down && b.isConnected) b.parentElement.animate([{ transform: "scale(1)" }, { transform: "scale(1.14)", offset: .4 }, { transform: "none" }], { duration: 240, easing: "ease-out" }); }).catch(() => {});
}
function showPlaying() {
  const bar = $("#playing"), cd = onNow(), view = sheet?.kind === "playing" && $("#sheet .listen"); if (!ready) return;
  lock.sync(); if (!cd && bar.dataset.of) sinkBar(bar); if (cd && bar.hidden) { $(".leaving")?.remove(); due = !first; } first = false; bar.hidden = !cd; if (!cd) { due = false; bar.innerHTML = ""; delete bar.dataset.of; return; }
  const p = progress(cd), song = songNow(cd), of = [cd.id, cd.title, cd.artist, cover(cd), cd.discPhoto?.length, !!song].join("|");
  // over by itself once the whole album has played, with a little to spare; without a length, after three hours. A pause lasts half a day at most
  if (on.run && p.all && ran() > p.all + 3e4) return ended(cd, ran() > p.all + 6e5);
  if (on.run ? !p.all && ran() > 108e5 : Date.now() - (on.seen || on.at) > DAY / 2) { keepOn(null); if (view) leave(); return; }
  if (bar.dataset.of !== of) {
    bar.dataset.of = of; bar.innerHTML = `<button class="open"><span class="mini" aria-hidden="true">${discOf(cd)}</span><span><b></b><small></small></span></button>${song ? `<button class="key" data-key="back" aria-label="Song before">${keyIcon("back")}</button>` : ""}<button class="key" data-key="pause"></button>${song ? `<button class="key" data-key="next" aria-label="Next song">${keyIcon("next")}</button>` : ""}<button class="key" data-key="stop" aria-label="Stop listening">${keyIcon("stop")}</button><div class="far" aria-hidden="true"><i></i></div>`;
    bar.querySelector(".open").onclick = () => nowPlaying(onNow(), true); bar.querySelector("[data-key=pause]").onclick = pauseOn; bar.querySelector("[data-key=stop]").onclick = stopOn; if (song) { bar.querySelector("[data-key=next]").onclick = () => skip(1); bar.querySelector("[data-key=back]").onclick = () => skip(-1); }
  }
  const label = `Now playing: ${song ? song.title + ", from " : ""}${cd.title} by ${cd.artist}. Open`, o = bar.querySelector(".open"); if (o.getAttribute("aria-label") !== label) o.setAttribute("aria-label", label);
  if (due && $("#shade").hidden) rise(); songName(bar.querySelector("b"), song ? song.title : cd.title, song ? song.n : 0, cd.id); write(bar.querySelector("small"), song ? `${on.run ? "" : "Paused, "}${mmss(ran() - song.at)} / ${mmss(song.end - song.at)}, ${cd.title}` : `${cd.artist}, ${on.run ? p.words : p.words.toLowerCase()}`);
  for (const box of [bar, view]) if (box) {
    box.classList.toggle("paused", !on.run); const b = box.querySelector("[data-key=pause]"), k = on.run ? "pause" : "play", far = box.querySelector(".far");
    if (b.dataset.is !== k) { const had = b.dataset.is; b.dataset.is = k; morph(b, k, had); b.setAttribute("aria-label", on.run ? "Pause" : "Resume"); }
    far.hidden = !p.all || box === view; far.firstElementChild.style.transform = `scaleX(${p.k.toFixed(4)})`;
  }
  platter.turn(!!on.run, [bar, view]);
  if (!view) return;
  write($("#gone"), song ? `Song ${song.n + 1} of ${song.of}, ${p.words.toLowerCase()}` : p.words); songName($("#song"), song ? song.title : "", song ? song.n : 0, cd.id); const sl = view.querySelector(".slide-song"); if (!song || !sl) return;
  const t = ran() - song.at, long = song.end - song.at, k = Math.min(1, t / long); write($("#t-now"), mmss(t)); write($("#t-all"), mmss(long));
  sl.children[1].style.transform = `scaleX(${k.toFixed(4)})`; sl.children[2].style.left = (k * 100).toFixed(2) + "%"; sl.setAttribute("aria-valuemax", Math.round(long / 1000)); sl.setAttribute("aria-valuenow", Math.floor(t / 1000)); sl.setAttribute("aria-valuetext", `${mmss(t)} of ${mmss(long)}`);
  const al = view.querySelector(".slide-album"); al.setAttribute("aria-valuenow", song.n + 1); al.setAttribute("aria-valuetext", `${song.n + 1}. ${song.title}`);
  [...al.children].forEach((x, i) => { const v = `scaleX(${i < song.n ? 1 : i > song.n ? 0 : k.toFixed(3)})`; if (x.firstElementChild.style.transform !== v) x.firstElementChild.style.transform = v; });
}
setInterval(() => { if (on && (!document.hidden || lock.live())) showPlaying(); }, 500);

// ---------- finding the CD of a song that is playing ----------
// A web page may not use the phone's Shazam itself, but it can start a shortcut that does. The shortcut "CD Shelf" lets Shazam listen and
// copies the title and the artist, one under the other; the app reads them after a tap, because a phone lets no page look at what was copied by itself.
const ear = {
  get: () => { try { return JSON.parse(localStorage.getItem("cd-shelf-ear")) || {}; } catch { return {}; } },   // set: the shortcut was added; since: it was started and its answer is still to come
  put: v => { try { localStorage.setItem("cd-shelf-ear", JSON.stringify({ ...ear.get(), ...v })); } catch {} },
  waiting: () => Date.now() - (ear.get().since || 0) < 6e5,
};
const goTo = url => { const a = document.createElement("a"); a.href = url; document.body.append(a); a.click(); a.remove(); };
function hearIt() {
  const back = encodeURIComponent("webapp://" + location.host + location.pathname);   // brings the app back by itself where the phone can do that
  ear.put({ set: true, since: Date.now() }); songSheet(); goTo(`shortcuts://x-callback-url/run-shortcut?name=CD%20Shelf&x-success=${back}&x-cancel=${back}`);
}
// what was copied: the title and the artist on two lines, or "Title by Artist"; null when it does not look like a song
function heardAs(text) {
  const l = String(text || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean); if (!l.length || l.length > 4 || l[0].length > 200 || /^\w+:\/\//.test(l[0])) return null;
  if (l[1] && !/^\w+:\/\//.test(l[1])) return { title: l[0], artist: l[1] };
  const m = l[0].match(/^(.+)\s(?:by|[-–—])\s(.+)$/i); return m ? { title: m[1], artist: m[2] } : null;
}
const EAR = () => `<span class="ear" aria-hidden="true">${$("#listen").innerHTML}</span>`;
const typedSong = v => `<form id="songform" class="wish"><h3>Or type the song</h3><label>Song<input id="s-title" required maxlength="150" autocomplete="off" value="${esc(v?.title)}"></label><label>Artist<input id="s-artist" required maxlength="150" autocomplete="off" value="${esc(v?.artist)}"></label><button class="alt">Find the CD</button></form>`;
const bindSong = () => { $("#songform").onsubmit = e => { e.preventDefault(); findSong({ title: $("#s-title").value.trim(), artist: $("#s-artist").value.trim() }); }; };
function songSheet(setup = !ear.get().set, say = "") {
  const me = sheet = { kind: "song", stop: () => ear.put({ since: 0 }) };
  if (setup) {
    open(bar("What song is this?") + `<div class="body">${EAR()}<p class="say">Your iPhone's Shazam can listen to the music around you, for free. CD Shelf then opens the CD that the song is on. Set it up once, in the Shortcuts app:</p><ol class="steps"><li>Open <b>Shortcuts</b> with the button below. An empty shortcut appears.</li><li>Tap the search field, type <b>Shazam</b> and tap <b>Shazam It</b>. On some iPhones it is called <b>Recognize Music</b>.</li><li>Search for <b>Text</b> and tap <b>Text</b>. Tap inside its box, and above the keyboard tap <b>Shazam Media</b>. Press return on the keyboard and tap <b>Shazam Media</b> once more, so there are two, one under the other.</li><li>Tap the first one and choose <b>Title</b>. Tap the second one and choose <b>Artist</b>.</li><li>Search for <b>Copy</b> and tap <b>Copy to Clipboard</b>.</li><li>Tap the name at the top, choose <b>Rename</b>, type <b>CD Shelf</b> and tap Done.</li></ol><button class="big" id="s-open">Open Shortcuts</button><button class="alt" id="s-try">I added it, try it now</button>${typedSong()}</div>`);
    $("#s-open").onclick = () => goTo("shortcuts://create-shortcut"); $("#s-try").onclick = hearIt;
  } else {
    const wait = ear.waiting();
    open(bar("What song is this?") + `<div class="body">${EAR()}<p class="say" id="s-say" role="status">${esc(say) || (wait ? "When Shazam has found the song, come back here and tap the button. If your iPhone asks, tap Paste." : "Let Shazam listen to the music around you.")}</p><button class="${wait ? "big" : "alt"}" id="s-read">Show me the CD</button><button class="${wait ? "alt" : "big"}" id="s-again">${wait ? "Listen again" : "Listen"}</button>${typedSong()}<button class="link more" id="s-help">How to set up the shortcut</button></div>`);
    $("#s-again").onclick = hearIt; $("#s-help").onclick = () => songSheet(true);
    $("#s-read").onclick = async () => {
      let text; try { text = await navigator.clipboard.readText(); } catch { if (sheet === me) $("#s-say").textContent = "The song could not be read. Tap the button again and then tap Paste, or type the song below."; return; }
      if (sheet !== me) return; const s = heardAs(text); if (!s) { $("#s-say").textContent = "There is no song to read yet. Tap Listen again, or check the shortcut: it should copy the title and the artist, one under the other."; return; }
      findSong(s);
    };
  }
  bindSong(); $("#sheet [data-close]").focus({ preventScroll: true });
}
async function findSong(s) {
  const me = sheet = { kind: "song" }, here = () => sheet === me; ear.put({ since: 0 });
  const show = html => { open(bar("What song is this?") + `<div class="body"><p class="say heard"><b>${esc(s.title)}</b>${esc(s.artist)}</p>${html}<button class="alt" id="s-more">Find another song</button></div>`); $("#s-more").onclick = () => songSheet(false); };
  const alike = (a, b) => same(a, b) || music.flat(a.title) !== "" && music.flat(a.title) === music.flat(b.title) && music.byThem(a.artist, b.artist);
  const has = cd => music.byThem(cd.artist, s.artist) && (discsOf(cd) || []).flat().some(x => music.sameSong(x[0], s.title));
  const go = cd => { const mine = kept().find(x => x.id === cd.id); close(); detail(mine || { ...cd, sample: true }); toast(`${s.title} is on this CD${!mine ? "" : mine.status === "own" ? ", and you own it" : ", and it is on your wishlist"}`); };
  const choose = (l, title) => { show(`<h3>${title}</h3>${l.map((c, i) => { const mine = kept().find(x => x.id === c.id); return `<div class="row">${c.mbid && !mine && !cover(c) ? `<span class="art" data-song="${i}"><img src="${esc(music.thumb(c.mbid))}" alt="" loading="lazy"></span>` : art(c)}<div><b>${esc(c.title)}</b><span>${esc([c.artist, c.year].filter(Boolean).join(", "))}</span></div><button class="pill" data-n="${i}" aria-label="Open ${esc(c.title)}">${mine ? (mine.status === "own" ? "Owned" : "Wanted") : "Open"}</button></div>`; }).join("")}`); $("#sheet .body").onclick = e => { const b = e.target.closest("[data-n]"); if (b) go(l[b.dataset.n]); }; $("#sheet .body").querySelectorAll("[data-song] img").forEach(x => { const c = l[x.parentElement.dataset.song]; x.addEventListener("error", e => { e.stopPropagation(); x.parentElement.outerHTML = art(c); }); }); };
  // your own CDs first, then your wishlist: neither needs the internet
  for (const st of ["own", "want"]) { const l = items.filter(x => x.status === st && has(x)); if (l.length === 1) return go(l[0]); if (l.length) return choose(l, st === "own" ? "It is on these CDs of yours" : "It is on these CDs you want"); }
  show(`<p class="note" role="status" style="margin:0">Looking for the CD…</p>`);
  let l; try { l = await music.song(s, here); } catch { if (here()) { show(`<p class="say">The search did not work. Check your connection and try again.</p><button class="big" id="s-retry">Try again</button>`); $("#s-retry").onclick = () => findSong(s); } return; }
  if (!here()) return;
  const known = l.map(c => kept().find(x => alike(x, c)) || CATALOG.find(x => alike(x, c)) || { ...c, id: "sug-" + norm(c.artist + c.title) }), mine = known.find(c => kept().some(x => x.id === c.id && x.status === "own")) || known.find(c => kept().some(x => x.id === c.id));
  if (mine) return go(mine); if (known.length === 1) return go(known[0]); if (known.length) return choose(known, "It is on these CDs");
  show(`<p class="say">No CD with this song was found. It may only be out as a single.</p><button class="big" id="s-name">Search by artist</button>`); $("#s-name").onclick = () => addSheet(s.artist, "want");
}
$("#listen").onclick = () => { if (!ready) return; ear.get().set ? ear.waiting() ? songSheet() : hearIt() : songSheet(true); };

// ---------- the lock screen (a trial, off until it is turned on in Settings) ----------
// A phone shows the song and its buttons only for an app that plays sound, and it puts the app to sleep otherwise. The CD plays elsewhere,
// so the app plays silence: one track that goes round, never changed, because a locked iPhone may not start another one.
const lock = (() => {
  const can = "mediaSession" in navigator && "MediaMetadata" in window, ms = navigator.mediaSession; let el = null, url = "", told = "", where = null, set = false;
  const wanted = () => { try { return can && localStorage.getItem("cd-shelf-lock") === "on"; } catch { return false; } };
  const silence = () => {   // a minute of it, as a small sound file
    const rate = 8000, size = rate * 60 * 2, b = new ArrayBuffer(44 + size), v = new DataView(b), say = (at, t) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    say(0, "RIFF"); v.setUint32(4, 36 + size, true); say(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); say(36, "data"); v.setUint32(40, size, true);
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
  };
  const jump = t => { const cd = onNow(), s = cd && songNow(cd); if (s) keepOn({ ...on, ran: Math.max(s.at, Math.min(s.end - 500, s.at + t * 1000)), run: on.run ? Date.now() : 0 }); };
  // an iPhone forgets buttons that were set before the sound began, and shows "10 seconds" instead of skip when it is left to choose
  const buttons = () => {
    const songs = !!(onNow() && songNow(onNow())), acts = { play: () => { if (on && !on.run) pauseOn(); else play(); }, pause: () => { if (on?.run) pauseOn(); }, stop: null, seekbackward: null, seekforward: null, seekto: songs ? e => jump(e.seekTime) : null, previoustrack: songs ? () => skip(-1) : null, nexttrack: songs ? () => skip(1) : null };
    for (const [k, f] of Object.entries(acts)) try { ms.setActionHandler(k, f); } catch {}
  };
  const play = () => el?.play().catch(() => {});   // not allowed before the first tap after opening the app: the next tap tries again
  const off = () => {
    if (!set) return; set = false; told = ""; where = null; el.pause(); el.removeAttribute("src"); el.load();
    ms.metadata = null; ms.playbackState = "none"; try { ms.setPositionState(); } catch {} for (const k of ["play", "pause", "seekto", "previoustrack", "nexttrack"]) try { ms.setActionHandler(k, null); } catch {}
    if (navigator.audioSession) try { navigator.audioSession.type = "auto"; } catch {}
  };
  const tell = (cd, song) => {
    const pic = cover(cd) || "icon-512.png";
    ms.metadata = new MediaMetadata({ title: song ? song.title : cd.title, artist: cd.artist, album: cd.title, artwork: [{ src: new URL(pic, location.href).href, sizes: "512x512" }] });
  };
  // called whenever the bar is drawn; it only talks to the phone when something changed
  const sync = () => {
    const cd = on && onNow(); if (!cd || !wanted()) return off(); if (scrub !== null) return;
    const song = songNow(cd), key = [cd.id, cd.title, cd.artist, cover(cd), song?.n].join("|"), run = !!on.run;
    if (!set) {
      set = true; if (navigator.audioSession) try { navigator.audioSession.type = "playback"; } catch {}
      if (!el) { el = document.createElement("audio"); el.loop = true; el.setAttribute("playsinline", ""); el.onplaying = () => { if (set) { buttons(); told = ""; where = null; sync(); } }; el.ontimeupdate = () => { if (document.hidden && on) showPlaying(); }; document.body.append(el); }
      el.src = url ||= silence(); buttons();
    }
    if (told !== key) { told = key; where = null; tell(cd, song); buttons(); }
    const state = run ? "playing" : "paused"; if (ms.playbackState !== state) { ms.playbackState = state; where = null; if (run) play(); else el.pause(); }
    if (!song) { if (where === null) { where = 0; try { ms.setPositionState(); } catch {} } return; }
    const t = Math.max(0, (ran() - song.at) / 1000), long = (song.end - song.at) / 1000, expect = where && where.t + (run ? (Date.now() - where.at) / 1000 : 0);
    if (!where || Math.abs(expect - t) > 1.5) { where = { t, at: Date.now() }; try { ms.setPositionState({ duration: long, position: Math.min(t, long), playbackRate: 1 }); } catch {} }
  };
  const again = () => { if (set && on?.run && el.paused) play(); };
  if (can) { document.addEventListener("click", again); document.addEventListener("visibilitychange", () => { if (!document.hidden) again(); }); }
  return { can, wanted, sync, live: () => set, choose: v => { try { localStorage.setItem("cd-shelf-lock", v ? "on" : "off"); } catch { return false; } sync(); return true; } };
})();
document.addEventListener("visibilitychange", () => { if (on && !document.hidden) showPlaying(); });
function nowPlaying(cd, grow, song = -1) {
  const was = newest(cd), last = played(was).at(-1); let saved = Promise.resolve();
  if (on?.id !== was.id) {
    const again = last && Date.now() - last < 30 * 6e4, at = again ? last : Date.now(); on = { id: was.id, at, run: Date.now(), ran: 0 };   // begun again within half an hour: still the same listen
    if (!again) saved = put({ ...was, plays: [...played(was), at] });
  }
  if (song >= 0) on = { ...on, run: Date.now(), ran: discsOf(was).flat().slice(0, song).reduce((t, x) => t + x[1] * 1000, 0) };
  const at = on.at; sheet = { kind: "playing" }; const me = sheet;
  open(bar("Now playing") + `<div class="body listen"><div class="turn">${discOf(was)}</div><div><b>${esc(cd.title)}</b><p class="by">${esc(cd.artist)}</p></div><p class="song" id="song"></p>${songNow(was) ? `<div class="track-time"><div class="slide-song" role="slider" tabindex="0" aria-label="Place in the song" aria-valuemin="0"><u></u><i></i><em></em></div><span id="t-now"></span><span id="t-all"></span></div><div class="slide-album" role="slider" tabindex="0" aria-label="Song on the album" aria-valuemin="1" aria-valuemax="${songNow(was).of}">${discsOf(was).flat().map(x => `<s style="flex-grow:${x[1]}"><i></i></s>`).join("")}</div>` : ""}<div class="far" aria-hidden="true" hidden><i></i></div><p class="tip" id="gone"></p><div class="keys">${songNow(was) ? `<button class="alt" data-key="back" aria-label="Song before">${keyIcon("back")}</button>` : ""}<button class="alt" data-key="pause"></button>${songNow(was) ? `<button class="alt" data-key="next" aria-label="Next song">${keyIcon("next")}</button>` : ""}<button class="alt" data-key="stop" aria-label="Stop listening">${keyIcon("stop")}</button></div><p class="tip" role="status" id="since">Playing since ${clock(at)}</p><button class="link" id="nolog">Don't count this one</button></div>`);
  booklet(was); $("#sheet").classList.add("full"); $("#sheet [data-close]").focus({ preventScroll: true }); keepOn(on); sliders(was);
  $("#sheet [data-key=pause]").onclick = pauseOn; $("#sheet [data-key=stop]").onclick = stopOn; for (const [k, way] of [["next", 1], ["back", -1]]) { const b = $(`#sheet [data-key=${k}]`); if (b) b.onclick = () => skip(way); }
  if (grow) hop($("#playing .disc"), $("#sheet .turn .disc"));   // out of the bar
  else if (!still()) { $("#sheet .turn").animate([{ transform: "scale(.5) rotate(-160deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)" }); $("#sheet .paper").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); }
  saved.then(() => { if (sheet === me) $("#since").textContent = `Playing since ${clock(at)}. Played ${times(played(newest(cd)).length)} so far.`; }).catch(() => { if (on?.at === at) keepOn(null); if (sheet === me) leave(); });
  $("#nolog").onclick = async e => { const b = e.currentTarget; b.disabled = true; try { await saved; await forget(cd, at); keepOn(null); if (sheet === me) leave(); toast("This one is not in your diary"); } catch { b.disabled = false; } };
}
// the two cards for the diary in Stats
function diaryPart(own, card) {
  const heard = own.filter(c => played(c).length), total = heard.reduce((t, c) => t + played(c).length, 0), best = [...heard].sort((a, b) => played(b).length - played(a).length || played(b).at(-1) - played(a).at(-1)).slice(0, 3);
  if (!total) return card("heard", "Your listening diary", "Nothing here yet.", `<p class="say">When you put on a CD, open it here and tap <b>I'm listening to this</b>. Your most played CDs and the ones you forgot about will show up here.</p>`);
  // never played first, then those played longest ago; one from the last two weeks is not forgotten
  const late = own.filter(c => !played(c).length || Date.now() - played(c).at(-1) > 14 * DAY).sort((a, b) => (played(a).at(-1) || 0) - (played(b).at(-1) || 0) || (a.added || 0) - (b.added || 0)).slice(0, 3);
  return card("heard", "Most played", `You played ${total === 1 ? "one CD" : `CDs ${times(total)}`} so far.`, `<div class="ranks heard">${best.map((c, i) => `<button type="button" data-cd="${esc(c.id)}" style="--i:${i}" aria-label="${esc(c.title)}, played ${times(played(c).length)}. Open it">${art(c)}<span>${esc(c.title)}<small>${esc(c.artist)}</small></span><b>${played(c).length}×</b></button>`).join("")}</div><button class="alt" id="todiary" style="margin-top:12px">Open the diary</button>`)
    + (late.length ? card("waiting", "Waiting for a listen", "Not played in a while, or not yet.", `<div class="three">${late.map(c => `<button type="button" data-cd="${esc(c.id)}" aria-label="${esc(c.title)}. Open it">${art(c)}<span>${esc(c.title)}</span><small>${played(c).length ? "Last " + onThe(played(c).at(-1)) : "Not played yet"}</small></button>`).join("")}</div>`) : "");
}
function diarySheet() {
  sheet = { kind: "diary" }; const all = items.filter(x => x.status === "own").flatMap(c => played(c).map(t => [t, c])).sort((a, b) => b[0] - a[0]), MOST = 300, days = new Map();
  for (const x of all.slice(0, MOST)) { const k = new Date(x[0]).setHours(0, 0, 0, 0); days.set(k, [...(days.get(k) || []), x]); }
  const name = t => { const n = daysAgo(t); return n < 1 ? "Today" : n === 1 ? "Yesterday" : dayName(t); };
  open(bar("Listening diary") + `<div class="body days"><button class="link more" id="back">‹ Stats</button>${all.length ? "" : `<p class="note">Nothing here yet.</p>`}${[...days].map(([d, l]) => `<section><h3>${name(d)}<small>${daysAgo(d) < 7 ? new Date(d).toLocaleDateString("en-US", { weekday: "long" }) : ""}</small></h3>${l.map(([t, c]) => `<div class="row">${art(c)}<div><b>${esc(c.title)}</b><span>${esc(c.artist)}, ${clock(t)}</span></div><button class="out" data-at="${t}" data-of="${esc(c.id)}" aria-label="Take ${esc(c.title)} at ${clock(t)} out of the diary">×</button></div>`).join("")}</section>`).join("")}${all.length > MOST ? `<p class="note">Showing the last ${MOST}.</p>` : ""}</div>`);
  $("#back").onclick = () => { part = "diary"; statsSheet(); }; $("#back").focus({ preventScroll: true });
  $("#sheet .days").onclick = async e => {
    const b = e.target.closest("[data-at]"); if (!b) return; const cd = items.find(x => x.id === b.dataset.of); if (!cd) return;
    const redo = () => { if (sheet?.kind !== "diary") return; const y = $("#sheet .body").scrollTop; diarySheet(); $("#sheet .body").scrollTop = y; };
    const t = +b.dataset.at; try { await forget(cd, t); redo(); toast(`Took ${cd.title} out of the diary`, () => { const c = newest(cd); put({ ...c, plays: [...new Set([...played(c), t])].sort((x, y) => x - y) }).then(redo).catch(() => {}); }); } catch {}
  };
}
// ---------- your rating: up to five stars ----------
const rated = n => n ? `${n} of 5 stars` : "Tap a star to rate it";
const starRow = have => `<div class="rate" role="group" aria-label="Your rating"><div>${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" aria-label="${starred(n)}" aria-pressed="${n === have}" class="${n <= have ? "on" : ""}"><svg viewBox="0 0 22 22" aria-hidden="true"><path d="${STAR}"/></svg></button>`).join("")}</div></div>`;
const rating = cd => starRow(cd.stars || 0).replace(/<\/div>$/, `<p role="status">${rated(cd.stars)}</p></div>`);
const popStars = l => { if (!still()) l.forEach((x, k) => x.firstElementChild.animate([{ transform: "scale(.6)" }, { transform: "scale(1.3) rotate(8deg)", offset: .5 }, { transform: "none" }], { duration: 300, delay: k * 45, easing: "ease-out", fill: "backwards" })); };
function bindRating(cd) {
  const box = $("#sheet .rate"), all = [...box.querySelectorAll("button")];
  const show = n => { all.forEach((b, i) => { b.classList.toggle("on", i < n); b.setAttribute("aria-pressed", i + 1 === n); }); box.lastElementChild.textContent = rated(n); };
  all.forEach((b, i) => b.onclick = async () => {
    const was = newest(cd), old = was.stars || 0, n = old === i + 1 ? 0 : i + 1; show(n);   // the same star again takes the rating away
    popStars(all.slice(0, n));
    if (n === 5 && !still()) stars(b);
    const { stars: gone, ...rest } = was; try { await put(n ? { ...rest, stars: n } : rest); cd.stars = n || undefined; } catch { show(old); }
  });
}
// ---------- wishlist: most wanted, price and notes ----------
const wishes = cd => `<div class="wish"><button type="button" class="alt" id="top" aria-pressed="${!!cd.top}"><span aria-hidden="true">★</span> Most wanted</button><label>Price<input id="w-price" maxlength="40" placeholder="Such as $12" value="${esc(cd.price)}"></label><label>Notes<textarea id="w-note" maxlength="500" rows="2" placeholder="Such as where you saw it">${esc(cd.note)}</textarea></label></div>`;
function bindWishes(cd) {
  let later; const save = change => {
    Object.assign(cd, change); const now = items.find(x => x.id === cd.id); if (!now) return;   // removed meanwhile
    return put({ ...now, ...(cd.spotify ? { spotify: cd.spotify } : {}), ...change }).catch(() => {});
  };
  $("#top").onclick = e => { const on = !cd.top; e.currentTarget.setAttribute("aria-pressed", on); save({ top: on }); };
  const text = () => { clearTimeout(later); later = 0; save({ price: price.value.trim(), note: note.value.trim() }); }, price = $("#w-price"), note = $("#w-note");
  for (const x of [price, note]) { x.oninput = () => { cd.price = price.value.trim(); cd.note = note.value.trim(); clearTimeout(later); later = setTimeout(text, 400); }; x.onchange = () => later && text(); }
}
// ---------- sharing the wishlist ----------
const wanted = () => items.filter(x => x.status === "want").sort((a, b) => !!b.top - !!a.top || (b.added || 0) - (a.added || 0));
const about = c => [c.price, c.note].filter(Boolean).join(", ");
const wishText = notes => "My CD wishlist\n\n" + wanted().map(c => `${c.top ? "★ " : "• "}${c.title} by ${c.artist}${notes && about(c) ? ` (${about(c)})` : ""}`).join("\n") + (wanted().some(c => c.top) ? "\n\n★ = most wanted" : "");
const loaded = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
async function wishPicture(notes) {
  const all = wanted(), list = all.slice(0, 48), W = 1080, pad = 48, gap = 30, cols = list.length < 3 ? list.length : 3, size = list.length < 3 ? 400 : (W - pad * 2 - gap * 2) / 3, step = size + (notes ? 158 : 112), top = 190;
  const c = document.createElement("canvas"), g = c.getContext("2d"), probe = document.createElement("i"); c.width = W; c.height = top + Math.ceil(list.length / cols) * step + 70;
  $("#app").append(probe); const color = v => { probe.style.color = `var(--${v})`; return getComputedStyle(probe).color; }, [bg, ink, dim, soft, hot, onhot] = ["bg", "ink", "dim", "soft", "hot", "onhot"].map(color); probe.remove();
  const wide = getComputedStyle($("#title")).fontFamily, plain = getComputedStyle(document.body).fontFamily;
  g.fillStyle = bg; g.fillRect(0, 0, W, c.height);
  if (!simple()) { const s = g.createLinearGradient(0, 0, W, c.height); s.addColorStop(0, soft); s.addColorStop(.5, bg); s.addColorStop(1, soft); g.fillStyle = s; g.fillRect(0, 0, W, c.height); g.strokeStyle = hot; g.globalAlpha = .16; g.lineWidth = 2; for (let r = 60; r < 1500; r += 34) { g.beginPath(); g.arc(W + 40, 60, r, 0, 7); g.stroke(); } g.globalAlpha = 1; }
  const fit = (t, w) => { t = String(t); if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + "…").width > w) t = t.slice(0, -1); return t.trimEnd() + "…"; };
  g.fillStyle = hot; g.font = `${simple() ? 700 : 400} 58px ${wide}`; g.fillText(fit("My CD wishlist", W - pad * 2), pad, 104);
  g.fillStyle = dim; g.font = `30px ${plain}`; g.fillText(`${all.length} CD${all.length === 1 ? "" : "s"}${all.some(x => x.top) ? ", ★ = most wanted" : ""}`, pad, 152);
  const x0 = (W - cols * size - (cols - 1) * gap) / 2;
  for (const [i, cd] of list.entries()) {
    const x = x0 + i % cols * (size + gap), y = top + Math.floor(i / cols) * step, box = document.createElement("div"); box.innerHTML = art(cd);
    const svg = box.querySelector("svg"); if (svg) { svg.setAttribute("xmlns", "http://www.w3.org/2000/svg"); svg.setAttribute("width", 400); svg.setAttribute("height", 400); }
    const pic = await loaded(svg ? "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(svg)) : box.querySelector("img").src);
    g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, y, size, size, 10) : g.rect(x, y, size, size); g.clip(); g.fillStyle = soft; g.fillRect(x, y, size, size);
    if (pic) { const m = Math.min(pic.width, pic.height); g.drawImage(pic, (pic.width - m) / 2, (pic.height - m) / 2, m, m, x, y, size, size); } g.restore();
    if (cd.top) { g.fillStyle = hot; g.beginPath(); g.arc(x + size - 34, y + 34, 26, 0, 7); g.fill(); g.fillStyle = onhot; g.font = `34px ${plain}`; g.textAlign = "center"; g.fillText("★", x + size - 34, y + 46); g.textAlign = "left"; }
    g.fillStyle = ink; g.font = `600 29px ${plain}`; g.fillText(fit(cd.title, size), x, y + size + 40); g.fillStyle = dim; g.font = `27px ${plain}`; g.fillText(fit(cd.artist, size), x, y + size + 75);
    if (notes && about(cd)) { g.fillStyle = ink; g.font = `25px ${plain}`; g.fillText(fit(about(cd), size), x, y + size + 112); }
  }
  if (all.length > list.length) { g.fillStyle = dim; g.font = `30px ${plain}`; g.fillText(`and ${all.length - list.length} more`, pad, c.height - 34); }
  const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", .9)); if (!blob) throw new Error("No picture");
  return new File([blob], "my-cd-wishlist.jpg", { type: "image/jpeg" });
}
function shareSheet() {
  sheet = { kind: "share" }; const some = wanted().some(about);
  open(bar("Share your wishlist") + `<div class="body">${some ? `<label class="check"><input type="checkbox" id="s-notes"> Include prices and notes</label>` : ""}<div id="s-pic"><p class="note" style="margin:0">Making the picture…</p></div><button class="big" id="s-send" disabled>Share the picture</button><button class="alt" id="s-text">Share as text</button><p class="note" id="s-say" role="status" style="margin:0"></p></div>`);
  let file, url, turn = 0; const me = sheet, notes = () => !!$("#s-notes")?.checked, say = t => { if (sheet === me) $("#s-say").textContent = t; };
  // made ready first: the phone only opens its share menu straight after a tap
  const make = async () => {
    const t = ++turn; file = null; $("#s-send").disabled = true;
    try { const f = await wishPicture(notes()); if (t !== turn || sheet !== me) return; file = f; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); $("#s-pic").innerHTML = `<img src="${url}" alt="Your wishlist as a picture">`; $("#s-send").disabled = false; }
    catch { if (t === turn && sheet === me) $("#s-pic").innerHTML = `<p class="note" style="margin:0">The picture could not be made. You can still share the list as text.</p>`; }
  };
  const quit = x => { if (x.name !== "AbortError") say("Sharing did not work. Please try again."); };
  $("#s-send").onclick = async () => {
    if (!file) return; if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (x) { quit(x); } return; }
    const a = document.createElement("a"); a.href = url; a.download = file.name; a.click(); say("The picture was saved to your downloads.");
  };
  $("#s-text").onclick = async () => {
    const text = wishText(notes()); if (navigator.share) { try { await navigator.share({ text }); } catch (x) { quit(x); } return; }
    try { await navigator.clipboard.writeText(text); say("The list was copied. Paste it into a message."); } catch { say("The list could not be copied."); }
  };
  if ($("#s-notes")) $("#s-notes").onchange = make; make();
}
// ---------- scanning a barcode ----------
let reader; const reading = () => reader ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "barcode.js"; s.onload = () => ok(window.readBarcode); s.onerror = () => { reader = null; no(new Error("The reader did not load")); }; document.head.append(s); });
// digits typed or read, made 13 long; "" when the last digit shows that one of them is wrong
function barcode(text) {
  const d = String(text).replace(/\D/g, ""), c = d.padStart(13, "0"); if (d.length < 12 || d.length > 13) return "";
  return [...c].reduce((t, x, i) => t + x * (i % 2 ? 3 : 1), 0) % 10 ? "" : c;
}
// the pixels of a part of a picture or video; "turned" gives them a quarter turn, for a barcode that stands upright
function pixels(from, x, y, w, h, wide, turned) {
  const c = document.createElement("canvas"), k = Math.min(1, wide / (turned ? h : w)), cw = Math.round(w * k), ch = Math.round(h * k); c.width = turned ? ch : cw; c.height = turned ? cw : ch;
  const g = c.getContext("2d", { willReadFrequently: true }); if (turned) { g.translate(ch, 0); g.rotate(Math.PI / 2); } g.drawImage(from, x, y, w, h, 0, 0, cw, ch);
  return g.getImageData(0, 0, c.width, c.height);
}
function scanSheet(status = goal()) {
  const me = sheet = { kind: "scan", status }, here = () => sheet === me;
  open(bar("Scan a CD") + `<div class="body"><div class="cam"><video id="cam" playsinline muted autoplay></video><span></span></div><p class="note" id="scansay" role="status" style="margin:0">Starting the camera…</p><label>Or take a photo of the barcode<input id="scanpic" type="file" accept="image/*" capture="environment"></label><form id="scannum" class="typed"><label>Or type the number under the bars<input id="digits" inputmode="numeric" autocomplete="off" maxlength="20"></label><button class="pill">Find</button></form></div>`);
  const say = t => { if (here()) $("#scansay").textContent = t; }, cam = $("#cam"); let stream, last = "", busy = false;
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const got = code => { stop(); lookUp(code, status); };
  const start = async () => {
    if (busy || stream) return; busy = true;
    try {
      const read = await reading(); if (!navigator.mediaDevices?.getUserMedia) throw new Error("No camera");
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (!here() || document.hidden) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; cam.srcObject = s; await cam.play(); say("Hold the barcode on the back of the CD inside the frame.");
      for (let n = 0; stream === s && here() && !document.hidden; n++) {
        const w = cam.videoWidth, h = cam.videoHeight;
        if (w) {
          // mostly level bars, now and then upright ones; two looks at different moments must agree
          const side = n % 4 === 3, cw = side ? h * .4 : Math.min(w, h * 1.5), ch = side ? h * .9 : h * .36;
          const code = barcode(read(pixels(cam, (w - cw) / 2, (h - ch) / 2, cw, ch, 1200, side), side ? n >> 2 : n));
          if (code && code === last) return got(code); if (code) last = code;
        }
        if (n === 90) say("Not read yet. Try more light, or hold the CD about a hand's length away. You can also take a photo or type the number.");
        await wait(60);
      }
    } catch (e) { say(e.name === "NotAllowedError" ? "The camera is not allowed. You can take a photo of the barcode or type its number instead." : "The camera did not start. You can take a photo of the barcode or type its number instead."); }
    finally { busy = false; if (!here() || document.hidden) stop(); }
  };
  const back = () => { if (!here()) { document.removeEventListener("visibilitychange", back); return stop(); } document.hidden ? stop() : start(); };
  document.addEventListener("visibilitychange", back);
  sheet.stop = stop;
  $("#scanpic").onchange = async e => {
    const f = e.target.files[0]; if (!f) return; say("Reading the photo…");
    try {
      const read = await reading(), pic = await createImageBitmap(f), { width: w, height: h } = pic; let code = "";
      for (const [x, y, cw, ch] of [[0, 0, w, h], [w * .15, h * .3, w * .7, h * .4], [w * .1, 0, w * .8, h * .5], [w * .1, h * .5, w * .8, h * .5]]) for (const side of [false, true]) if (!code) { await wait(0); code = barcode(read(pixels(pic, x, y, cw, ch, 1400, side))); }
      if (!here()) return; if (code) return got(code); say("No barcode was found in that photo. Get closer, with the bars level and sharp, or type the number.");
    } catch { say("That photo could not be read. Try again, or type the number."); }
    e.target.value = "";
  };
  $("#scannum").onsubmit = e => { e.preventDefault(); const code = barcode($("#digits").value); code ? got(code) : say("That number does not look right. It has 12 or 13 digits, and all of them are needed."); };
  start();
}
const place = c => { if (!c) return ""; if (c === "XE") return "Europe"; if (c === "XW") return "worldwide"; try { return new Intl.DisplayNames(["en"], { type: "region" }).of(c); } catch { return ""; } };
async function lookUp(code, status) {
  const me = sheet = { kind: "hit" }, again = `<button class="alt" id="h-again">Scan another CD</button>`, typed = code.replace(/^0/, "");
  const show = html => { if (sheet !== me) return false; open(bar("Scan a CD") + `<div class="body" id="hit">${html}</div>`); if ($("#h-again")) $("#h-again").onclick = () => scanSheet(status); return true; };
  const card = (c, pic) => `<div class="row hit">${pic}<div><b>${esc(c.title)}</b><span>${esc(c.artist)}</span><span>${esc([c.year, place(c.place)].filter(Boolean).join(", "))}</span></div></div>`;
  const yours = (cd, exact) => { if (!show(`<h3>${exact ? "You own this CD" : "You already own this album"}</h3>${card(cd, art(cd))}${exact ? "" : `<p class="say">It may be another version than the one you scanned.</p>`}<button class="big" id="h-open">Open it</button>${exact ? "" : `<button class="alt" id="h-too">Add this copy too</button>`}${again}`)) return; $("#h-open").onclick = () => { close(); detail(cd); }; };
  const exact = items.find(x => x.status === "own" && x.barcode === code); if (exact) return yours(exact, true);
  show(`<p class="note" role="status" style="margin:0">Looking up ${typed}…</p>`);
  let found; try { found = await music.barcode(code); } catch {
    if (show(`<p class="say">The lookup did not work. Check your connection and try again.</p><button class="big" id="h-retry">Try again</button>${again}`)) $("#h-retry").onclick = () => lookUp(code, status); return;
  }
  if (!found) {
    if (!show(`<h3>No match</h3><p class="say">No CD with the number ${typed} was found. Not every CD is in the free music library yet.</p><button class="big" id="h-find">Search by name</button><button class="alt" id="h-type">Type it in yourself</button>${again}`)) return;
    $("#h-find").onclick = () => addSheet("", status); $("#h-type").onclick = () => formSheet({ barcode: code }, status); return;
  }
  const mine = items.filter(x => x.status !== "no" && finder.key(x) === finder.key(found)), own = mine.find(x => x.status === "own"), wish = mine.find(x => x.status === "want"), late = `<span class="art"><img src="${esc(music.edition(found.release))}" alt=""></span>`;
  const add = async (b, st, old) => {
    b.disabled = true; b.textContent = "Adding…"; let more = {}; try { more = await music.version(found); } catch {}
    const { place: p, thumb, ...f } = found, cd = { ...old, ...f, ...more, place: p, genre: more.genres?.[0] || old?.genre || "", barcode: code, id: old?.id || "own-" + found.release, status: st, added: Date.now() };
    try { await put(cd); if (sheet === me) { close(); showList(st); draw(); } toast(old ? "Moved to your collection" : more.tracks ? `Added ${cd.title}` : `Added ${cd.title}, without its songs`, () => (old ? put(old) : drop(cd)).catch(() => {})); } catch { if (b.isConnected) { b.disabled = false; b.textContent = "Try again"; } }
  };
  if (own) { yours(own, false); if (sheet === me && $("#h-too")) $("#h-too").onclick = e => add(e.currentTarget, "own"); return; }
  if (wish) { if (show(`<h3>This is on your wishlist</h3>${card(found, late)}${about(wish) ? `<p class="say">${esc(about(wish))}</p>` : ""}<button class="big" id="h-buy">I bought it, add to collection</button>${again}`)) $("#h-buy").onclick = e => add(e.currentTarget, "own", wish); return; }
  if (show(`<h3>You don't own this yet</h3>${card(found, late)}<div class="two"><button class="${status === "own" ? "big" : "alt"}" data-hit="own">I own it</button><button class="${status === "own" ? "alt" : "big"}" data-hit="want">I want it</button></div>${again}`)) $("#sheet").querySelectorAll("[data-hit]").forEach(b => b.onclick = () => add(b, b.dataset.hit));
}

// ---------- tap and hold: a few quick options for a CD ----------
const HOLD_ICON = { listen: `<path d="M6 3.5L18 11 6 18.5z"/>`, own: `<path d="M4 11.5l4.5 4.5L18 6.5"/>`, want: `<path d="M11 18S3.5 13.6 3.5 8.6A3.9 3.9 0 0 1 11 7a3.9 3.9 0 0 1 7.5 1.6C18.5 13.6 11 18 11 18z"/>`, top: `<path d="${STAR}"/>`, gone: `<path d="M4 6h14M9 6V4h4v2M6 6l.8 12h8.4L16 6M9.5 9.5v5M12.5 9.5v5"/>` };
function letGo() {
  const h = $("#hold"); if (!h) return; h.remove(); $("#main").inert = !$("#shade").hidden; (h.from?.isConnected ? h.from : $("#add")).focus({ preventScroll: true });
}
function holdMenu(b) {
  const cd = shown[+b.dataset.i], own = tab === "own", app = $("#app").getBoundingClientRect(), t = (b.querySelector(".art") || b).getBoundingClientRect(); if (!cd) return; quiet();
  const rows = [...(own ? [["listen", on?.id === cd.id ? "Now playing" : "Listen"]] : []), own ? ["want", "Move to wishlist"] : ["own", "I bought it"], ...(own ? [] : [["top", cd.top ? "Not most wanted" : "Most wanted"]]), ["gone", own ? "Remove from collection" : "Remove from wishlist"]];
  const h = document.createElement("div"); h.id = "hold"; h.from = b;
  h.innerHTML = `<div class="lift" aria-hidden="true">${now(cd)}</div><div class="menu" role="dialog" aria-modal="true" aria-label="${esc(cd.title)}"><p><b>${esc(cd.title)}</b><span>${esc(cd.artist)}</span></p>${rows.map(([id, w]) => `<button type="button" data-do="${id}"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HOLD_ICON[id]}</svg>${w}</button>`).join("")}</div>`;
  $("#app").append(h); $("#main").inert = true;
  // the cover stays about where it is, a little larger, and the options sit right under it, or over it near the bottom
  const lift = h.firstElementChild, menu = h.lastElementChild, W = app.width, H = app.height, size = Math.max(130, Math.min(t.width * 1.06, 200)), tall = menu.offsetHeight, wide = menu.offsetWidth, GAP = 12, safe = parseFloat(getComputedStyle(h).paddingTop) + 12;
  const fit = (v, low, high) => Math.max(low, Math.min(v, high)), mid = t.left - app.left + t.width / 2, x = fit(mid - size / 2, 16, W - size - 16), y = t.top - app.top + t.height / 2 - size / 2;
  const under = y + size + GAP + tall <= H - 24 || y - GAP - tall < safe, top = under ? fit(y, safe, Math.max(safe, H - 24 - tall - GAP - size)) : fit(y, safe + tall + GAP, H - 24 - size);
  lift.style.cssText = `left:${x}px;top:${top}px;width:${size}px;height:${size}px`;
  menu.style.cssText = `left:${fit(mid - wide / 2, 16, W - wide - 16)}px;top:${under ? top + size + GAP : top - GAP - tall}px;transform-origin:50% ${under ? 0 : 100}%`;
  if (!still()) {
    h.animate([clear, {}], { duration: 180 }); lift.animate([{ transform: `translate(${mid - x - size / 2}px,${y - top}px) scale(${Math.min(1, t.width / size)})` }, { transform: "scale(1.04)", offset: .6 }, { transform: "none" }], { duration: 260, easing: "ease-out" });
    menu.animate([{ transform: "scale(.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  menu.querySelector("button").focus({ preventScroll: true });
  h.onclick = async e => {
    const what = e.target.closest("[data-do]")?.dataset.do; if (!what) return e.target.closest(".menu") ? undefined : letGo();
    const was = newest(cd), back = () => put(was).catch(() => {}); letGo(); if (what === "listen") return nowPlaying(was);
    try {
      if (what === "gone") { await drop(was); toast(`Removed ${cd.title}`, back); }
      else if (what === "top") { const top = !was.top; await put({ ...was, top }); toast(top ? `${cd.title} is marked as most wanted` : `${cd.title} is no longer most wanted`, back); }
      else { if (what === "own") { $("#find").value = ""; noFilters(); openTab("own", 0, { top: true }); } await put({ ...was, status: what, added: Date.now() }); toast(what === "own" ? "Moved to your collection" : "Moved to your wishlist", back); }
    } catch {}   // put and drop have said so already
  };
}
{
  const grid = $("#grid"); let timer = 0, soft = 0, at = null, on = null, lifted = 0;
  const stop = () => { clearTimeout(timer); clearTimeout(soft); on?.classList.remove("held"); on = at = null; };
  const start = (b, x, y) => {
    stop(); on = b; at = { x, y }; soft = setTimeout(() => b.classList.add("held"), 130);
    timer = setTimeout(() => {
      const free = b.isConnected && $("#shade").hidden && !b.dataset.out; stop(); if (!free) return;
      lifted = Infinity; if ($("#scroll").classList.contains("piled") && +b.dataset.i !== deck.front()) { deck.go(+b.dataset.i); b = $("#grid .cd.front"); } holdMenu(b);
    }, 450);
  };
  grid.addEventListener("touchstart", e => { lifted = 0; const b = e.target.closest(".cd"), t = e.touches[0]; if (!b || e.touches.length > 1) return stop(); start(b, t.clientX, t.clientY); }, { passive: true });
  grid.addEventListener("touchmove", e => {
    if ($("#hold")) return e.cancelable && e.preventDefault();   // the finger is still down: nothing behind the options moves
    const t = e.touches[0]; if (at && Math.hypot(t.clientX - at.x, t.clientY - at.y) > 9) stop();
  }, { passive: false });
  $("#scroll").addEventListener("scroll", stop, { capture: true, passive: true });
  // letting go after holding is not a tap, on the CD or on the options
  const end = e => { stop(); if (lifted === Infinity) { lifted = Date.now(); if (e.cancelable) e.preventDefault(); } };
  grid.addEventListener("touchend", end); grid.addEventListener("touchcancel", end);
  $("#app").addEventListener("click", e => { if (lifted === Infinity || Date.now() - lifted < 60) { e.stopPropagation(); e.preventDefault(); } }, true);
  // a right click does the same on a computer
  grid.addEventListener("contextmenu", e => { const b = e.target.closest(".cd"); if (!b) return; e.preventDefault(); if (!at && !$("#hold") && $("#shade").hidden && (!$("#scroll").classList.contains("piled") || +b.dataset.i === deck.front())) holdMenu(b); });
}
// ---------- events ----------
$("#add").onclick = () => addSheet();
$("#quick").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (visit !== null) { visit = null; $("#find").value = ""; draw(); } else part = "totals"; ({ pick: () => pickSheet(), stats: statsSheet, share: shareSheet })[b.id](); };
$("#grid").onclick = async e => {
  const b = e.target.closest(".cd"); if (!b || b.dataset.out) return; const i = +b.dataset.i, cd = shown[i], piled = $("#scroll").classList.contains("piled");
  if (piled && i !== deck.front()) return deck.go(i, !still());   // one further back comes to the front first
  if (!b.matches(".spine") || still()) return detail(cd);
  // a spine slides out of the rack before its case opens
  b.dataset.out = 1; const out = b.animate([{ translate: "0 0" }, { translate: b.offsetHeight > b.offsetWidth ? "0 -26px" : "26px 0" }], { duration: 170, easing: "ease-out", fill: "forwards" });
  await wait(170); if (b.isConnected && $("#shade").hidden) detail(cd); out.cancel(); delete b.dataset.out;
};
$("#grid").addEventListener("touchstart", e => { if (e.target.closest(".flow")) e.stopPropagation(); }, { passive: true });   // sideways goes through the covers here, not the tabs
$("#find").oninput = () => { visit = null; draw(); }; $("#sort").onchange = e => { sorted = e.target.value; try { localStorage.setItem("cd-shelf-sort", sorted); } catch {} glide(() => { $("#scroll").scrollTop = 0; draw(); }); };
// Each tab keeps its place while the app is open. "top" is for a CD that just arrived, which would otherwise be out of sight.
const places = {}, spot = () => tab === "for" ? kind : tab;
function keepPlace() { places[spot()] = $("#scroll").scrollTop; }
function toPlace() { $("#scroll").scrollTop = places[spot()] || 0; }
const toTop = () => { const b = $("#scroll"); if (b.classList.contains("piled")) deck.go(0, !still()); b.scrollTo({ top: 0, behavior: still() ? "instant" : "smooth" }); };
$("#scroll").addEventListener("scroll", () => { const b = $("#scroll"), far = b.scrollTop > b.clientHeight * .6; $("#up").classList.toggle("on", far); $("#up").tabIndex = far ? 0 : -1; }, { passive: true }); $("#up").onclick = toTop;
function openTab(to, side = 0, { k = kind, top } = {}) {
  keepPlace(); tab = to; kind = k; spinUntil = 0; if (visit !== null) { visit = null; $("#find").value = ""; if (!top) places.own = 0; } if (top) places[spot()] = 0; draw(); toPlace(); if (tab === "for" && ready) { covers(); findMore(); }
  slideIn($("#scroll"), side);
}
document.querySelectorAll("nav button").forEach(b => b.onclick = () => b.dataset.tab === tab ? toTop() : openTab(b.dataset.tab));
// swiping goes through the bar at the bottom in order, and through both tabs of For you on the way
const ALONG = [["own"], ["want"], ["for", "gap"], ["for", "new"]];
swiping($("#scroll"), () => $("#scroll"), d => ALONG[ALONG.findIndex(([t, k]) => t === tab && (!k || k === kind)) + d], ([t, k], side) => openTab(t, side, { k }));
document.addEventListener("visibilitychange", () => { if (ready && onPicks()) { covers(); findMore(); } });
$("#shade").onclick = e => { if (e.target.id === "shade") leave(); };
addEventListener("keydown", e => { if (e.key === "Escape") $("#hold") ? letGo() : !$("#shade").hidden && leave(); });

$("#gear").onclick = settingsSheet;
document.addEventListener("error", e => { const see = e.target.closest?.("#picks [data-see]"); if (see) see.innerHTML = art({ ...picked[see.dataset.see], cover: "" }); else if (e.target.dataset?.other) { e.target.src = e.target.dataset.other; delete e.target.dataset.other; } else if (e.target.closest?.("#web, #hit")) e.target.remove(); }, true);   // no cover online: leave the plain square
draw(); connect(); intro($("#hello"));
try { if (sessionStorage.getItem("cd-shelf-new")) { sessionStorage.removeItem("cd-shelf-new"); toast(`Updated to version ${VERSION}`); } } catch {}

// ---------- opening offline, and updates ----------
if ("serviceWorker" in navigator) {
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => { fresh ||= had; had = true; });   // the very first time, the app is only being set up
  // a new version is shown once the app is out of sight and nothing is half done
  document.addEventListener("visibilitychange", () => { if (document.hidden && fresh && !sheet && !sharing && !$("#hold")) location.reload(); });
}
}
