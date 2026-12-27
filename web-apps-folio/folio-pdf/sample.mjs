import { m, write, append, initFont, bytes } from "./engine.mjs";
import fs from "node:fs";
initFont(fs.readFileSync(new URL("./vendor/sample.ttf", import.meta.url)));
let d = new m.PDFDocument();
for (let i = 0; i < 3; i++) {
  d.insertPage(-1, d.addPage([0, 0, 510, 660], 0, {}, ""));
  let p = d.loadPage(i);
  const dark = ".12 .23 .19",
    green = ".02 .47 .29";
  append(d, p, "0.987 0.986 0.96 rg 0 0 510 660 re f");
  write(d, p, "FOLIO   /   WORKING PAPERS", 36, 43, 10, green);
  append(d, p, green + " RG .65 w 36 57 m 474 57 l S");
  write(
    d,
    p,
    ["文書編集ガイド", "ページの整理", "文字・図の編集"][i],
    36,
    130,
    43,
    dark,
  );
  write(
    d,
    p,
    ["Document Editing Guide", "Organizing Pages", "Editing Text & Graphics"][
      i
    ],
    38,
    158,
    16,
    green,
  );
  if (!i) {
    append(d, p, ".84 .94 .78 rg 36 202 438 316 re f");
    let art = "";
    for (let j = 0; j < 5; j++) {
      let y = 382 - j * 17,
        x = 133 + j * 3;
      let pts = [
        [x, y],
        [x + 131, y - 62],
        [x + 245, y - 7],
        [x + 114, y + 56],
      ];
      art +=
        (j === 4 ? ".97 .99 .9" : j % 2 ? ".30 .68 .42" : ".54 .79 .52") +
        " rg .08 .35 .20 RG 1.3 w " +
        pts.map(([a, b], n) => a + " " + b + (n ? " l " : " m ")).join("") +
        " h B ";
      if (j === 4)
        for (let t = 0; t < 4; t++)
          art +=
            ".15 .47 .28 RG 1.8 w " +
            (x + 45 + t * 10) +
            " " +
            (y - 5 + t * 5) +
            " m " +
            (x + 131 + t * 10) +
            " " +
            (y - 46 + t * 5) +
            " l S ";
    }
    append(d, p, art);
    write(d, p, "ページ操作から本文の修正まで", 36, 556, 19, dark);
    write(
      d,
      p,
      "このサンプル文書で編集をお試しいただけます。",
      36,
      583,
      12,
      dark,
    );
  } else {
    let rows =
      i === 1
        ? [
            "複数のPDFを一つにまとめる",
            "「PDFを結合」で追加するファイルを選びます。",
            "必要なページを取り出す",
            "「分離・抽出」でページ番号や範囲を指定します。",
          ]
        : [
            "本文を修正する",
            "「本文を編集」で、ページ上の文字を選択します。",
            "図を挿入する",
            "画像を選び、ページ上で配置する位置を指定します。",
          ];
    rows.forEach((s, n) =>
      write(d, p, s, 36, 235 + n * 56, n % 2 ? 13 : 21, n % 2 ? dark : green),
    );
  }
  append(d, p, green + " RG .6 w 36 609 m 474 609 l S");
  write(d, p, "Folio   /   PDF Studio", 36, 636, 10, dark);
  write(d, p, "0" + (i + 1), 450, 636, 10, green);
}
fs.writeFileSync(new URL("./guide.pdf", import.meta.url), bytes(d));
