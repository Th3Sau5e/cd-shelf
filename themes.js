// The themes offered in Settings. Their colours are in themes.css, made by tools/make-themes.js.
// The choice is kept on this phone. With no choice, or one this version does not know, the app is pink.
const LOOKS = [
  ["pink", "Pink", "y2k"], ["blue", "Blue", "y2k"], ["purple", "Purple", "y2k"], ["aqua", "Aqua", "y2k"], ["green", "Green", "y2k"], ["orange", "Orange", "y2k"],
  ["white", "White", "simple"], ["gray", "Gray", "simple"], ["black", "Black", "simple"]
].map(([id, name, style]) => ({ id, name, style }));
const root = document.documentElement, look = () => root.dataset.look, simple = () => root.dataset.style === "simple";
// ---------- your own colours ----------
// A main colour and a background are picked; every other colour is worked out from them, so that text can always be read.
const hex = v => "#" + v.map(x => Math.round(x).toString(16).padStart(2, "0")).join(""), parts = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, part) => { const [x, y] = [parts(a), parts(b)]; return hex(x.map((v, i) => v + (y[i] - v) * part)); };
const light = c => { const [r, g, b] = parts(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const best = on => contrast("#ffffff", on) >= contrast("#000000", on) ? "#ffffff" : "#000000";
// moves a colour towards another in small steps until it stands out enough
const until = (c, to, on, least) => { let out = c; for (let i = 1; i <= 20 && on.some(o => contrast(out, o) < least); i++) out = mix(c, to, i / 20); return out; };
function shades({ main, back }) {
  const edge = best(back), away = edge === "#ffffff" ? "#000000" : "#ffffff", roomy = contrast(edge, back) > 9;
  const soft = roomy ? mix(back, edge, .1) : mix(back, away, .25), both = [back, soft];
  const ink = until(mix(edge, main, .12), edge, both, 7), dim = until(mix(ink, back, .4), edge, both, 5), hot = until(main, edge, [back], 1.6), onhot = best(hot), other = onhot === "#ffffff" ? "#000000" : "#ffffff";
  const tag = until(hot, edge, both, 4.6), lift = k => mix(back, away, k), v = { bg: back, ink, dim, soft, line: mix(back, edge, .28), hot, onhot, field: hot, tag, shine: away, edge: other, scan: light(back) > .65 ? "#ffffff80" : "#ffffff0d" };
  const p = { 19: mix(back, edge, .5), 20: mix(hot, other, .25), 21: hot + "2e", 22: hot + "2e", 23: hot + "38", 24: hot + "38", 25: away + "59", 26: away + "59", 27: hot + "24", 28: hot + "24", 29: away + "40", 30: away + "40", 31: away + "80",
    12: hot, 32: tag, 33: ink, 34: tag, 35: ink, 36: tag, 37: tag, 38: lift(.6), 39: lift(.6), 40: "#00000033", 41: mix(back, edge, .5), 42: lift(.7), 43: lift(.3), 44: lift(.3), 45: lift(.15), 46: lift(.15), 47: lift(.5), 48: lift(.5), 49: ink, 50: ink, 51: "#000000a0", 52: lift(.5), 53: "#1d1a20", 54: "#ffffff", 55: "#ffffff59" };
  for (const k in p) v["p" + k] = p[k];
  return { v, scheme: edge === "#000000" ? "light" : "dark" };
}
const tidy = o => ({ main: /^#[0-9a-f]{6}$/i.test(o?.main) ? o.main : "#d1106e", back: /^#[0-9a-f]{6}$/i.test(o?.back) ? o.back : "#fbdcea", style: o?.style === "simple" ? "simple" : "y2k" });
let mine = tidy(); try { mine = tidy(JSON.parse(localStorage.getItem("cd-shelf-own"))); } catch {}
let worn = [];
function wear(id) {
  const l = id === "own" ? { id, style: mine.style } : LOOKS.find(x => x.id === id) || LOOKS[0]; root.dataset.look = l.id; root.dataset.style = l.style;
  for (const k of worn) root.style.removeProperty(k); worn = []; root.style.colorScheme = "";
  root.style.setProperty("--own1", mine.main); root.style.setProperty("--own2", mine.back);
  if (id !== "own") return;
  const { v, scheme } = shades(mine); for (const k in v) { root.style.setProperty("--" + k, v[k]); worn.push("--" + k); }
  root.style.colorScheme = scheme;
}
function setOwn(change) {
  mine = tidy({ ...mine, ...change });
  try { localStorage.setItem("cd-shelf-own", JSON.stringify(mine)); } catch { setLook("own"); return false; }
  return setLook("own");
}
// the strip around the phone's clock takes the theme's background
function bars() { const m = document.querySelector("meta[name=theme-color]"), b = document.querySelector("#app"); if (m && b) m.content = getComputedStyle(b).backgroundColor; }
function setLook(id) {
  wear(id); bars();
  try { localStorage.setItem("cd-shelf-look", look()); return true; } catch { return false; }
}
{ let id; try { id = localStorage.getItem("cd-shelf-look"); } catch {} wear(id); }
addEventListener("load", bars); matchMedia("(prefers-color-scheme: dark)").addEventListener("change", bars);
