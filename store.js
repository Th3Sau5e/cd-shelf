// Keeps everything in a database on this phone (IndexedDB). The collection is never sent anywhere.
// "cds" holds the collection; "extras" holds what came with a backup file (known albums with their pictures, and suggestions) and what finder.js has found.
const store = (() => {
  let link = null;
  const opened = () => link ||= new Promise((ok, no) => {
    const r = indexedDB.open("cd-shelf", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("cds", { keyPath: "id" }); r.result.createObjectStore("extras"); };
    r.onsuccess = () => { r.result.onclose = () => { link = null; }; ok(r.result); }; r.onerror = () => { link = null; no(r.error); };
  });
  const once = async (mode, act) => {
    const db = await opened();
    return new Promise((ok, no) => {
      const t = db.transaction(["cds", "extras"], mode), r = act(t.objectStore("cds"), t.objectStore("extras"));
      t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error);
    });
  };
  // An iPhone can drop the connection while the app is in the background. Then it is opened again, and what was asked is done once more.
  const run = (mode, act) => once(mode, act).catch(e => { if (!["InvalidStateError", "UnknownError"].includes(e?.name)) throw e; link = null; return once(mode, act); });
  // ask the phone not to clear the database when it is short of space
  navigator.storage?.persist?.().catch(() => {});
  const list = () => run("readonly", c => c.getAll());
  const extra = k => run("readonly", (c, x) => x.get(k)).then(v => v || []);
  return {
    list, extra, save: (k, v) => run("readwrite", (c, x) => x.put(v, k)), put: cd => run("readwrite", c => c.put(cd)), remove: id => run("readwrite", c => c.delete(id)),
    // the CDs are read beforehand; the theme and display are added at the moment of saving, as they may be changed meanwhile
    backup: async () => { const rest = JSON.stringify({ cds: await list(), albums: await extra("albums"), suggestions: await extra("suggestions") }).slice(1); return () => JSON.stringify({ app: "cd-shelf", version: 1, saved: new Date().toISOString(), look: look(), own: mine, display: shelfLook }).slice(0, -1) + "," + rest; },
    // puts back everything in the file; CDs that are not in the file are left alone
    restore: async text => {
      let b; try { b = JSON.parse(text); } catch {}
      if (b?.app !== "cd-shelf" || !Array.isArray(b.cds) || b.cds.some(c => !c?.id || !c.title || !c.artist)) throw { friendly: "That is not a CD Shelf backup file." };
      await run("readwrite", (c, x) => { for (const cd of b.cds) c.put(cd); if (b.albums?.length) x.put(b.albums, "albums"); if (b.suggestions?.length) x.put(b.suggestions, "suggestions"); });
      if (b.display) setView(b.display); if (b.own) setOwn(b.own); if (b.look) setLook(b.look);
      return { n: b.cds.length, at: Date.parse(b.saved) || 0, ids: new Set(b.cds.map(c => c.id)) };
    }
  };
})();
