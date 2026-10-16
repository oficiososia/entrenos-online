// Comprueba que las tablas cva transcritas en build.mjs son LITERALMENTE las
// del código. Si alguien toca una variante en components/ui/, esto falla.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

// La raíz del repo se deduce de dónde vive este script: .design-system/_build/ → ../..
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const UI = path.join(REPO, "components", "ui");

const src = await readFile(
  path.join(HERE, "build.mjs"),
  "utf8"
);

// Recupera los objetos BUTTON y BADGE del propio build.mjs evaluándolos.
const grab = (name) => {
  const m = src.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\n\\});`));
  if (!m) throw new Error(`no encuentro ${name} en build.mjs`);
  return eval(`(${m[1]})`);
};

const BUTTON = grab("BUTTON");
const BADGE = grab("BADGE");

const checks = [];
const add = (file, label, str) => checks.push({ file, label, str });

add("button.tsx", "base", BUTTON.base);
for (const [k, v] of Object.entries(BUTTON.variant)) add("button.tsx", `variant.${k}`, v);
for (const [k, v] of Object.entries(BUTTON.size)) add("button.tsx", `size.${k}`, v);
add("badge.tsx", "base", BADGE.base);
for (const [k, v] of Object.entries(BADGE.variant)) add("badge.tsx", `variant.${k}`, v);

const cache = new Map();
async function source(file) {
  if (!cache.has(file)) cache.set(file, await readFile(path.join(UI, file), "utf8"));
  return cache.get(file);
}

let bad = 0;
for (const c of checks) {
  const s = await source(c.file);
  // Prettier puede partir un literal largo en varias líneas concatenadas; se
  // normaliza el fichero colapsando saltos de línea dentro de las comillas.
  const flat = s.replace(/"\s*\n\s*\+?\s*"/g, "").replace(/\r/g, "");
  const ok = flat.includes(`"${c.str}"`);
  if (!ok) {
    bad++;
    console.log(`✗ ${c.file} · ${c.label}`);
    console.log(`   transcrito: ${c.str.slice(0, 120)}…`);
  }
}

console.log(
  bad === 0
    ? `✓ ${checks.length}/${checks.length} cadenas cva coinciden literalmente con components/ui/`
    : `✗ ${bad} de ${checks.length} NO coinciden`
);
process.exit(bad === 0 ? 0 : 1);
