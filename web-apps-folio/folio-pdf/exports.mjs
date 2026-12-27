import { m, bytes } from "./engine.mjs";
export function raster(p, longEdge, format) {
  const [a, b, c, d] = p.getBounds(),
    scale = longEdge / Math.max(c - a, d - b);
  const pix = p.toPixmap(
    m.Matrix.scale(scale, scale),
    m.ColorSpace.DeviceRGB,
    false,
    true,
  );
  try {
    return (format === "png" ? pix.asPNG() : pix.asJPEG(82)).slice();
  } finally {
    pix.destroy();
  }
}
export function flatPage(out, page, data) {
  const [x, y, r, b] = page.getBounds(),
    w = r - x,
    h = b - y,
    im = new m.Image(data);
  try {
    out.insertPage(
      -1,
      out.addPage(
        [0, 0, w, h],
        0,
        { XObject: { Im: out.addImage(im) } },
        "q " + w + " 0 0 " + h + " 0 0 cm /Im Do Q",
      ),
    );
  } finally {
    im.destroy();
  }
}
const xml = (s) =>
  s
    .replace(
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function docxZip(Zip, sections) {
  let zip = new Zip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const content = sections
    .map((section) =>
      section
        .map(
          (line) =>
            '<w:p><w:r><w:t xml:space="preserve">' +
            xml(line) +
            "</w:t></w:r></w:p>",
        )
        .join(""),
    )
    .join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  zip.file(
    "word/document.xml",
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      content +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:left="1134" w:right="1134" w:bottom="1134"/></w:sectPr></w:body></w:document>',
  );
  return zip;
}
export async function convert(d, ids, format, edge, progress) {
  const out = format === "flat" ? new m.PDFDocument() : null,
    zip = new JSZip(),
    sections = [];
  try {
    for (const [j, i] of ids.entries()) {
      progress(j + 1, ids.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const p = d.loadPage(i);
      try {
        if (format === "docx") {
          const st = p.toStructuredText("");
          try {
            sections.push(st.asText().trim().split(/\r?\n/));
          } finally {
            st.destroy();
          }
        } else {
          const img = raster(p, edge, format);
          if (out) flatPage(out, p, img);
          else if (ids.length === 1) return { data: img, ext: format };
          else
            zip.file(
              "page-" + String(i + 1).padStart(3, "0") + "." + format,
              img,
            );
        }
      } finally {
        p.destroy();
      }
    }
    if (out) return { data: bytes(out), ext: "pdf" };
    if (format === "docx" && !sections.some((s) => s.some((t) => t.trim())))
      throw Error(
        "本文の文字情報がありません。画像またはPDFを選んでください。",
      );
    return {
      data: await (
        format === "docx" ? docxZip(JSZip, sections) : zip
      ).generateAsync({ type: "uint8array", compression: "DEFLATE" }),
      ext: format === "docx" ? "docx" : "zip",
    };
  } finally {
    out?.destroy();
  }
}
