"use strict";
/* The files that the atlas opens: a letter, a picture, a paper of three pages, two folders and thirty small notes. All made on the spot. */
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const sum = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** A picture with a red and a blue half and a white bar. */
function png(w = 480, h = 320) {
  const part = (name, data) => { const body = Buffer.concat([Buffer.from(name, "latin1"), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(sum(body), body.length + 4); return out; };
  const size = Buffer.alloc(13); size.writeUInt32BE(w, 0); size.writeUInt32BE(h, 4); size.set([8, 2, 0, 0, 0], 8);
  const dots = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dots.set(y > h * 0.45 && y < h * 0.55 ? [255, 255, 255] : x < w / 2 ? [210, 60, 50] : [50, 90, 200], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", size), part("IDAT", zlib.deflateSync(dots)), part("IEND", Buffer.alloc(0))]);
}
/** A paper with one page for each text. */
function pdf(pages = ["Apples and pears", "More apples", "The last page"]) {
  const things = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (const [i, text] of pages.entries()) { const words = `BT /F1 24 Tf 72 720 Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`; things.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${words.length} >>\nstream\n${words}\nendstream`); }
  let out = "%PDF-1.4\n"; const at = things.map((thing, i) => { const from = out.length; out += `${i + 1} 0 obj\n${thing}\nendobj\n`; return from; }), table = out.length;
  return Buffer.from(`${out}xref\n0 ${things.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${things.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`, "latin1");
}
function make(folder) {
  for (const name of ["Fruit", "Trips"]) fs.mkdirSync(path.join(folder, name), { recursive: true });
  const put = (name, what) => fs.writeFileSync(path.join(folder, name), what);
  put("letter.txt", "Dear reader,\nthis letter is about apples and pears.\nNothing in it is about anybody.\n"); put("picture.png", png()); put("paper.pdf", pdf()); put("Fruit/apples.txt", "Apples\n");
  for (let i = 1; i <= 30; i++) put(`note ${String(i).padStart(2, "0")}.txt`, `Note ${i}\n`);
  return folder;
}
module.exports = { png, pdf, make };
