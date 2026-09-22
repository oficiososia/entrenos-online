// ¿Algún fichero COMMITEADO importa algo que NO está commiteado?
//
// ── Por qué existe ──────────────────────────────────────────────────────────
// El 22-sep producción estuvo CINCO HORAS caída con cuatro despliegues en
// ERROR por esto:
//
//     Module not found: Can't resolve '@/components/library/quick-prompts'
//
// Dos ficheros existían sólo en el disco, sin trackear, y sus consumidores sí
// estaban commiteados. Ninguna comprobación lo vio, y no por descuido: todas
// miran EL DISCO, y en el disco los ficheros estaban.
//
//     tsc --noEmit      limpio     ← lee el disco
//     vitest run        8.902 ✓    ← lee el disco
//     next build local  exit 0     ← lee el disco
//     CI (salud.yml)    verde      ← mide otra cosa
//     crawl del arnés   0 hallazgos
//
// Vercel NO ve el disco: clona el árbol commiteado. Este barrido es la única
// comprobación del repo que mira lo mismo que Vercel.
//
// ── La trampa que casi se cuela ─────────────────────────────────────────────
// `git ls-files` lee el ÍNDICE, no el árbol. Con un commit construido en
// índice aislado (GIT_INDEX_FILE) el índice y el commit no coinciden, y salen
// falsos positivos. Aquí se usa SIEMPRE `git ls-tree -r <ref>`, que lee el
// COMMIT.
//
// ── Qué caza, por clases ────────────────────────────────────────────────────
//   1. SIN COMMITEAR  — el fichero está en tu disco pero no en el commit.
//      Es la clase que tumbó producción.
//   2. IGNORADO       — está en el disco y además lo tapa `.gitignore`, así
//      que `git add` a secas ni siquiera lo sube. Remedio distinto.
//   3. CAPITALIZACIÓN — está commiteado con OTRAS mayúsculas. Windows y macOS
//      no distinguen; Linux —o sea Vercel— sí. Rompe sólo allí.
//   4. NO EXISTE      — no está en ningún sitio. Import muerto.
//
// Uso:
//   node scripts/ci/imports-huerfanos.mjs              (HEAD)
//   node scripts/ci/imports-huerfanos.mjs --ref bb801df
//   npm run imports:check

import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const ref = (() => {
  const i = args.indexOf("--ref");
  return i !== -1 && args[i + 1] ? args[i + 1] : "HEAD";
})();

const git = (...a) =>
  execFileSync("git", a, { encoding: "utf8", maxBuffer: 1024 * 1024 * 64 });

const raiz = git("rev-parse", "--show-toplevel").trim();
const sha = git("rev-parse", "--short", ref).trim();

// ── El árbol COMMITEADO. Esto es lo que Vercel clona, y nada más. ───────────
const arbol = new Set(
  git("ls-tree", "-r", "--name-only", "-z", ref).split("\0").filter(Boolean),
);
// Para la clase CAPITALIZACIÓN: qué hay en el árbol ignorando mayúsculas.
const arbolPorMinusculas = new Map();
for (const f of arbol) arbolPorMinusculas.set(f.toLowerCase(), f);

const CODIGO = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
// Los `.d.ts` quedan FUERA a propósito: no entran en el grafo del empaquetador
// —son declaraciones, no módulos— y si alguno estuviera roto lo caza `tsc`, que
// ya corre. Además `next-env.d.ts` lo ESCRIBE Next con un
// `import "./.next/dev/types/routes.d.ts"` a un fichero generado e ignorado:
// perfectamente sano, y sin esta línea sería un falso positivo permanente.
const DECLARACION = /\.d\.ts$/;
// Orden de tanteo de extensiones: el mismo que usa el empaquetador.
const EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css"];

// Quita comentarios para no cazar imports comentados, sin mover NI UNA línea
// de sitio.
function sinComentarios(src) {
  return (
    src
      // Los bloques se vacían CONSERVANDO SUS SALTOS DE LÍNEA. Aplastarlos a un
      // espacio parece igual de bueno y no lo es: este repo tiene comentarios
      // de veinte líneas, y cada uno correría el número de línea de todo lo que
      // viene detrás. Un número de línea equivocado convierte el aviso en otra
      // cosa que hay que verificar a mano.
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
      // `//` sólo cuando ABRE línea, para que `https://…` dentro de una cadena
      // sobreviva. No se come el salto, así que tampoco mueve nada.
      .replace(/^[ \t]*\/\/.*$/gm, "")
  );
}

// Los cuatro sitios donde un empaquetador resuelve una ruta.
const PATRONES = [
  // import … from "x"  ·  export … from "x"   (incluye `import type`)
  /(?:^|[\s;{}()])(?:import|export)\s[^;'"]{0,400}?\bfrom\s*["']([^"']+)["']/g,
  // import "x"   (efecto lateral: CSS, polyfills)
  /(?:^|[\s;{}()])import\s*["']([^"']+)["']/g,
  // import("x")  (dinámico, lazy, next/dynamic)
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  // require("x")
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];

// Número de línea de un offset, para que el fallo señale el sitio exacto.
const linea = (src, i) => src.slice(0, i).split("\n").length;

// ── Leer el contenido DEL COMMIT, no del disco ──────────────────────────────
// Un fichero ya commiteado puede tener en el disco imports que todavía no ha
// subido; si leyéramos el disco, el barrido volvería a mentir igual que todo
// lo demás. `git cat-file --batch` hace las ~1.600 lecturas en UN proceso: con
// un `git show` por fichero esto tardaba 60 s en Windows, y ahora <2 s.
function contenidosDelCommit(ficheros) {
  if (ficheros.length === 0) return new Map();
  const bruto = execFileSync("git", ["cat-file", "--batch"], {
    input: ficheros.map((f) => `${ref}:${f}`).join("\n") + "\n",
    maxBuffer: 1024 * 1024 * 512,
  });
  const out = new Map();
  let pos = 0;
  for (const f of ficheros) {
    const fin = bruto.indexOf(0x0a, pos); // fin de la cabecera
    if (fin === -1) break;
    const cabecera = bruto.toString("utf8", pos, fin);
    const partes = cabecera.split(" ");
    if (partes[1] !== "blob") {
      // "missing" / "ambiguous": una línea y a por el siguiente.
      pos = fin + 1;
      continue;
    }
    const tam = Number(partes[2]);
    out.set(f, bruto.toString("utf8", fin + 1, fin + 1 + tam));
    pos = fin + 1 + tam + 1; // + el \n que cierra el blob
  }
  return out;
}

const hallazgos = [];
let importsRevisados = 0;
let fueraDelRepo = 0;

const aRevisar = [...arbol].filter(
  (f) => CODIGO.test(f) && !DECLARACION.test(f),
);
const contenidos = contenidosDelCommit(aRevisar);

// Si algún blob no se ha podido leer, se dice y se para. Saltárselo en
// silencio sería justo el pecado que esta comprobación existe para corregir:
// un verde que en realidad no ha mirado.
const ilegibles = aRevisar.filter((f) => !contenidos.has(f));
if (ilegibles.length > 0) {
  console.error(
    `no se han podido leer ${ilegibles.length} fichero(s) del commit ${sha}; ` +
      `el barrido NO ha mirado el árbol entero y por eso no da un veredicto:`,
  );
  for (const f of ilegibles.slice(0, 10)) console.error(`  ${f}`);
  process.exit(2);
}
const ficherosRevisados = aRevisar.length;

for (const fichero of aRevisar) {
  const src = sinComentarios(contenidos.get(fichero));

  const vistos = new Set();
  for (const patron of PATRONES) {
    patron.lastIndex = 0;
    let m;
    while ((m = patron.exec(src)) !== null) {
      const spec = m[1];
      // Sólo lo interno. `@/x` es el alias del repo (tsconfig paths);
      // `@scope/pkg` es npm y lo resuelve node_modules, no nosotros.
      const esAlias = spec.startsWith("@/");
      const esRelativo = spec.startsWith("./") || spec.startsWith("../");
      if (!esAlias && !esRelativo) continue;

      // La línea se cuenta desde LA RUTA, no desde el principio del match: los
      // patrones abren con `(?:^|[\s;{}()])` y ese `\s` puede ser el salto de
      // línea anterior, así que `m.index` señalaba una línea de menos.
      //
      // Apunta a la línea de la RUTA, que es lo que hay que arreglar y lo que
      // subraya la anotación de GitHub. Ojo: puede NO coincidir con lo que
      // dice Vercel, que señala donde EMPIEZA el `import`. En el fallo de
      // septiembre Turbopack decía 20 y aquí sale 24 — las dos son ciertas, y
      // 24 es la que también da `git grep -n`.
      const enLinea = linea(src, m.index + m[0].lastIndexOf(spec));
      const clave = `${spec}@@${enLinea}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      importsRevisados++;

      const destino = esAlias
        ? spec.slice(2)
        : path.posix.normalize(
            path.posix.join(path.posix.dirname(fichero), spec),
          );

      // Rutas que SALEN del repo (`../../../historico-tp/…`, sondas del
      // entrenador que leen una carpeta hermana). Git no puede commitearlas
      // por definición, así que acusarlas sería ruido permanente. Se cuentan
      // y se dicen al final: calladas no, pero rojas tampoco.
      if (destino.startsWith("../")) {
        fueraDelRepo++;
        continue;
      }

      const candidatos = [
        destino,
        ...EXTS.map((e) => destino + e),
        ...EXTS.filter((e) => e !== ".json" && e !== ".css").map(
          (e) => `${destino}/index${e}`,
        ),
      ];

      if (candidatos.some((c) => arbol.has(c))) continue; // resuelve en el commit

      // No resuelve en el árbol. ¿Por qué no?
      const enDisco = candidatos.find((c) => {
        const abs = path.join(raiz, c);
        try {
          return existsSync(abs) && statSync(abs).isFile();
        } catch {
          return false;
        }
      });
      const otraCaja = candidatos
        .map((c) => arbolPorMinusculas.get(c.toLowerCase()))
        .find(Boolean);

      let clase, remedio;
      if (otraCaja) {
        clase = "CAPITALIZACIÓN";
        remedio =
          `en el commit está como \`${otraCaja}\`. Tu disco no distingue mayúsculas; Vercel (Linux) sí.\n` +
          `        Arréglalo: renombra con \`git mv\` o corrige el import.`;
      } else if (enDisco) {
        const ignorado = (() => {
          try {
            git("check-ignore", "-q", "--", enDisco);
            return true;
          } catch {
            return false;
          }
        })();
        if (ignorado) {
          clase = "IGNORADO";
          remedio =
            `\`${enDisco}\` existe en tu disco pero \`.gitignore\` lo tapa, así que \`git add\` a secas NO lo sube.\n` +
            `        Arréglalo: \`git add -f ${enDisco}\` o corrige la regla de \`.gitignore\`.`;
        } else {
          clase = "SIN COMMITEAR";
          remedio =
            `\`${enDisco}\` existe en tu disco pero NO está en git. Por eso compila aquí y NO en Vercel.\n` +
            `        Arréglalo: \`git add ${enDisco}\` y vuelve a commitear.`;
        }
      } else {
        clase = "NO EXISTE";
        remedio =
          `no hay ningún fichero que case, ni en git ni en tu disco. El import está muerto.\n` +
          `        Arréglalo: corrige la ruta o borra el import.`;
      }

      hallazgos.push({ fichero, linea: enLinea, spec, clase, remedio });
    }
  }
}

const n = (x) => x.toLocaleString("es-ES");

console.log(
  `árbol commiteado ${sha}: ${n(arbol.size)} ficheros · revisados ${n(ficherosRevisados)} de código y ${n(importsRevisados)} imports internos`,
);
if (fueraDelRepo > 0) {
  console.log(
    `(${n(fueraDelRepo)} import(s) apuntan FUERA del repo y no se juzgan: git no puede commitear lo que no es suyo)`,
  );
}

if (hallazgos.length === 0) {
  console.log(
    "OK — todo lo que importa el árbol commiteado está también commiteado.",
  );
  process.exit(0);
}

hallazgos.sort(
  (a, b) => a.fichero.localeCompare(b.fichero) || a.linea - b.linea,
);

console.log("");
console.log(
  `✗ ${n(hallazgos.length)} import(s) que el árbol commiteado NO puede resolver.`,
);
console.log(
  "  Esto es EXACTAMENTE lo que ve Vercel. En tu disco compila; en producción NO.",
);
console.log("");
for (const h of hallazgos) {
  console.log(`  ${h.fichero}:${h.linea}   [${h.clase}]`);
  console.log(`      importa "${h.spec}"`);
  console.log(`      → ${h.remedio}`);
  console.log("");
}
const porClase = new Map();
for (const h of hallazgos)
  porClase.set(h.clase, (porClase.get(h.clase) ?? 0) + 1);
console.log(
  "  por clase: " + [...porClase].map(([c, k]) => `${c} ${n(k)}`).join(" · "),
);

// En GitHub, además del texto, una anotación POR IMPORT: sale subrayada en la
// línea exacta del diff, no enterrada en un log que nadie abre. El fallo de
// septiembre sólo se vio por un correo de Vercel; esto es lo contrario.
if (process.env.GITHUB_ACTIONS) {
  for (const h of hallazgos) {
    const unaLinea = h.remedio.replace(/\s*\n\s*/g, " ");
    console.log(
      `::error file=${h.fichero},line=${h.linea},title=import sin commitear (${h.clase})::"${h.spec}" ${unaLinea}`,
    );
  }
}
process.exit(1);
