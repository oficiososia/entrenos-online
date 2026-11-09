import fs from "node:fs";
const f = process.argv[2];
const j = JSON.parse(fs.readFileSync(new URL("./out/" + f, import.meta.url))).res;
for (const [r, v] of Object.entries(j)) {
  const m = v.m;
  console.log(`\n## ${r} | ${m.title} | h1:${m.h1} lang:${m.lang} chars:${m.chars} scrollH:${m.scrollH} scrollW:${m.scrollW}/${m.innerW}`);
  console.log(" peq:", m.nPeq, m.peq.slice(0, 6).join(" ; "));
  console.log(" mini:", m.nMini, m.minis.slice(0, 6).join(" ; "));
  console.log(" cort:", m.cortados.slice(0, 5).join(" ; "));
  console.log(" sinNombre", m.sinNombre.length, m.sinNombre.slice(0, 2).join("|"), " img", m.imgSinAlt.length, " jerga", m.jerga.join(","));
  if (v.ax.length) console.log(" axe", JSON.stringify(v.ax));
}
