import { m, append, resource, replace } from "./engine.mjs";
const I = m.Matrix.identity;
const rectArr = (o) => Array.from({ length: 4 }, (_, i) => o.get(i).asNumber());
function streams(p) {
  const c = p.getObject().get("Contents");
  return c.isArray()
    ? Array.from({ length: c.length }, (_, i) => c.get(i))
    : [c];
}
function imported(p) {
  const st = p.toStructuredText("preserve-images"),
    objects = [];
  let line;
  st.walk({
    beginLine(box, w, dir) {
      line = {
        kind: "text",
        box,
        text: "",
        chars: [],
        horizontal: !w && dir[0] > 0.99,
      };
      objects.push(line);
    },
    onChar(c, pos) {
      line.text += c;
      line.chars.push(pos);
    },
    onImageBlock(box, matrix, img) {
      objects.push({ kind: "image", box, matrix, img });
    },
  });
  st.destroy();
  return objects.filter((o) => o.kind === "image" || o.text.trim());
}
export function objectsOn(p) {
  const known = [];
  for (const [i, s] of streams(p).entries()) {
    const box = s.get("FolioBounds");
    if (box.isArray() && box.length === 4) {
      known.push({
        stream: i,
        kind: s.get("FolioKind").asString(),
        box: m.Rect.transform(rectArr(box), p.getTransform()),
      });
    }
  }
  const others = imported(p).filter(
    (o) =>
      !known.some((k) => {
        const x = (o.box[0] + o.box[2]) / 2,
          y = (o.box[1] + o.box[3]) / 2;
        return (
          o.kind === k.kind &&
          x >= k.box[0] - 0.5 &&
          x <= k.box[2] + 0.5 &&
          y >= k.box[1] - 0.5 &&
          y <= k.box[3] + 0.5
        );
      }),
  );
  return [...others, ...known];
}
function captureText(d, p, o) {
  const [x, y, r, b] = p.getBounds(),
    buf = new m.Buffer(),
    writer = new m.DocumentWriter(buf, "pdf", "compress"),
    target = writer.beginPage([0, 0, r, b]);
  const pointKey = (x, y) => Math.round(x * 10) + "," + Math.round(y * 10),
    points = new Set(o.chars.map((a) => pointKey(...a)));
  let found = 0;
  function glyphs(text, ctm, draw) {
    const part = new m.Text();
    let count = 0;
    text.walk({
      showGlyph(font, trm, gid, unicode, wmode) {
        const t = m.Matrix.concat(trm, ctm);
        if (points.has(pointKey(t[4], t[5]))) {
          part.showGlyph(font, trm, gid, unicode, wmode);
          count++;
        }
      },
    });
    if (count) {
      draw(part);
      found += count;
    }
    part.destroy();
  }
  const dev = new m.Device({
    fillText(t, ctm, ...args) {
      glyphs(t, ctm, (sub) => target.fillText(sub, ctm, ...args));
    },
    strokeText(t, stroke, ctm, ...args) {
      glyphs(t, ctm, (sub) => target.strokeText(sub, stroke, ctm, ...args));
    },
  });
  p.runPageContents(dev, I);
  dev.close();
  dev.destroy();
  writer.endPage();
  writer.close();
  target.destroy();
  writer.destroy();
  const extracted = new m.PDFDocument(buf);
  buf.destroy();
  try {
    const page = extracted.loadPage(0),
      st = page.toStructuredText("");
    const text = st.asText();
    st.destroy();
    page.destroy();
    if (!found || text.replace(/\s/g, "") !== o.text.replace(/\s/g, ""))
      throw Error("この文字列は他の描画と分離できません。");
    const obj = extracted.findPage(0),
      content = obj.get("Contents"),
      body = new m.Buffer();
    for (const s of content.isArray()
      ? Array.from({ length: content.length }, (_, i) => content.get(i))
      : [content]) {
      const part = s.readStream();
      body.writeBuffer(part);
      body.writeLine("");
      part.destroy();
    }
    const form = d.addStream(body.asUint8Array().slice(), {
      Type: "XObject",
      Subtype: "Form",
      BBox: [0, 0, r, b],
      Resources: d.graftObject(obj.getInheritable("Resources")),
    });
    body.destroy();
    return { form, ops: (key) => "1 0 0 -1 0 " + b + " cm /" + key + " Do" };
  } finally {
    extracted.destroy();
  }
}
function captureImage(d, o) {
  const form = d.addImage(o.img);
  return {
    form,
    ops: (key) =>
      m.Matrix.concat([1, 0, 0, -1, 0, 1], o.matrix).join(" ") +
      " cm /" +
      key +
      " Do",
  };
}
function removeImported(p, d, o) {
  if (o.kind === "text") {
    if (!o.horizontal) throw Error("この向きの文字は個別に移動できません。");
    replace(d, p, o, "", 0, "");
    return;
  }
  const original = imported(p).filter((v) => v.kind === "image"),
    cx = (o.box[0] + o.box[2]) / 2,
    cy = (o.box[1] + o.box[3]) / 2;
  const r = p.createAnnotation("Redact");
  r.setRect([cx - 0.1, cy - 0.1, cx + 0.1, cy + 0.1]);
  r.applyRedaction(0, 1, 0, 1);
  const expected = original.map((v) => v.box.join(",")).sort();
  expected.splice(expected.indexOf(o.box.join(",")), 1);
  const after = imported(p)
    .filter((v) => v.kind === "image")
    .map((v) => v.box.join(","))
    .sort();
  if (expected.join("|") !== after.join("|"))
    throw Error("重なる画像を個別に分離できません。");
}
export function transformObject(d, p, o, newBox, action = "move") {
  const [x, y, r, b] = o.box,
    [a, t, c, e] = newBox,
    sx = (c - a) / (r - x),
    sy = (e - t) / (b - y);
  const change = [sx, 0, 0, sy, a - x * sx, t - y * sy],
    pageMatrix = p.getTransform();
  if (o.stream !== undefined) {
    const refs = streams(p),
      old = refs[o.stream],
      array = d.newArray();
    let changed;
    if (action !== "delete") {
      const buf = old.readStream(),
        src = buf.asString();
      buf.destroy();
      if (!src.startsWith("Q q "))
        throw Error("この項目の描画形式を認識できません。");
      const native = m.Matrix.concat(
        m.Matrix.concat(pageMatrix, change),
        m.Matrix.invert(pageMatrix),
      );
      changed = d.addStream(
        "Q q " + native.join(" ") + " cm " + src.slice(4),
        {},
      );
      changed.put(
        "FolioBounds",
        m.Rect.transform(newBox, m.Matrix.invert(pageMatrix)),
      );
      changed.put("FolioKind", d.newString(o.kind));
    }
    refs.forEach((v, i) =>
      array.push(
        i !== o.stream || action === "copy"
          ? v
          : changed || d.addStream("Q", {}),
      ),
    );
    if (action === "copy") {
      array.push(d.addStream("q", {}));
      array.push(changed);
    }
    p.getObject().put("Contents", array);
    return;
  }
  const captured =
    action === "delete"
      ? null
      : o.kind === "text"
        ? captureText(d, p, o)
        : captureImage(d, o);
  if (action !== "copy") removeImported(p, d, o);
  if (captured) {
    const key = resource(d, p, "XObject", captured.form);
    append(d, p, change.join(" ") + " cm " + captured.ops(key), newBox, o.kind);
  }
}
