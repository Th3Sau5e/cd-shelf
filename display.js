// The ways to show the collection: grid, list, rack, tower, bin and flow. The choice is kept on this phone only.
const VIEWS = [["grid", "Grid"], ["list", "List"], ["rack", "CD rack"], ["tower", "CD tower"], ["bin", "Record bin"], ["flow", "Cover flow"]];
const SIZED = { grid: ["4 across", "3 across", "2 across"], list: ["Small", "Medium", "Large"], rack: ["Small", "Medium", "Large"], tower: ["Small", "Medium", "Large"] };   // the bin and the flow always fill the screen
const tidyView = o => ({ view: VIEWS.some(v => v[0] === o?.view) ? o.view : "grid", sizes: Object.fromEntries(Object.keys(SIZED).map(k => [k, [0, 1, 2].includes(o?.sizes?.[k]) ? o.sizes[k] : 1])) });
let shelfLook = tidyView(); try { shelfLook = tidyView(JSON.parse(localStorage.getItem("cd-shelf-display"))); } catch {}
function setView(change) {
  shelfLook = tidyView({ ...shelfLook, ...change });
  try { localStorage.setItem("cd-shelf-display", JSON.stringify(shelfLook)); return true; } catch { return false; }
}

// The bin and the flow: covers in a pile or a row that you flick through. The phone's own scrolling does the moving and stops
// on a cover; this only works out where each cover is for the place it has been scrolled to.
const deck = (() => {
  let box, stage, cards, words, kind, step, size, high, place = -1, front = -1, due = 0, texts = [];
  const watch = new ResizeObserver(() => { if (box?.isConnected && box.clientWidth) { const i = Math.max(0, place); measure(); go(i); } });
  const across = () => kind === "flow", at = () => (across() ? box.scrollLeft : box.scrollTop) / step;
  function measure() {
    const w = box.clientWidth, h = box.clientHeight; high = h;
    size = Math.round(across() ? Math.min(w * .6, (h - 84) / 1.3) : Math.min(w * .74, (h - 66) / 1.26)); step = across() ? Math.round(size * .5) : 84;
    stage.style.setProperty("--size", size + "px"); stage.style.height = h + "px"; stage.style.setProperty("--top", Math.round((h - 78 - size * 1.24) / 2) + "px"); const track = stage.parentElement, long = (cards.length - 1) * step;
    track.style.width = across() ? w + long + "px" : ""; track.style.height = across() ? "" : h + long + "px";
    track.querySelectorAll("s").forEach((s, i) => s.style[across() ? "left" : "top"] = i * step + "px");
  }
  // d is how many covers away from the front one, and in between while it moves
  function put(el, d, i) {
    const st = el.style;
    if (across()) {
      const near = Math.max(-1, Math.min(1, d)), far = d - near;
      st.transform = `translate3d(${near * size * .7 + far * size * .33}px,0,${-Math.abs(near) * size * .5 - Math.abs(far) * 12}px) rotateY(${-near * 56}deg)`; st.zIndex = 100 - Math.round(Math.abs(d) * 4);
    } else {
      const back = Math.max(0, d), k = Math.pow(.955, back), over = Math.min(1, Math.max(0, -d));   // those behind stand higher and smaller; the front one tips over towards you
      st.transform = `perspective(900px) translateY(${over * size * .16 - size * (.27 * (1 - Math.pow(.76, back)) + 1 - k)}px) scale(${k}) rotateX(${-over * 82}deg)`;
      st.opacity = over > .55 ? (1 - over) / .45 : d > 6 ? 7 - d : 1; st.zIndex = cards.length - i; st.setProperty("--shade", Math.min(.5, back * .1));
    }
  }
  function show() {
    due = 0; if (!box?.isConnected) return; place = Math.max(0, Math.min(cards.length - 1, at())); const lo = across() ? -4.5 : -1, hi = across() ? 4.5 : 7;
    cards.forEach((el, i) => { const d = i - place, on = d > lo && d < hi; if (on) put(el, d, i); if (on === el.hidden) el.hidden = !on; });
    const i = Math.round(place); if (i === front) return; cards[front]?.classList.remove("front"); front = i; cards[i].classList.add("front"); words.innerHTML = texts[i];
  }
  const go = (i, smooth) => { box.scrollTo({ [across() ? "left" : "top"]: i * step, behavior: smooth ? "smooth" : "instant" }); if (!smooth) show(); };
  return {
    // html: one button for each CD; says: the words under the front one
    html: (k, html, says) => (texts = says, `<div class="deck ${k}"><div class="track">${says.map(() => "<s></s>").join("")}<div class="stage3">${html}<p class="says" aria-hidden="true"></p></div></div></div>`),
    start(grid, k, i) {
      kind = k; box = grid.querySelector(".deck"); stage = box.querySelector(".stage3"); cards = [...stage.querySelectorAll(".cd")]; words = stage.querySelector(".says"); front = -1;
      watch.disconnect(); measure(); go(Math.max(0, i)); watch.observe(box); box.addEventListener("scroll", () => { due ||= requestAnimationFrame(show); }, { passive: true });
    },
    front: () => front, go
  };
})();
