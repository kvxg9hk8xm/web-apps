import { createLayoutTools } from "./layout-tools.mjs";
import { transformObject } from "./objects.mjs";
import { convert } from "./exports.mjs";
import { richFields, setupRich, readRuns } from "./rich-input.mjs";
import {
  m,
  initFont,
  initMincho,
  writeRich,
  bytes,
  write,
  width,
  lines,
  replace,
  picture,
} from "./engine.mjs";
const $ = (id) => document.getElementById(id),
  say = (s) => ($("status").textContent = s);
let doc,
  index = 0,
  zoom = 1,
  mode = "select",
  history = [],
  future = [],
  snapshot,
  version = 0,
  thumbObs,
  action,
  renderURL,
  working = false;
const layout = createLayoutTools({
  say,
  commit: (o, box, action) =>
    mutate(
      () => {
        const p = current();
        try {
          transformObject(doc, p, o, box, action);
        } finally {
          p.destroy();
        }
      },
      action === "delete"
        ? "項目を削除しました。"
        : action === "copy"
          ? "項目を複製しました。"
          : "位置・サイズを更新しました。",
    ),
});
const groups = [
  ["", [["select", "選択・移動"]]],
  [
    "ページ操作",
    [
      ["merge", "PDFを結合"],
      ["split", "分離・抽出"],
      ["rotate", "ページ回転"],
      ["sort", "並べ替え"],
      ["pageops", "ページを編集"],
      ["find", "文書内検索"],
    ],
  ],
  [
    "コンテンツ編集",
    [
      ["text", "テキストを挿入"],
      ["image", "画像を挿入"],
      ["edit", "本文を編集"],
      ["writer", "文章エディター"],
    ],
  ],
  [
    "ページ装飾",
    [
      ["num", "ページ番号"],
      ["head", "ヘッダー・フッター"],
    ],
  ],
];
function safe(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      say("処理できませんでした：" + e.message);
      if ($("dialog").open) {
        $("error").textContent = e.message;
      }
    }
  };
}
for (const [i, [name, items]] of groups.entries()) {
  if (name) {
    let el = document.createElement("div");
    el.className = "group";
    el.textContent = name;
    $("tools").append(el);
  }
  for (const [k, label] of items) {
    let b = document.createElement("button");
    b.className = "tool " + (i === 2 ? "insert" : i === 3 ? "layoutTool" : "");
    b.dataset.tool = k;
    b.innerHTML = "<i>" + icon(k) + "</i>" + label;
    b.onclick = safe(() => tool(k));
    $("tools").append(b);
  }
}
function current(p) {
  return doc.loadPage(p ?? index);
}
function imagePage(i, w) {
  const p = current(i),
    b = p.getBounds(),
    s = Math.min(w / (b[2] - b[0]), 2400 / (b[3] - b[1])),
    pix = p.toPixmap(m.Matrix.scale(s, s), m.ColorSpace.DeviceRGB, false, true);
  const url = URL.createObjectURL(
    new Blob([pix.asPNG()], { type: "image/png" }),
  );
  pix.destroy();
  p.destroy();
  return url;
}
function draw() {
  const n = doc.countPages();
  index = Math.max(0, Math.min(index, n - 1));
  $("pageNo").textContent = index + 1;
  $("total").textContent = " / " + n;
  $("prev").disabled = !index;
  $("next").disabled = index === n - 1;
  $("undo").disabled = !history.length;
  $("redo").disabled = !future.length;
  $("percent").textContent = Math.round(zoom * 100) + "%";
  const desk = $("desk");
  const w =
    Math.max(
      160,
      Math.min(510, desk.clientWidth - (innerWidth <= 690 ? 20 : 40)),
    ) * zoom;
  $("paper").style.width = w + "px";
  if (renderURL) URL.revokeObjectURL(renderURL);
  renderURL = imagePage(
    index,
    Math.min(1800, w * (devicePixelRatio || 1) * 1.45),
  );
  $("sheet").src = renderURL;
  document
    .querySelectorAll(".thumb")
    .forEach((t, i) => t.classList.toggle("selected", i === index));
  setMode(mode);
}
function thumbs() {
  version++;
  thumbObs?.disconnect();
  for (const img of $("thumbs").querySelectorAll("img[src]"))
    URL.revokeObjectURL(img.src);
  $("thumbs").replaceChildren();
  const n = doc.countPages();
  $("count").textContent = n;
  thumbObs = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          let el = e.target,
            img = el.querySelector("img");
          if (!img.hasAttribute("src")) img.src = imagePage(+el.dataset.n, 150);
          thumbObs.unobserve(el);
        }
    },
    { root: document.querySelector(".pages"), rootMargin: "180px" },
  );
  for (let i = 0; i < n; i++) {
    let b = document.createElement("button");
    b.className = "thumb";
    b.dataset.n = i;
    b.innerHTML =
      '<img alt="" loading="lazy" style="min-height:45px"><span>' +
      (i + 1) +
      "</span>";
    b.ariaLabel = i + 1 + "ページへ";
    b.onclick = safe(() => go(i));
    b.draggable = true;
    b.title = "ドラッグして並べ替え";
    b.querySelector("img").draggable = false;
    b.onpointerdown = (e) => {
      if (e.pointerType === "mouse") return;
      let startY = e.clientY,
        target = null,
        active = false,
        timer = setTimeout(() => {
          active = true;
          b.setPointerCapture(e.pointerId);
          b.classList.add("lifting");
        }, 320);
      b.onpointermove = (ev) => {
        if (!active) {
          if (Math.abs(ev.clientY - startY) > 8) clearTimeout(timer);
          return;
        }
        const area = $("thumbs").closest(".pages"),
          bounds = area.getBoundingClientRect();
        if (ev.clientY < bounds.top + 40) area.scrollTop -= 14;
        if (ev.clientY > bounds.bottom - 40) area.scrollTop += 14;
        target?.classList.remove("dropTarget");
        target = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest(".thumb");
        target?.classList.add("dropTarget");
      };
      const end = (ev) => {
        clearTimeout(timer);
        target?.classList.remove("dropTarget");
        b.classList.remove("lifting");
        b.onpointermove = b.onpointercancel = b.onpointerup = null;
        if (
          active &&
          target &&
          ev.type === "pointerup" &&
          Number(target.dataset.n) !== i
        ) {
          movePage(i, Number(target.dataset.n));
          ev.preventDefault();
        }
      };
      b.onpointerup = b.onpointercancel = end;
    };
    b.ondragstart = (e) => {
      e.dataTransfer.setData("application/x-folio-page", String(i));
      e.dataTransfer.effectAllowed = "move";
    };
    b.ondragover = (e) => {
      if (e.dataTransfer.types.includes("application/x-folio-page")) {
        e.preventDefault();
        b.classList.add("dropTarget");
      }
    };
    b.ondragleave = () => b.classList.remove("dropTarget");
    b.ondrop = safe((e) => {
      e.preventDefault();
      b.classList.remove("dropTarget");
      const raw = e.dataTransfer.getData("application/x-folio-page");
      if (!/^\d+$/.test(raw)) return;
      const from = +raw;
      if (from === i || from >= n) return;
      movePage(from, i);
    });
    $("thumbs").append(b);
    thumbObs.observe(b);
  }
}
function movePage(from, to) {
  const order = Array.from({ length: doc.countPages() }, (_, j) => j);
  order.splice(from, 1);
  order.splice(to, 0, from);
  mutate(
    () => {
      doc.rearrangePages(order);
      index = order.indexOf(index);
    },
    from + 1 + "ページ目を" + (to + 1) + "番目に移動しました。",
  );
}
$("pagetoggle").onclick = () => {
  const open = document.querySelector(".pages").classList.toggle("mobileOpen");
  $("pagetoggle").setAttribute("aria-expanded", String(open));
};
function state() {
  return { data: snapshot, index };
}
function restore(s) {
  doc.destroy();
  doc = new m.PDFDocument(s.data);
  snapshot = s.data;
  index = s.index;
  mode = "select";
  thumbs();
  draw();
}
function mutate(fn, msg) {
  const prev = state();
  try {
    fn();
    const newBytes = bytes(doc);
    restore({ data: newBytes, index });
    history.push(prev);
    while (
      history.length > 12 ||
      (history.length > 1 &&
        history.reduce((n, s) => n + s.data.length, 0) > 90e6)
    )
      history.shift();
    future = [];
    $("undo").disabled = false;
    $("redo").disabled = true;
    say(msg);
  } catch (e) {
    restore(prev);
    throw e;
  }
}
function go(i) {
  index = i;
  mode = "select";
  draw();
  $("desk").scrollTop = 0;
  say(index + 1 + "ページを表示中");
}
function setMode(k) {
  mode = k;
  document
    .querySelectorAll(".tool")
    .forEach((e) => e.classList.toggle("active", e.dataset.tool === k));
  const layer = $("targets");
  layer.replaceChildren();
  layer.onclick = null;
  layer.style.cursor = "default";
  const displayed = current();
  try {
    layout.mount(displayed, k === "select");
  } finally {
    displayed.destroy();
  }
  if (k === "edit") {
    const p = current(),
      [x, y, r, b] = p.getBounds(),
      ls = lines(p).filter((l) => l.horizontal);
    p.destroy();
    for (const l of ls) {
      let h = document.createElement("button");
      h.className = "hit";
      h.ariaLabel = l.text;
      h.title = l.text;
      const [a, t, c, d] = l.box;
      Object.assign(h.style, {
        left: ((a - x) / (r - x)) * 100 + "%",
        top: ((t - y) / (b - y)) * 100 + "%",
        width: ((c - a) / (r - x)) * 100 + "%",
        height: ((d - t) / (b - y)) * 100 + "%",
      });
      h.onclick = () => textDialog(l);
      layer.append(h);
    }
    say(
      ls.length
        ? "修正する行を選んでください。"
        : "編集可能な横書き文字が見つかりません。スキャン画像にはテキストを挿入できます。",
    );
  }
  if (k === "text" || k === "image") {
    layer.style.cursor = "crosshair";
    say("ページ上で挿入位置を選んでください。");
    layer.onclick = safe((e) => {
      const rect = layer.getBoundingClientRect(),
        p = current(),
        [a, b, c, d] = p.getBounds();
      p.destroy();
      const pos = [
        a + ((e.clientX - rect.left) / rect.width) * (c - a),
        b + ((e.clientY - rect.top) / rect.height) * (d - b),
      ];
      if (k === "text") textDialog(null, pos);
      else imageDialog(pos);
    });
  }
}
function modal(title, html, fn, label = "適用") {
  $("title").textContent = title;
  $("fields").innerHTML = html + '<p id="error" role="alert"></p>';
  if ($("scope"))
    $("scope").onchange = () => {
      $("rangeLabel").hidden = val("scope") !== "range";
    };
  $("apply").textContent = label;
  action = fn;
  $("dialog").showModal();
}
const val = (id) => $(id).value;
const input = (id, label, value = "", type = "text", attrs = "") =>
  "<label>" +
  label +
  '<input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  value +
  '" ' +
  attrs +
  "></label>";
function scope(all = false) {
  return (
    '<label>対象ページ<select id="scope"><option value="current">このページ</option><option value="all" ' +
    (all ? "selected" : "") +
    '>すべてのページ</option><option value="range">範囲を指定</option></select></label><label id="rangeLabel" hidden>ページ範囲<input id="range" placeholder="例：1, 3-5"></label>'
  );
}
function selectedPages(n) {
  return val("scope") === "all"
    ? Array.from({ length: n }, (_, i) => i)
    : val("scope") === "current"
      ? [index]
      : parseRange(val("range"), n);
}
let minchoReady;
async function loadMincho() {
  if (!minchoReady)
    minchoReady = fetch("vendor/mincho.ttf")
      .then(async (r) => {
        if (!r.ok) throw Error("明朝体の読み込みに失敗しました。");
        initMincho(new Uint8Array(await r.arrayBuffer()));
      })
      .catch((e) => {
        minchoReady = null;
        throw e;
      });
  return minchoReady;
}
function colorField() {
  return (
    '<label>文字色<div class="swatch">' +
    input("color", "", "#24382b", "color").replace(/<\/?label>/g, "") +
    '<output id="colorValue">#24382B</output></div></label>'
  );
}
function textDialog(l, pos) {
  modal(
    l ? "本文を編集" : "テキストを挿入",
    richFields +
      input(
        "size",
        "文字サイズ（pt）",
        Math.round(l?.size || 14),
        "number",
        'min="4" max="240" required',
      ) +
      colorField() +
      (l ? "" : scope()),
    async () => {
      const runs = readRuns($("rich")),
        size = +val("size"),
        color = val("color")
          .slice(1)
          .match(/../g)
          .map((v) => parseInt(v, 16) / 255)
          .join(" "),
        family = val("family");
      if (!l && !runs.some((r) => r.text.trim()))
        throw Error("挿入する文字を入力してください。");
      if (family === "mincho") await loadMincho();
      const ids = l ? [index] : selectedPages(doc.countPages());
      mutate(() => {
        for (const i of ids) {
          const page = current(i);
          try {
            if (l) replace(doc, page, l, "", size, color);
            const [x, y] = l ? l.pos : [pos[0], pos[1] + size];
            if (x >= page.getBounds()[2] || y > page.getBounds()[3])
              throw Error("指定位置が対象ページの外にあります。");
            writeRich(doc, page, runs, x, y, size, color, family);
          } finally {
            page.destroy();
          }
        }
      }, "テキストを更新しました。");
    },
  );
  $("rich").textContent = l?.text || "";
  setupRich();
  $("color").oninput = () => {
    $("colorValue").textContent = val("color").toUpperCase();
    $("rich").style.color = val("color");
  };
}
function imageDialog(pos) {
  let p = current(),
    max = Math.max(1, Math.floor(p.getBounds()[2] - pos[0]));
  p.destroy();
  modal(
    "画像を挿入",
    '<label>画像ファイル<input id="imgfile" type="file" accept="image/png,image/jpeg" required></label>' +
      input(
        "imgw",
        "表示幅（pt）",
        Math.min(160, max),
        "number",
        'min="1" max="' + max + '" required',
      ) +
      scope(),
    async () => {
      const data = new Uint8Array(await $("imgfile").files[0].arrayBuffer());
      mutate(() => {
        for (const i of selectedPages(doc.countPages())) {
          let p = current(i);
          try {
            picture(doc, p, data, ...pos, +val("imgw"));
          } finally {
            p.destroy();
          }
        }
      }, "画像を挿入しました。");
    },
  );
}
function parseRange(s, n) {
  if (!s.trim()) throw Error("ページ範囲を入力してください。");
  let result = [];
  for (let a of s.normalize("NFKC").replaceAll("、", ",").split(",")) {
    let t = a.trim().match(/^(\d+)(?:\s*[-–〜]\s*(\d+))?$/);
    if (!t) throw Error("例：1, 3-5 の形式で指定してください。");
    let b = +t[1],
      e = +(t[2] || b);
    if (b < 1 || e > n || e < b)
      throw Error("文書内のページ番号を指定してください。");
    for (let i = b; i <= e; i++) result.push(i - 1);
  }
  if (new Set(result).size !== result.length)
    throw Error("同じページが複数回指定されています。");
  return result;
}
function download(data, name, mime = "application/pdf") {
  let a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function pick(multi, callback) {
  const f = $("picker");
  f.value = "";
  f.accept = "application/pdf,.pdf";
  f.multiple = multi;
  f.onchange = safe(async () => {
    if (f.files.length) await callback([...f.files]);
  });
  f.click();
}
async function loadFile(f) {
  let d = new m.PDFDocument(await f.arrayBuffer());
  if (d.needsPassword()) {
    d.destroy();
    throw Error("パスワード保護されたPDFには対応していません。");
  }
  if (!d.countPages()) {
    d.destroy();
    throw Error("ページがありません。");
  }
  return d;
}
let lastSearch = { query: "", page: -1, match: -1, version: -1 };
function showSearch() {
  modal(
    "文書内検索",
    input("needle", "検索する文字列", "", "search", "required") +
      "<p>現在のページから順に探します。F3で次の一致箇所に移動します。</p>",
    () => findNext(val("needle").trim()),
    "検索",
  );
  $("needle").value = lastSearch.query;
  $("needle").select();
}
function findNext(query) {
  if (!query) return;
  const n = doc.countPages(),
    start = index,
    again =
      lastSearch.query === query &&
      lastSearch.version === version &&
      lastSearch.page === index;
  for (let step = 0; step <= n; step++) {
    const i = (start + step) % n,
      p = current(i);
    let matches, bounds;
    try {
      matches = p.search(query, "");
      bounds = p.getBounds();
    } finally {
      p.destroy();
    }
    const j = step === 0 && again ? lastSearch.match + 1 : 0;
    if (!matches[j]) continue;
    go(i);
    lastSearch = { query, page: i, match: j, version };
    for (const quad of matches[j]) {
      const xs = [quad[0], quad[2], quad[4], quad[6]],
        ys = [quad[1], quad[3], quad[5], quad[7]],
        mark = document.createElement("span");
      mark.className = "searchMark";
      Object.assign(mark.style, {
        left:
          ((Math.min(...xs) - bounds[0]) / (bounds[2] - bounds[0])) * 100 + "%",
        top:
          ((Math.min(...ys) - bounds[1]) / (bounds[3] - bounds[1])) * 100 + "%",
        width:
          ((Math.max(...xs) - Math.min(...xs)) / (bounds[2] - bounds[0])) *
            100 +
          "%",
        height:
          ((Math.max(...ys) - Math.min(...ys)) / (bounds[3] - bounds[1])) *
            100 +
          "%",
      });
      $("targets").append(mark);
      requestAnimationFrame(() => mark.scrollIntoView({ block: "nearest" }));
    }
    say(
      i +
        1 +
        "ページの一致箇所 " +
        (j + 1) +
        " / " +
        matches.length +
        "（このページ）。F3で次へ。",
    );
    return;
  }
  throw Error("一致する文字が見つかりません。");
}
function tool(k) {
  if (!doc) return;
  if (["select", "text", "image", "edit"].includes(k)) {
    setMode(k);
    if (k === "select")
      say("文字・画像をドラッグして移動。選択枠の右下でサイズを変更できます。");
    return;
  }
  setMode("select");
  const n = doc.countPages();
  if (k === "find") {
    showSearch();
    return;
  }
  if (k === "pageops") {
    modal(
      "ページを編集",
      '<label>操作<select id="pageaction"><option value="blank">現在のページの後に白紙を挿入</option><option value="crop">余白をトリミング</option><option value="delete">ページを削除</option></select></label><div id="opscope" hidden>' +
        scope() +
        '</div><div id="margins" hidden><p>各辺から隠す幅をmmで指定します。元のページ内容はPDF内に保持されます。</p><div class="pair">' +
        input("ml", "左（mm）", 0, "number", 'min="0" step="0.1" required') +
        input("mr", "右（mm）", 0, "number", 'min="0" step="0.1" required') +
        '</div><div class="pair">' +
        input("mt", "上（mm）", 0, "number", 'min="0" step="0.1" required') +
        input("mb", "下（mm）", 0, "number", 'min="0" step="0.1" required') +
        "</div></div>",
      () => {
        const a = val("pageaction"),
          ids = selectedPages(n);
        mutate(() => {
          if (a === "blank") {
            const p = current(),
              [l, t, r, b] = p.getBounds();
            p.destroy();
            doc.insertPage(
              index + 1,
              doc.addPage([0, 0, r - l, b - t], 0, {}, ""),
            );
            index++;
            return;
          }
          if (a === "delete") {
            if (ids.length === n)
              throw Error("文書に少なくとも1ページ残してください。");
            const keep = Array.from({ length: n }, (_, i) => i).filter(
              (i) => !ids.includes(i),
            );
            index = Math.max(0, keep.indexOf(index));
            doc.rearrangePages(keep);
            return;
          }
          for (const i of ids) {
            const p = current(i);
            try {
              const [l, t, r, b] = p.getBounds(),
                u = 72 / 25.4,
                box = [
                  l + val("ml") * u,
                  t + val("mt") * u,
                  r - val("mr") * u,
                  b - val("mb") * u,
                ];
              if (box[2] - box[0] < 1 || box[3] - box[1] < 1)
                throw Error("余白がページの大きさを超えています。");
              p.setPageBox("CropBox", box);
            } finally {
              p.destroy();
            }
          }
        }, "ページを更新しました。");
      },
    );
    $("pageaction").onchange = () => {
      $("opscope").hidden = val("pageaction") === "blank";
      $("margins").hidden = val("pageaction") !== "crop";
    };
    return;
  }
  if (k === "merge")
    pick(true, async (fs) => {
      let docs = [];
      try {
        for (const f of fs) docs.push(await loadFile(f));
        mutate(() => {
          index = doc.countPages();
          for (const d of docs) {
            let g = doc.newGraftMap();
            for (let i = 0; i < d.countPages(); i++) g.graftPage(-1, d, i);
            g.destroy();
          }
        }, "選択したPDFを末尾に結合しました。");
      } finally {
        docs.forEach((d) => d.destroy());
      }
    });
  if (k === "rotate")
    modal(
      "ページ回転",
      scope() +
        '<label>回転方向<select id="angle"><option value="90">右に90°</option><option value="-90">左に90°</option><option value="180">180°</option></select></label>',
      () => {
        let ids = selectedPages(n);
        mutate(() => {
          for (const i of ids) {
            let o = doc.findPage(i);
            o.put(
              "Rotate",
              ((o.getInheritable("Rotate").asNumber() || 0) +
                Number(val("angle")) +
                360) %
                360,
            );
          }
        }, "ページを回転しました。");
      },
    );
  if (k === "split")
    modal(
      "分離・抽出",
      scope() + "<p>例：1, 3-5。指定したページを新しいPDFに保存します。</p>",
      () => {
        let ids = selectedPages(n),
          d = new m.PDFDocument(snapshot);
        try {
          d.rearrangePages(ids);
          download(bytes(d), "抽出_" + $("name").textContent);
        } finally {
          d.destroy();
        }
        say("指定ページのPDFを作成しました。");
      },
      "抽出して保存",
    );
  if (k === "sort")
    modal(
      "ページの並べ替え",
      input(
        "order",
        "新しいページ順",
        Array.from({ length: n }, (_, i) => i + 1).join(", "),
      ) + "<p>ページ番号を希望の順に入力してください。</p>",
      () => {
        let ids = parseRange(val("order"), n);
        if (ids.length !== n)
          throw Error("全ページを一度ずつ指定してください。");
        mutate(() => {
          doc.rearrangePages(ids);
          index = ids.indexOf(index);
        }, "ページ順を変更しました。");
      },
    );
  if (k === "num" || k === "head") {
    let num = k === "num";
    modal(
      num ? "ページ番号" : "ヘッダー・フッター",
      scope(true) +
        (num
          ? input("start", "開始番号", 1, "number", 'min="0" required') +
            '<label>上下の位置<select id="vpos"><option value="bottom">下部</option><option value="top">上部</option></select></label><div class="pair">' +
            input("dx", "右へ移動（mm）", 0, "number", 'step="0.1" required') +
            input("dy", "下へ移動（mm）", 0, "number", 'step="0.1" required') +
            "</div><p>左・上へ移動するときは負の値を指定します。</p>"
          : input("toptext", "ヘッダー") + input("bottomtext", "フッター")) +
        '<label>配置<select id="align"><option value="center">中央</option><option value="left">左</option><option value="right">右</option></select></label>',
      () => {
        let ids = selectedPages(n);
        if (!num && !val("toptext") && !val("bottomtext"))
          throw Error("挿入する文字を入力してください。");
        mutate(() => {
          ids.forEach((idx, j) => {
            let p = current(idx),
              [a, b, c, d] = p.getBounds();
            const put = (s, y) => {
              if (!s) return;
              let w = width(s, 10),
                x =
                  val("align") === "left"
                    ? a + 22
                    : val("align") === "right"
                      ? c - 22 - w
                      : (a + c - w) / 2;
              if (num) {
                x += (Number(val("dx")) * 72) / 25.4;
                y += (Number(val("dy")) * 72) / 25.4;
                if (x < a || x + w > c || y - 10 < b || y > d)
                  throw Error(
                    "ページ番号が用紙の外に出ます。移動量を調整してください。",
                  );
              }
              write(doc, p, s, x, y, 10);
            };
            if (num)
              put(
                String(+val("start") + j),
                val("vpos") === "top" ? b + 18 : d - 13,
              );
            else {
              put(val("toptext"), b + 18);
              put(val("bottomtext"), d - 13);
            }
            p.destroy();
          });
        }, "指定ページに挿入しました。");
      },
    );
  }
  if (k === "writer") {
    let article = $("wtext");
    if (article.dataset.version !== String(version)) {
      article.replaceChildren();
      for (let i = 0; i < n; i++) {
        let p = current(i),
          st = p.toStructuredText("");
        for (const block of st
          .asText()
          .trim()
          .split(/\n\s*\n/)) {
          if (!block) continue;
          let par = document.createElement("p");
          par.textContent = block.replaceAll("\n", " ");
          article.append(par);
        }
        st.destroy();
        p.destroy();
      }
      article.dataset.version = version;
    }
    if (!article.textContent.trim()) article.textContent = "";
    $("writer").showModal();
    article.focus();
  }
}
$("form").onsubmit = safe(async (e) => {
  e.preventDefault();
  if (working) return;
  working = true;
  $("apply").disabled = true;
  $("close").disabled = $("cancel").disabled = true;
  try {
    await action();
    $("dialog").close();
  } finally {
    working = false;
    $("apply").disabled = false;
    $("close").disabled = $("cancel").disabled = false;
  }
});
$("close").onclick = $("cancel").onclick = () => $("dialog").close();
$("wend").onclick = () => $("writer").close();
$("format").onmousedown = (e) => {
  if (e.target.closest("[data-c]")) e.preventDefault();
};
$("format").onclick = (e) => {
  let b = e.target.closest("[data-c]");
  if (b) document.execCommand(b.dataset.c, false, b.dataset.v || null);
};
$("wtext").onpaste = (e) => {
  e.preventDefault();
  document.execCommand(
    "insertText",
    false,
    e.clipboardData.getData("text/plain"),
  );
};
$("print").onclick = () => {
  $("printdoc").replaceChildren(
    ...[...$("wtext").childNodes].map((x) => x.cloneNode(true)),
  );
  $("writer").close();
  window.print();
  $("writer").showModal();
};
$("open").onclick = () =>
  pick(false, async ([f]) => {
    let d = await loadFile(f);
    let data = bytes(d);
    d.destroy();
    history = [];
    future = [];
    restore({ data, index: 0 });
    $("name").textContent = f.name;
    say("PDFを開きました。");
  });
$("save").onclick = safe(() => {
  modal(
    "保存・書き出し",
    '<label>形式<select id="outfmt"><option value="pdf">PDF（編集用）</option><option value="flat">Miro用・画像化PDF</option><option value="png">PNG画像</option><option value="jpg">JPEG画像</option><option value="docx">Word（.docx）／Google ドキュメント用</option></select></label>' +
      scope(true) +
      '<label id="reslabel" hidden>画像の長辺<select id="edge"><option value="1200">1200 px（軽量）</option><option value="1800" selected>1800 px（標準）</option><option value="2600">2600 px（細かい文字向け）</option></select></label><p id="outnote"></p><output id="exportprogress"></output>',
    async () => {
      const fmt = val("outfmt"),
        ids = selectedPages(doc.countPages()),
        base = $("name").textContent.replace(/\.pdf$/i, "");
      if (fmt === "pdf") {
        let data = snapshot;
        if (val("scope") !== "all") {
          const d = new m.PDFDocument(snapshot);
          try {
            d.rearrangePages(ids);
            data = bytes(d);
          } finally {
            d.destroy();
          }
        }
        download(data, base + "_編集.pdf");
        say("編集用PDFを保存しました。");
        return;
      }
      const { data, ext } = await convert(
        doc,
        ids,
        fmt,
        +val("edge"),
        (j, n) =>
          ($("exportprogress").textContent =
            j + " / " + n + " ページを処理中…"),
      );
      const types = {
        pdf: "application/pdf",
        png: "image/png",
        jpg: "image/jpeg",
        zip: "application/zip",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
      download(
        data,
        base + (fmt === "flat" ? "_Miro" : "_書き出し") + "." + ext,
        types[ext],
      );
      say("書き出しました（" + (data.length / 1048576).toFixed(2) + " MB）。");
    },
    "保存",
  );
  const notes = {
    pdf: "文字・図形を保持します。",
    flat: "各ページの表示を1枚の画像にし、新しいPDFを作ります。文字検索・リンク・フォームは使えなくなります。容量は原稿によって増える場合があります。",
    png: "文字や線を明瞭に保存します。複数ページはZIPにまとめます。",
    jpg: "写真を圧縮して保存します。複数ページはZIPにまとめます。",
    docx: "抽出した文字を編集可能なWord文書にします。図・段組み・文字装飾は引き継ぎません。Google ドライブにアップロードしてGoogle ドキュメントで開けます。",
  };
  const change = () => {
    $("outnote").textContent = notes[val("outfmt")];
    $("reslabel").hidden = !["png", "jpg", "flat"].includes(val("outfmt"));
  };
  $("outfmt").onchange = change;
  change();
});
$("undo").onclick = () => {
  future.push(state());
  restore(history.pop());
  say("元に戻しました。");
};
$("redo").onclick = () => {
  history.push(state());
  restore(future.pop());
  say("やり直しました。");
};
$("prev").onclick = () => go(index - 1);
$("next").onclick = () => go(index + 1);
$("minus").onclick = () => {
  zoom = Math.max(0.5, zoom - 0.25);
  draw();
};
$("plus").onclick = () => {
  zoom = Math.min(3, zoom + 0.25);
  draw();
};
$("fit").onclick = () => {
  zoom = Math.max(
    0.5,
    ($("desk").clientWidth - (innerWidth <= 690 ? 20 : 40)) / 510,
  );
  draw();
};
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => doc && draw(), 180);
});
try {
  const [f, s] = await Promise.all(
    ["vendor/japanese.ttf", "guide.pdf"].map(async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw Error(url);
      return new Uint8Array(await r.arrayBuffer());
    }),
  );
  initFont(f);
  snapshot = s;
  doc = new m.PDFDocument(s);
  thumbs();
  draw();
  say("サンプル文書を表示中。「開く」からご自身のPDFを選べます。");
} catch (e) {
  say("読み込みに失敗しました：" + e.message);
}

$("dialog").addEventListener("cancel", (e) => {
  if (working) e.preventDefault();
});

document.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.target.closest("input,textarea,select,[contenteditable=true]") ||
    !(e.ctrlKey || e.metaKey)
  )
    return;
  const key = e.key.toLowerCase();
  if (key === "z" || key === "y") {
    e.preventDefault();
    $(key === "y" || e.shiftKey ? "redo" : "undo").click();
  } else if (key === "s") {
    e.preventDefault();
    $("save").click();
  }
});

document.addEventListener(
  "keydown",
  safe((e) => {
    if (
      !doc ||
      document.querySelector("dialog[open]") ||
      e.target.closest("input,textarea,select,[contenteditable=true]")
    )
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      showSearch();
    } else if (e.key === "F3" && lastSearch.query) {
      e.preventDefault();
      findNext(lastSearch.query);
    }
  }),
);
