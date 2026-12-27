import * as m from "./vendor/mupdf.js";
export { m };
let font;
const fonts = new WeakMap();
export function initFont(data) {
  font = new m.Font("Folio Gothic", data);
}
function glyphs(s) {
  return [...s]
    .map((c) => {
      const g = font.encodeCharacter(c);
      if (!g) throw Error("この書体には「" + c + "」がありません。");
      return g.toString(16).padStart(4, "0");
    })
    .join("");
}
export function width(s, z) {
  return [...s].reduce(
    (a, c) => a + font.advanceGlyph(font.encodeCharacter(c)) * z,
    0,
  );
}
function clone(d, o) {
  const n = d.newDictionary();
  if (o.isDictionary()) o.forEach((v, k) => n.put(k, v));
  return n;
}
export function resource(d, p, group, val) {
  const r = clone(d, p.getObject().getInheritable("Resources")),
    g = clone(d, r.get(group));
  let k = "Folio" + g.length;
  while (!g.get(k).isNull()) k += "x";
  g.put(k, val);
  r.put(group, g);
  p.getObject().put("Resources", r);
  return k;
}
export function append(d, p, s, box, kind = "text") {
  const o = p.getObject(),
    prev = o.get("Contents"),
    a = d.newArray();
  a.push(d.addStream("q", {}));
  if (prev.isArray()) prev.forEach((v) => a.push(v));
  else if (!prev.isNull()) a.push(prev);
  const inserted = d.addStream(
    "Q q " + m.Matrix.invert(p.getTransform()).join(" ") + " cm " + s + " Q",
    {},
  );
  if (box) {
    inserted.put(
      "FolioBounds",
      m.Rect.transform(box, m.Matrix.invert(p.getTransform())),
    );
    inserted.put("FolioKind", d.newString(kind));
  }
  a.push(inserted);
  o.put("Contents", a);
  return inserted;
}
export function write(
  d,
  p,
  s,
  x,
  y,
  size,
  color = "0.13 0.17 0.17",
  maxWidth = Infinity,
) {
  if (!fonts.has(d)) fonts.set(d, d.addFont(font));
  const k = resource(d, p, "Font", fonts.get(d));
  let rows = [""];
  for (const c of s) {
    let i = rows.length - 1;
    if (c === "\n") {
      rows.push("");
      continue;
    }
    if (rows[i] && width(rows[i] + c, size) > maxWidth) rows.push(c);
    else rows[i] += c;
  }
  append(
    d,
    p,
    rows
      .map(
        (l, i) =>
          "BT /" +
          k +
          " " +
          size +
          " Tf " +
          color +
          " rg 1 0 0 -1 " +
          x +
          " " +
          (y + i * size * 1.32) +
          " Tm <" +
          glyphs(l) +
          "> Tj ET",
      )
      .join("\n"),
    [
      x,
      y - size,
      x + Math.max(...rows.map((t) => width(t, size))),
      y + (rows.length - 1) * size * 1.32 + size * 0.24,
    ],
  );
}
export function picture(d, p, data, x, y, w) {
  let im = new m.Image(data),
    h = (w * im.getHeight()) / im.getWidth(),
    k = resource(d, p, "XObject", d.addImage(im));
  append(
    d,
    p,
    w + " 0 0 " + -h + " " + x + " " + (y + h) + " cm /" + k + " Do",
    [x, y, x + w, y + h],
    "image",
  );
  im.destroy();
}
export function lines(p) {
  const st = p.toStructuredText("");
  let list = [],
    cur;
  st.walk({
    beginLine: (box, mode, dir) => {
      cur = { box, text: "", horizontal: !mode && dir[0] > 0.99 };
      list.push(cur);
    },
    onChar: (c, pos, f, size) => {
      if (!cur.text) {
        cur.pos = pos;
        cur.size = size;
      }
      cur.text += c;
    },
  });
  st.destroy();
  return list.filter((l) => l.text.trim());
}
export function replace(d, p, l, s, size, color) {
  const originalLines = lines(p).map((item) => item.text);
  const targetIndex = originalLines.indexOf(l.text);
  originalLines.splice(targetIndex, 1);
  let [a, b, c, e] = l.box;
  const r = p.createAnnotation("Redact");
  r.setRect([a - 0.2, b + (e - b) * 0.25, c + 0.2, b + (e - b) * 0.75]);
  r.applyRedaction(0, 0, 0, 0);
  const remaining = lines(p).map((item) => item.text);
  if (
    JSON.stringify(remaining.slice().sort()) !==
    JSON.stringify(originalLines.sort())
  )
    throw Error(
      "隣接する文字と重なるため、この行を個別に置換できません。文章エディターを使用してください。",
    );
  if (s)
    write(d, p, s, ...l.pos, size, color, p.getBounds()[2] - l.pos[0] - 10);
}
export function bytes(d) {
  let b = d.saveToBuffer("compress,garbage=1");
  let out = b.asUint8Array().slice();
  b.destroy();
  return out;
}

// Rich runs share a baseline. Script offsets are expressed in the base font size.
let mincho;
export function initMincho(data) {
  mincho = new m.Font("Folio Mincho", data);
}
export function writeRich(d, p, runs, x, y, size, color, family) {
  const f = family === "mincho" ? mincho : font,
    key = resource(d, p, "Font", d.addFont(f));
  let dx = x,
    dy = y,
    ops = [],
    farRight = x,
    right = p.getBounds()[2];
  const scripts = ["₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾"];
  const normalized = [];
  for (const run of runs) {
    for (const ch of run.text) {
      const which = scripts.findIndex((set) => set.includes(ch));
      const script = which < 0 ? run.script : which === 0 ? "sub" : "sup";
      const text =
        which < 0 ? ch : "0123456789+-=()"[scripts[which].indexOf(ch)];
      const prev = normalized.at(-1);
      if (
        prev &&
        prev.bold === run.bold &&
        prev.italic === run.italic &&
        prev.script === script
      )
        prev.text += text;
      else normalized.push({ ...run, text, script });
    }
  }
  for (const run of normalized) {
    const z = run.script ? size * 0.68 : size,
      offset =
        run.script === "sup"
          ? -size * 0.44
          : run.script === "sub"
            ? size * 0.23
            : 0;
    let start = dx,
      codes = "";
    const flush = () => {
      if (!codes) return;
      ops.push(
        "BT /" +
          key +
          " " +
          z +
          " Tf " +
          color +
          " rg " +
          color +
          " RG " +
          (run.bold ? "2 Tr " + z * 0.035 + " w" : "0 Tr") +
          " 1 0 " +
          (run.italic ? 0.22 : 0) +
          " -1 " +
          start +
          " " +
          (dy + offset) +
          " Tm <" +
          codes +
          "> Tj ET",
      );
      codes = "";
    };
    for (const ch of run.text) {
      if (ch === "\n") {
        flush();
        dx = start = x;
        dy += size * 1.45;
        continue;
      }
      const gid = f.encodeCharacter(ch);
      if (!gid) throw Error("この書体には「" + ch + "」がありません。");
      const advance = f.advanceGlyph(gid) * z;
      if (dx > x && dx + advance > right) {
        flush();
        dx = start = x;
        dy += size * 1.45;
      }
      if (!codes) start = dx;
      codes += gid.toString(16).padStart(4, "0");
      dx += advance;
      farRight = Math.max(farRight, dx);
    }
    flush();
  }
  if (ops.length)
    append(d, p, ops.join("\n"), [
      x,
      y - size * 1.15,
      farRight,
      dy + size * 0.38,
    ]);
}
