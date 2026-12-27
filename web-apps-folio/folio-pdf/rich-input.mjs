export const richFields =
  '<div class="formatrow" id="richbar"><button type="button" data-f="bold" title="太字" aria-label="太字"><b>B</b></button><button type="button" data-f="italic" title="イタリック" aria-label="イタリック"><i>I</i></button><button type="button" data-f="superscript" title="上付き" aria-label="上付き">x²</button><button type="button" data-f="subscript" title="下付き" aria-label="下付き">x₂</button></div><div id="rich" role="textbox" aria-label="挿入するテキスト" aria-multiline="true" contenteditable="true"></div><p>装飾したい文字を選び、上のボタンを押します。</p><label>フォント<select id="family"><option value="sans">ゴシック体</option><option value="mincho">明朝体</option></select></label>';
export function setupRich() {
  const ed = document.getElementById("rich"),
    bar = document.getElementById("richbar");
  bar.onmousedown = (e) => e.preventDefault();
  const sync = () =>
    bar
      .querySelectorAll("button")
      .forEach((b) =>
        b.setAttribute(
          "aria-pressed",
          String(document.queryCommandState(b.dataset.f)),
        ),
      );
  bar.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    ed.focus();
    document.execCommand("styleWithCSS", false, false);
    document.execCommand(b.dataset.f);
    sync();
  };
  ed.onkeyup = ed.onmouseup = sync;
  ed.onpaste = (e) => {
    e.preventDefault();
    document.execCommand(
      "insertText",
      false,
      e.clipboardData.getData("text/plain"),
    );
  };
  document.getElementById("family").onchange = (e) =>
    (ed.style.fontFamily =
      e.target.value === "mincho"
        ? "FolioMincho,serif"
        : "FolioSans,sans-serif");
  ed.focus();
}
export function readRuns(root) {
  const result = [];
  const add = (text, style) => {
    if (text) result.push({ text, ...style });
  };
  const walk = (node, state) => {
    if (node.nodeType === 3) {
      add(node.textContent, state);
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    if (tag === "BR") {
      add("\n", state);
      return;
    }
    const s = { ...state };
    if (tag === "B" || tag === "STRONG" || node.style.fontWeight === "bold")
      s.bold = true;
    if (tag === "I" || tag === "EM" || node.style.fontStyle === "italic")
      s.italic = true;
    if (tag === "SUP" || tag === "SUB") s.script = tag.toLowerCase();
    if (["P", "DIV"].includes(tag) && node !== root && node.previousSibling)
      add("\n", s);
    node.childNodes.forEach((n) => walk(n, s));
  };
  walk(root, {});
  return result;
}
