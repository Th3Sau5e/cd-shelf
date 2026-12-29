// Looks albums up in MusicBrainz, and their covers in the Cover Art Archive. Both are free and need no key.
const music = (() => {
  const MB = "https://musicbrainz.org/ws/2/", CAA = "https://coverartarchive.org/release-group/";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // MusicBrainz allows one request a second, and often says it is busy: wait our turn, then try again
  let turn = Promise.resolve();
  const ask = (path, wanted = () => true) => {
    const mine = turn.then(async () => {
      for (let n = 0; ; n++) {
        if (!wanted()) throw new Error("No longer needed");
        const stop = new AbortController(), late = setTimeout(() => stop.abort(), 12000);
        try {
          const r = await fetch(MB + path + "&fmt=json", { signal: stop.signal });
          if (r.ok) return await r.json();
          if ((r.status !== 503 && r.status !== 429) || n >= 4) throw Object.assign(new Error("MusicBrainz answered " + r.status), { final: true });
        } catch (e) { if (e.final || n >= 4 || !navigator.onLine) throw e; }
        finally { clearTimeout(late); }
        await sleep(1100 * (n + 1));
      }
    });
    turn = mine.catch(() => {}).then(() => sleep(1050));
    return mine;
  };
  const words = s => s.split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}']/gu, " ").trim()).filter(Boolean).flatMap(w => w.split(" ")).filter(Boolean);
  const group = g => ({ mbid: g.id, title: g.title, artist: (g["artist-credit"] || []).map(a => a.name + (a.joinphrase || "")).join(""), year: +(g["first-release-date"] || "").slice(0, 4) || "", thumb: CAA + g.id + "/front-250" });
  async function search(q, limit = 20, wanted) {
    const w = words(q); if (!w.length) return [];
    const each = w.map(x => `(releasegroup:"${x}" OR artist:"${x}")`).join(" AND ");
    const found = await ask("release-group?limit=" + limit + "&query=" + encodeURIComponent(each + " AND primarytype:(album OR ep)"), wanted);
    // plain albums before compilations, live albums and the like
    return (found["release-groups"] || []).sort((a, b) => !!a["secondary-types"]?.length - !!b["secondary-types"]?.length).map(group);
  }
  // Special editions, which MusicBrainz keeps inside the plain album: some have a longer title of their own, others only a note
  // such as "deluxe". Those are left out that you did not ask for and that are just the album's title in another spelling.
  const KIND = /\b(deluxe|expanded|anniversary|special|limited|collector|complete|bonus|legacy|tour)/i;
  async function editions(q, wanted) {
    const w = words(q); if (!w.length) return [];
    const each = w.map(x => `(release:"${x}" OR artist:"${x}" OR comment:"${x}")`).join(" AND ");
    const l = (await ask("release?limit=100&query=" + encodeURIComponent(each + " AND primarytype:(album OR ep)"), wanted)).releases || [], best = new Map();
    const cd = r => (r.media || []).some(m => /CD/.test(m.format)), has = (text, x) => flat(text).includes(flat(x));
    for (const r of l.sort((a, b) => cd(b) - cd(a) || (a.date || "9").localeCompare(b.date || "9"))) {
      const g = r["release-group"], by = group(r).artist; if (!g || r.status && r.status !== "Official") continue;
      const asked = w.some(x => !has(g.title + " " + by, x)), longer = flat(r.title) !== flat(g.title), note = (r.disambiguation || "").split(",").map(x => x.trim()).find(x => KIND.test(x) && x.length < 40);
      if (!w.some(x => !has(by, x)) || !(longer ? asked || has(r.title, g.title) : note)) continue;   // only the artist was typed, or it is the plain album
      const title = longer ? r.title : `${r.title} (${note[0].toUpperCase() + note.slice(1)})`, key = g.id + flat(title);
      if (!best.has(key)) best.set(key, { mbid: g.id, release: r.id, title, artist: by, year: +(r.date || "").slice(0, 4) || "", thumb: edition(r.id), other: CAA + g.id + "/front-250", asked });
    }
    return [...best.values()].sort((a, b) => b.asked - a.asked).slice(0, 8);
  }
  const toText = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  const picture = async url => {
    const r = await fetch(url); if (!r.ok) return "";
    return toText(await r.blob());
  };
  const NAMES = { "contemporary r&b": "R&B", "r&b": "R&B", "hip hop": "Hip-hop", "trip hop": "Trip-hop", "k-pop": "K-pop", "edm": "EDM", "uk garage": "UK garage", "synthpop": "Synth-pop" };
  // the CD version most like the others: official, on CD, earliest
  const pick = l => l.filter(r => r.media?.some(m => m.tracks?.length)).sort((a, b) => (b.media.every(m => /CD/.test(m.format)) - a.media.every(m => /CD/.test(m.format))) || (a.date || "9").localeCompare(b.date || "9"))[0];
  // songs, genres and cover of one album: found by its MusicBrainz id, or by title and artist
  const flat = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  async function album({ mbid, title, artist }) {
    let year = "";
    if (!mbid) { const hit = (await search(title + " " + artist, 10)).find(g => flat(g.title) === flat(title) && flat(g.artist) === flat(artist)); if (!hit) return null; mbid = hit.mbid; year = hit.year; }
    const [list, info, cover] = await Promise.all([
      ask(`release?release-group=${mbid}&inc=recordings+media&status=official&limit=25`), ask(`release-group/${mbid}?inc=genres`).catch(() => ({})),
      picture(CAA + mbid + "/front-500").catch(() => "")]);
    const cd = pick(list.releases || []);
    const genres = (info.genres || []).filter(g => g.count > 0).sort((a, b) => b.count - a.count).slice(0, 3).map(nice);
    return { mbid, year, ...(cd ? { tracks: cd.media.filter(m => m.tracks?.length).map(m => m.tracks.map(t => [t.title, Math.round((t.length || 0) / 1000)])) } : {}), ...(genres.length ? { genres } : {}), ...(cover ? { cover } : {}) };
  }
  // the album's id on Spotify, from the links MusicBrainz keeps; "" when there is none
  async function spotify({ mbid, title, artist }) {
    // albums the app already knows (previews.js) need no search
    const h = new Uint8Array(await crypto.subtle.digest("SHA-512", new TextEncoder().encode("cd-shelf|" + flat(artist) + "|" + flat(title))));
    const kept = PREVIEWS[[...h.slice(0, 12)].map(b => b.toString(16).padStart(2, "0")).join("")];
    if (kept) return kept.match(/../g).map((x, i) => String.fromCharCode(parseInt(x, 16) ^ h[12 + i])).join("");
    if (!mbid) {
      // "Short n' Sweet (Deluxe)" and "Eternal Sunshine Deluxe: ..." are filed under the plain title
      const plain = title.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\b(super |special |expanded )?(deluxe|remastered)\b.*$/i, " ").trim() || title;
      const near = l => { const mine = l.filter(g => flat(g.artist).includes(flat(artist)) || flat(artist).includes(flat(g.artist))); return mine.find(g => flat(g.title) === flat(title)) || mine.find(g => flat(g.title) === flat(plain)) || mine.find(g => { const a = flat(g.title), b = flat(plain); return Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a)); }) || mine.find(g => words(plain.toLowerCase()).every(w => flat(g.title).includes(flat(w)))); };
      let hit = near(await search(title + " " + artist, 15)); if (!hit && plain !== title) hit = near(await search(plain + " " + artist, 15));
      if (!hit) return ""; mbid = hit.mbid;
    }
    const tally = new Map(), list = await ask(`release?release-group=${mbid}&inc=url-rels&limit=100`);
    for (const r of list.releases || []) for (const x of r.relations || []) {
      const id = x.url?.resource?.match(/open\.spotify\.com\/album\/(\w{22})/)?.[1];
      if (id) tally.set(id, (tally.get(id) || 0) + 1 + (flat(r.title) === flat(title) ? 100 : 0));
    }
    return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  }
  const nice = g => NAMES[g.name] || g.name[0].toUpperCase() + g.name.slice(1).replace("hip hop", "hip-hop").replace(/\br&b/i, "R&B");
  // the MusicBrainz id of an artist; "" when there is no good match
  async function artist(name, wanted) {
    const l = (await ask("artist?limit=5&query=" + encodeURIComponent(`artist:"${name.replace(/["\\]/g, " ")}"`), wanted)).artists || [];
    return (l.find(a => flat(a.name) === flat(name)) || l.find(a => a.score >= 95))?.id || "";
  }
  // an artist's own albums, best known first, going by how many people rated them and gave them genres
  async function albumsBy(id, wanted) {
    const l = (await ask(`release-group?artist=${id}&type=album|ep&limit=100&inc=ratings+genres+artist-credits`, wanted))["release-groups"] || [], year = new Date().getFullYear();
    return l.filter(g => !g["secondary-types"]?.length && g["artist-credit"]?.[0]?.artist?.id === id && !/christmas|holiday/i.test(g.title) && !g.genres?.some(x => /christmas/.test(x.name)))
      .map(g => ({ ...group(g), ep: g["primary-type"] !== "Album", score: 2 * (g.rating?.["votes-count"] || 0) + (g.genres || []).reduce((t, x) => t + Math.max(0, x.count), 0), genres: (g.genres || []).filter(x => x.count > 0).sort((a, b) => b.count - a.count).slice(0, 2).map(nice) }))
      .filter(g => g.year && g.year <= year && g.score >= (g.ep ? 6 : 3)).sort((a, b) => b.score - a.score).slice(0, 12).map(({ ep, thumb, ...g }) => ({ ...g, genre: g.genres[0] || "" }));
  }
  // a small cover: "" when there is none
  // the CD with a barcode (13 digits); null when it is not known. "release" is that very edition, "mbid" the album
  async function barcode(code) {
    const l = (await ask("release?limit=25&query=" + encodeURIComponent("barcode:" + (code[0] === "0" ? `(${code} OR ${code.slice(1)})` : code)))).releases || [];
    const cd = r => (r.media || []).some(m => /CD/.test(m.format)), r = l.sort((a, b) => cd(b) - cd(a) || (b.status === "Official") - (a.status === "Official") || (a.date || "9").localeCompare(b.date || "9"))[0];
    return r?.["release-group"] ? { ...group({ ...r, id: r["release-group"].id, "first-release-date": r.date }), release: r.id, place: r.country, thumb: undefined } : null;
  }
  // which albums a song is on, the most common one first. "Bad Guy (Live)" or "3D (feat. Jack Harlow)" count as the plain title
  const plain = t => flat(t.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\s[-–—]\s.*$/, " ").replace(/\b(feat|ft|featuring)\b\.?.*$/i, " ")) || flat(t);
  const people = a => a.split(/\s*(?:,|&|\+|;|\/| x | and | with |\bfeat\b\.?|\bft\b\.?|\bfeaturing\b)\s*/i).map(flat).filter(Boolean);
  const byThem = (a, b) => { const x = flat(a), y = flat(b); return !!x && !!y && (x === y || people(a).some(p => p === y) || people(b).some(p => p === x) || people(a).some(p => people(b).includes(p))); };
  const sameSong = (a, b) => plain(a) === plain(b);
  async function song({ title, artist }, wanted) {
    const clean = t => t.replace(/["\\]/g, " ").trim(), short = clean(title.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\s[-–—]\s.*$/, " ").replace(/\b(feat|ft|featuring)\b\.?.*$/i, " ")) || clean(title);
    const first = clean(artist.split(/\s*(?:,|&|;| feat\.? | ft\.? )\s*/i)[0] || artist);
    const l = (await ask("recording?limit=100&query=" + encodeURIComponent(`recording:"${short}"${first ? ` AND artist:"${first}"` : ""} AND status:official AND primarytype:(album OR ep)`), wanted)).recordings || [];
    const all = new Map();
    for (const r of l) {
      const by = (r["artist-credit"] || []).map(a => a.name + (a.joinphrase || "")).join(""); if (!sameSong(r.title, title) || artist && !byThem(by, artist)) continue;
      for (const x of r.releases || []) {
        const g = x["release-group"], own = (x["artist-credit"] || []).map(a => a.name + (a.joinphrase || "")).join(""); if (!g?.id) continue;
        const side = !!g["secondary-types"]?.length || !!own && !!artist && !byThem(own, artist), year = +(x.date || "").slice(0, 4) || 9999, was = all.get(g.id);
        if (was) { was.n++; was.year = Math.min(was.year, year); } else all.set(g.id, { mbid: g.id, title: g.title, artist: own || r["artist-credit"]?.[0]?.name || artist, year, n: 1, side, ep: g["primary-type"] !== "Album" });
      }
    }
    // compilations, live albums and soundtracks only when it is on nothing else
    let found = [...all.values()]; if (found.some(x => !x.side)) found = found.filter(x => !x.side); if (found.some(x => !x.ep)) found = found.filter(x => !x.ep);
    const most = Math.max(0, ...found.map(x => x.n));
    return found.filter(x => x.n >= most / 10).sort((a, b) => a.ep - b.ep || b.n - a.n || a.year - b.year).slice(0, 6).map(({ n, side, ep, ...x }) => ({ ...x, year: x.year === 9999 ? "" : x.year }));
  }
  const edition = id => "https://coverartarchive.org/release/" + id + "/front-250";
  // songs, genres and cover of one edition; the album's own cover when the edition has none
  async function version({ release, mbid }) {
    const [r, info, cover] = await Promise.all([ask(`release/${release}?inc=recordings`), ask(`release-group/${mbid}?inc=genres`).catch(() => ({})),
      picture("https://coverartarchive.org/release/" + release + "/front-500").catch(() => "").then(c => c || picture(CAA + mbid + "/front-500").catch(() => ""))]);
    const tracks = (r.media || []).filter(m => m.tracks?.length).map(m => m.tracks.map(t => [t.title, Math.round((t.length || 0) / 1000)])), genres = (info.genres || []).filter(g => g.count > 0).sort((a, b) => b.count - a.count).slice(0, 3).map(nice);
    return { ...(tracks.length ? { tracks } : {}), ...(genres.length ? { genres } : {}), ...(cover ? { cover } : {}) };
  }
  const thumb = id => CAA + id + "/front-250", small = async id => { const r = await fetch(thumb(id)); return r.ok ? toText(await r.blob()) : ""; };
  return { search, editions, album, spotify, artist, albumsBy, small, thumb, flat, barcode, edition, version, song, sameSong, byThem };
})();
