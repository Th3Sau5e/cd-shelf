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
  const picture = async url => {
    const r = await fetch(url); if (!r.ok) return "";
    const blob = await r.blob(); return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  };
  const NAMES = { "contemporary r&b": "R&B", "r&b": "R&B", "hip hop": "Hip-hop", "trip hop": "Trip-hop", "k-pop": "K-pop", "edm": "EDM", "uk garage": "UK garage", "synthpop": "Synth-pop" };
  // the CD version most like the others: official, on CD, earliest
  const pick = l => l.filter(r => r.media?.some(m => m.tracks?.length)).sort((a, b) => (b.media.every(m => /CD/.test(m.format)) - a.media.every(m => /CD/.test(m.format))) || (a.date || "9").localeCompare(b.date || "9"))[0];
  // songs, genres and cover of one album: found by its MusicBrainz id, or by title and artist
  async function album({ mbid, title, artist }) {
    const flat = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    let year = "";
    if (!mbid) { const hit = (await search(title + " " + artist, 10)).find(g => flat(g.title) === flat(title) && flat(g.artist) === flat(artist)); if (!hit) return null; mbid = hit.mbid; year = hit.year; }
    const [list, info, cover] = await Promise.all([
      ask(`release?release-group=${mbid}&inc=recordings+media&status=official&limit=25`), ask(`release-group/${mbid}?inc=genres`).catch(() => ({})),
      picture(CAA + mbid + "/front-500").catch(() => "")]);
    const cd = pick(list.releases || []);
    const genres = (info.genres || []).filter(g => g.count > 0).sort((a, b) => b.count - a.count).slice(0, 3).map(g => NAMES[g.name] || g.name[0].toUpperCase() + g.name.slice(1).replace("hip hop", "hip-hop"));
    return { mbid, year, ...(cd ? { tracks: cd.media.filter(m => m.tracks?.length).map(m => m.tracks.map(t => [t.title, Math.round((t.length || 0) / 1000)])) } : {}), ...(genres.length ? { genres } : {}), ...(cover ? { cover } : {}) };
  }
  return { search, album };
})();
