// Finds albums for the For you page, and remembers them on this phone.
// ListenBrainz tells which artists are played by the same people; MusicBrainz tells which albums an artist made.
// Both are free. They are sent artist names (or the artists' MusicBrainz ids), and only while For you is on screen.
const finder = (() => {
  const SIZE = { gap: 8, new: 8 }, SPARE = 18, DAY = 864e5, LONGEST = 15000;
  const NEAR = "https://labs.api.listenbrainz.org/similar-artists/json?algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30&artist_mbids=";
  const flat = music.flat;
  const plain = t => String(t).replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\b(super |special |expanded )?(deluxe|remastered)\b.*$/i, " ").trim() || String(t);
  const key = x => (flat(x.artist) || x.artist) + "|" + (flat(plain(x.title)) || x.title);
  const shuffled = l => l.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const draw1 = (l, weight) => { let n = Math.random() * l.reduce((t, x) => t + weight(x), 0); return l.find(x => (n -= weight(x)) <= 0) || l.at(-1); };

  // artists: by name, their id and who is played alongside them; albums: by artist id; seen: what was shown before, oldest first
  let mem = { artists: {}, albums: {}, seen: [], show: { gap: [], new: [] } }, items = [], hand = [], busy = false, trouble = false;
  const failed = new Set(), until = {};
  const save = () => store.save("finder", mem).catch(() => {});

  const owners = () => { const m = new Map(); for (const x of items) if (x.status === "own" && !/^various artists$/i.test(x.artist)) m.set(flat(x.artist) || x.artist, x.artist); return m; };
  // artists you do not have yet, with how close each is to the ones you own
  function near() {
    const own = owners(), have = new Set(items.map(x => flat(x.artist) || x.artist)), ids = new Set([...own.keys()].map(k => mem.artists[k]?.mbid)), all = new Map();
    for (const [k, name] of own) for (const a of mem.artists[k]?.like || []) {
      if (have.has(flat(a.name) || a.name) || ids.has(a.mbid)) continue;
      const e = all.get(a.mbid) || { ...a, part: 0, by: [] }; e.part += a.part; e.by.push([a.part, name]); all.set(a.mbid, e);
    }
    return [...all.values()];
  }
  const kinds = l => l?.length ? " " + l.join(" and ").replace(/^./, c => c.toUpperCase()).replace(/ and ([A-Z])(?=[a-z])/, (m, c) => " and " + c.toLowerCase()) + "." : "";
  // everything that could be shown now
  function pool() {
    const own = owners(), taken = new Set(items.map(key)), out = { gap: new Map(), new: new Map() }, mineToo = a => own.has(flat(a) || a);
    const add = (kind, s) => { const k = key(s); if (!taken.has(k) && !out.gap.has(k) && !out.new.has(k)) out[kind].set(k, { ...s, key: k }); };
    for (const s of hand) if (s.from.some(mineToo)) add(s.from.includes(s.artist) || mineToo(s.artist) ? "gap" : "new", { ...s, weight: 1 });
    for (const [k, name] of own) for (const a of mem.albums[mem.artists[k]?.mbid]?.list || []) add("gap", { ...a, from: [name], why: kinds(a.genres).trim(), weight: Math.sqrt(a.score) });
    for (const a of near()) {
      const from = a.by.sort((x, y) => y[0] - x[0]).slice(0, 2).map(x => x[1]);
      (mem.albums[a.mbid]?.list || []).slice(0, 3).forEach((x, i) => add("new", { ...x, from, near: true, why: `People who play ${from.join(" or ")} often play ${a.name} too.${kinds(x.genres)}`, weight: a.part / (i + 1) }));
    }
    return out;
  }
  const fresh = (l, kind) => { const seen = new Set(mem.seen), on = new Set(mem.show[kind].filter(Boolean).map(s => s.key)); return [...l.values()].filter(s => !seen.has(s.key) && !on.has(s.key)); };
  // Fills every empty place, leaving the others where they are, so the page is always full. New albums go first, then the ones shown longest ago.
  // After a refresh, an album marked "old" stays until something new is found for its place, or until hunting() is over.
  function fill() {
    const all = pool(); let changed = false;
    for (const kind in SIZE) {
      const hunt = hunting(kind);
      const show = Array.from({ length: SIZE[kind] }, (x, i) => { const s = mem.show[kind][i]; if (s && !all[kind].has(s.key)) changed = true; return s && all[kind].has(s.key) ? s : null; });
      mem.show[kind] = show;
      for (let i = 0; i < show.length; i++) {
        if (show[i] && !show[i].old) continue;
        const on = show.filter(Boolean), settled = on.filter(s => !s.old), most = kind === "gap" ? 2 : 1, who = s => kind === "gap" ? s.from[0] : s.artist;
        const fits = (l, strict = true) => l.filter(s => !on.some(o => o.key === s.key) && (!strict || settled.filter(o => who(o) === who(s)).length < most));
        const unseen = fresh(all[kind], kind); let l = fits(unseen); if (!l.length && !hunt) l = fits(unseen, false);   // more by one artist only when there is no other choice
        let s = l.length ? draw1(l, x => x.weight) : null;
        if (!s && show[i] && hunt) continue;
        if (!s) s = fits([...all[kind].values()]).sort((a, b) => mem.seen.indexOf(a.key) - mem.seen.indexOf(b.key))[0];
        if (s) { show[i] = s; changed = true; } else if (show[i]) { delete show[i].old; changed = true; }
      }
    }
    if (changed) save();
  }

  async function json(url, tries = 1) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 25000);
    try { const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw new Error("ListenBrainz answered " + r.status); return await r.json(); }
    catch (e) { if (!tries || !navigator.onLine) throw e; } finally { clearTimeout(late); }
    return json(url, tries - 1);
  }
  // what is known of an artist you own: their albums, and also who is played alongside them
  const albumed = ([k]) => failed.has(k) || (mem.artists[k] && (!mem.artists[k].mbid || Date.now() - mem.albums[mem.artists[k].mbid]?.at < 30 * DAY));
  const known = ([k]) => albumed([k]) && (failed.has(k) || !mem.artists[k].mbid || !!mem.artists[k].like);
  const others = () => near().filter(a => !mem.albums[a.mbid] && !failed.has(a.mbid));
  // Is a refreshed page still waiting for albums? Only while the search can still find some for this very tab, and never for longer than LONGEST.
  const hunting = kind => busy && Date.now() < (until[kind] || 0) && (kind === "gap" ? [...owners()].some(x => !albumed(x)) : [...owners()].some(x => !known(x)) || others().length > 0);
  // the next thing worth asking for; null when there is enough
  function next(wanted, kind) {
    const own = [...owners()], spare = new Set(fresh(pool().new, "new").map(s => s.artist)).size, other = others();
    // artists you own need only their albums, so the slower question of who is played alongside them can wait
    const bare = kind() === "gap" && shuffled(own.filter(x => !albumed(x)))[0]; if (bare) return () => learn(bare, wanted, false);
    const some = shuffled(own.filter(x => !known(x))).slice(0, 3);   // a few at a time, as ListenBrainz can be slow
    if (some.length && (own.filter(known).length < 4 || spare >= SIZE.new || !other.length)) return async () => { const l = await Promise.allSettled(some.map(x => learn(x, wanted, true))); if (l.every(x => x.status === "rejected")) throw l[0].reason; };
    if (spare < SPARE && other.length) { const a = draw1(other, x => x.part * x.part); return () => albums(a.mbid, wanted).catch(e => { if (wanted()) failed.add(a.mbid); throw e; }); }
    return null;
  }
  const albums = async (id, wanted) => { mem.albums[id] = { at: Date.now(), list: await music.albumsBy(id, wanted) }; };
  async function learn([k, name], wanted, like) {
    try {
      const a = mem.artists[k] ||= { mbid: await music.artist(name, wanted) }; if (!a.mbid) return;
      const jobs = [];
      if (!(Date.now() - mem.albums[a.mbid]?.at < 30 * DAY)) jobs.push(albums(a.mbid, wanted));
      if (like && !a.like) jobs.push(json(NEAR + a.mbid).then(l => { const top = l[0]?.score || 1; a.like = l.slice(0, 40).map(x => ({ mbid: x.artist_mbid, name: x.name, part: x.score / top })); }));
      const bad = (await Promise.allSettled(jobs)).find(x => x.status === "rejected"); if (bad) throw bad.reason;
    } catch (e) { if (wanted()) failed.add(k); throw e; }
  }
  // looks for more until there are enough to spare; "tell" runs whenever there is something new to show
  async function search(wanted, kind, tell) {
    if (busy || !items.length) return;
    busy = true; trouble = false; let misses = 0; tell();
    while (wanted()) {
      const job = next(wanted, kind); if (!job) break;
      try { await job(); misses = 0; save(); } catch { if (!wanted()) break; if (++misses >= 3 || !navigator.onLine) { trouble = true; break; } }
      tell();
    }
    busy = false; if (!wanted()) return;
    tell();
  }
  return {
    // what is on the page: fixed until an album is added, turned down, or the page is refreshed
    load: async list => {
      hand = list; const m = await store.extra("finder"); if (m.show) mem = m;
      else mem.seen = list.map(key);   // the first suggestions were all on the page before, so new ones go first
    },
    page: (now, kind) => { items = now; fill(); return mem.show[kind].filter(Boolean); },
    refresh: kind => {
      const on = mem.show[kind].filter(Boolean).map(s => s.key);
      mem.seen = [...mem.seen.filter(k => !on.includes(k)), ...on].slice(-600); for (const s of mem.show[kind]) if (s) s.old = true; until[kind] = Date.now() + LONGEST; failed.clear(); save();
    },
    key, search, LONGEST, waiting: kind => hunting(kind) && mem.show[kind].some(s => s?.old), state: () => busy ? "busy" : trouble ? "trouble" : "",
    snapshot: () => ({ gap: [...mem.show.gap], new: [...mem.show.new] }), putBack: s => { mem.show = s; save(); },
    keep: (s, cover) => { for (const l of Object.values(mem.show)) for (const x of l) if (x?.key === s.key) x.cover = cover; save(); }
  };
})();
