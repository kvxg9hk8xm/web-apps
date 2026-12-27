import { objectsOn } from "./objects.mjs";
const MM = 72 / 25.4,
  el = (id) => document.getElementById(id);
const fit = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
export function createLayoutTools({ commit, say }) {
  let bounds,
    items = [],
    picked = -1,
    active = false,
    gesture = null,
    selectionKey = null;
  const layer = el("targets"),
    grid = el("pagegrid"),
    paper = el("paper"),
    opts = el("layoutopts");
  let preferences = { grid: false, ruler: false, snap: true, step: 5 };
  try {
    Object.assign(
      preferences,
      JSON.parse(localStorage.getItem("folio-alignment") || "{}"),
    );
  } catch {}
  for (const k of ["grid", "ruler", "snap", "step"]) {
    const input = el("guide-" + k);
    if (k === "step") input.value = preferences[k];
    else input.checked = preferences[k];
    input.onchange = () => {
      preferences[k] = k === "step" ? +input.value : input.checked;
      try {
        localStorage.setItem("folio-alignment", JSON.stringify(preferences));
      } catch {}
      guides();
    };
  }
  function guides() {
    if (!bounds) return;
    const w = bounds[2] - bounds[0],
      h = bounds[3] - bounds[1],
      step = MM * preferences.step;
    grid.hidden = !preferences.grid;
    grid.style.backgroundSize =
      (step / w) * 100 + "% " + (step / h) * 100 + "%";
    paper.classList.toggle("rulersOn", preferences.ruler);
    for (const axis of ["x", "y"]) {
      const ruler = el("ruler-" + axis);
      ruler.replaceChildren();
      if (!preferences.ruler) continue;
      const length = axis === "x" ? w : h,
        px = paper.clientWidth / w,
        major = 10 * Math.max(1, Math.ceil(30 / (10 * MM * px)));
      for (let mm = 0; mm * MM < length; mm += major / 2) {
        const t = document.createElement("span");
        t.style[axis === "x" ? "left" : "top"] =
          ((mm * MM) / length) * 100 + "%";
        if (mm % major === 0) t.textContent = mm;
        ruler.append(t);
      }
    }
  }
  function boxStyle(node, box) {
    let [a, b, r, d] = bounds;
    Object.assign(node.style, {
      left: ((box[0] - a) / (r - a)) * 100 + "%",
      top: ((box[1] - b) / (d - b)) * 100 + "%",
      width: ((box[2] - box[0]) / (r - a)) * 100 + "%",
      height: ((box[3] - box[1]) / (d - b)) * 100 + "%",
    });
  }
  function select(i) {
    picked = i;
    for (const b of layer.querySelectorAll(".movable"))
      b.classList.toggle("chosen", +b.dataset.idx === i);
    el("objbar").hidden = i < 0;
    if (i >= 0) {
      const o = items[i];
      el("objname").textContent = o.kind === "image" ? "画像" : "文字";
      for (const [j, a] of ["x", "y"].entries())
        el("obj" + a).value = ((o.box[j] - bounds[j]) / MM).toFixed(1);
    }
  }
  function nearest(i, box) {
    const [x, y] = box;
    let best = -1,
      dist = Infinity;
    items.forEach((o, j) => {
      let delta = Math.abs(o.box[0] - x) + Math.abs(o.box[1] - y);
      if (o.kind === i.kind && delta < dist) {
        dist = delta;
        best = j;
      }
    });
    return best;
  }
  function apply(o, box, action) {
    selectionKey = action === "delete" ? null : { o, box };
    try {
      commit(o, box, action);
    } catch (e) {
      selectionKey = null;
      say(e.message);
    }
  }
  function shift(o, dx, dy, snap = false, unit = 1) {
    const b = o.box,
      [x, y, r, t] = bounds,
      w = (b[2] - b[0]) * unit,
      h = (b[3] - b[1]) * unit;
    let a = b[0] + dx,
      c = b[1] + dy;
    const step = MM * preferences.step,
      threshold = Math.min(step * 0.24, (5 * (r - x)) / layer.clientWidth);
    function aligned(v, base, length) {
      for (const offset of [0, length]) {
        const nearest =
          base + Math.round((v + offset - base) / step) * step - offset;
        if (Math.abs(nearest - v) <= threshold) return nearest;
      }
      return v;
    }
    if (snap && preferences.snap) {
      a = aligned(a, x, w);
      c = aligned(c, y, h);
    }
    a = fit(a, x, r - w);
    c = fit(c, y, t - h);
    return [a, c, a + w, c + h];
  }
  function pointer(ev) {
    if (ev.button !== 0) return;
    const target = ev.currentTarget,
      i = +target.dataset.idx,
      o = items[i],
      resize = ev.target.classList.contains("resizeObj");
    select(i);
    target.focus({ preventScroll: true });
    ev.preventDefault();
    target.setPointerCapture(ev.pointerId);
    const startX = ev.clientX,
      startY = ev.clientY,
      rect = layer.getBoundingClientRect(),
      scale = (bounds[2] - bounds[0]) / rect.width;
    let moved = false,
      box = o.box,
      ghost = null;
    gesture = () => finish(false);
    function move(e) {
      const dx = e.clientX - startX,
        dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) {
        ghost = document.createElement("div");
        ghost.className = "dragGhost";
        const preview = document.createElement("img");
        preview.src = el("sheet").src;
        Object.assign(preview.style, {
          width: ((bounds[2] - bounds[0]) / (o.box[2] - o.box[0])) * 100 + "%",
          left: (-(o.box[0] - bounds[0]) / (o.box[2] - o.box[0])) * 100 + "%",
          top: (-(o.box[1] - bounds[1]) / (o.box[3] - o.box[1])) * 100 + "%",
        });
        ghost.append(preview);
        layer.append(ghost);
      }
      moved = true;
      if (resize) {
        const w = o.box[2] - o.box[0],
          h = o.box[3] - o.box[1],
          s = fit(
            1 + ((dx * w + dy * h) * scale) / (w * w + h * h),
            0.08,
            Math.min((bounds[2] - o.box[0]) / w, (bounds[3] - o.box[1]) / h),
          );
        box = [o.box[0], o.box[1], o.box[0] + w * s, o.box[1] + h * s];
      } else box = shift(o, dx * scale, dy * scale, !e.altKey);
      boxStyle(ghost, box);
      el("objx").value = ((box[0] - bounds[0]) / MM).toFixed(1);
      el("objy").value = ((box[1] - bounds[1]) / MM).toFixed(1);
    }
    function finish(save) {
      target.onpointermove = target.onpointerup = target.onpointercancel = null;
      gesture = null;
      ghost?.remove();
      if (save && moved) apply(o, box, "move");
      else select(i);
    }
    target.onpointermove = move;
    target.onpointerup = () => finish(true);
    target.onpointercancel = () => finish(false);
  }
  function mount(p, on) {
    bounds = p.getBounds();
    active = on;
    gesture = null;
    picked = -1;
    items = [];
    el("objbar").hidden = true;
    guides();
    if (!on) return;
    items = objectsOn(p).filter(
      (o) =>
        (o.stream !== undefined || o.kind === "image" || o.horizontal) &&
        o.box[2] - o.box[0] > 0.1 &&
        o.box[3] - o.box[1] > 0.1,
    );
    const sorted = items
      .map((o, i) => ({ o, i }))
      .sort(
        (a, b) =>
          (b.o.box[2] - b.o.box[0]) * (b.o.box[3] - b.o.box[1]) -
          (a.o.box[2] - a.o.box[0]) * (a.o.box[3] - a.o.box[1]),
      );
    for (const { o, i } of sorted) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "movable";
      b.dataset.idx = i;
      b.ariaLabel =
        (o.kind === "image" ? "画像" : o.text || "テキスト") + "を選択・移動";
      b.title = b.ariaLabel;
      b.innerHTML =
        '<span class="resizeObj" title="ドラッグで拡大・縮小"></span>';
      b.onpointerdown = pointer;
      b.onclick = () => select(i);
      b.onfocus = () => select(i);
      boxStyle(b, o.box);
      layer.append(b);
    }
    layer.onclick = (e) => {
      if (e.target === layer) select(-1);
    };
    if (selectionKey) {
      select(nearest(selectionKey.o, selectionKey.box));
      selectionKey = null;
    }
  }
  el("objplace").onclick = () => {
    if (picked < 0) return;
    const o = items[picked],
      x = el("objx"),
      y = el("objy");
    if (!x.value || !y.value || !x.checkValidity() || !y.checkValidity())
      return;
    apply(
      o,
      shift(
        o,
        +x.value * MM + bounds[0] - o.box[0],
        +y.value * MM + bounds[1] - o.box[1],
      ),
      "move",
    );
  };
  el("objcopy").onclick = () => {
    if (picked >= 0) {
      const o = items[picked];
      apply(o, shift(o, 4 * MM, 4 * MM), "copy");
    }
  };
  el("objdelete").onclick = () => {
    if (picked >= 0) apply(items[picked], items[picked].box, "delete");
  };
  document.addEventListener("keydown", (e) => {
    if (
      !active ||
      document.querySelector("dialog[open]") ||
      e.target.closest("input,select,textarea,[contenteditable=true]")
    )
      return;
    if (e.key === "Escape") {
      gesture?.();
      select(-1);
      return;
    }
    if (picked < 0 || gesture) return;
    if (e.key === "Delete") {
      e.preventDefault();
      el("objdelete").click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      el("objcopy").click();
      return;
    }
    const directions = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (!directions[e.key]) return;
    e.preventDefault();
    const o = items[picked],
      u = MM * (e.shiftKey ? 1 : 0.1);
    apply(o, shift(o, ...directions[e.key].map((v) => v * u)), "move");
  });
  document.addEventListener("pointerdown", (e) => {
    if (!opts.contains(e.target)) opts.open = false;
  });
  return { mount };
}
