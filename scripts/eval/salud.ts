/**
 * `npm run salud` — que las comprobaciones corran solas.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * *«La app no sabe decirte cuándo se equivoca.»* Todos los fallos de esta
 * semana los encontró alguien mirando. Las medidas ya estaban escritas en
 * `scripts/eval/_calidad-*.ts`; lo único que les faltaba era correr solas,
 * guardarse y poder compararse. Eso es este guion.
 *
 * ── El precedente que extiende ──────────────────────────────────────────────
 * `npm run inventario:biblioteca:check` sale con código 1 si el censo está
 * desfasado, y ya cazó un commit que lo dejó viejo. Ese es el patrón: aquí
 * `--check` sale con 1 si algo **ha empeorado** o si algo **no se pudo medir**.
 * No si un número es alto — si ha subido.
 *
 * ── Las tres clases, y por qué nunca van en el mismo botón ─────────────────
 *   codigo  · gratis, segundos. Corre en cada pasada y también al empujar.
 *   lectura · cuesta TIEMPO (minutos), no dinero. Corre en la pasada diaria.
 *   modelo  · cuesta DINERO. NO corre sola: hay que pedirla por su nombre y
 *             con `--gastar`, y el precio se dice antes.
 *
 * ── Uso ─────────────────────────────────────────────────────────────────────
 *   npm run salud                      → corre código + lectura, guarda la pasada (~4 min)
 *   npm run salud:codigo               → solo las gratis (las de código)
 *   npm run salud:check                → corre y SALE CON 1 si algo empeora o se rompe
 *   npm run salud -- --solo dureza-del-catalogo
 *   npm run salud -- --precio          → dice qué cuesta cada cosa y no corre nada
 *   npm run salud -- --solo liston-generador --gastar   → la que cuesta dinero
 *   npm run salud -- --sin-guardar     → mide y pinta, no toca el histórico
 *
 * Sin `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` las de clase
 * `lectura` salen ROTAS y se ven rotas. No se saltan, no salen a cero.
 *
 * SOLO LECTURA sobre la base. Lo único que escribe es su propio histórico en
 * `docs/salud/`.
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import * as path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import type { ProponerRejilla } from "@/lib/salud/comprobaciones/rejilla";

import { baseParaComparar, guardarMd, guardarPasada, leerHistorial, FICHERO_MD, FICHERO_PASADAS } from "@/lib/salud/almacen";
import { compararPasadas, hayQueAvisar } from "@/lib/salud/comparar";
import { correrPasada } from "@/lib/salud/ejecutar";
import { informeDeConsola, informeMd } from "@/lib/salud/informe";
import { lasQueCorrenSolas, porClave, REGISTRO, type Contexto } from "@/lib/salud/registro";

const RAIZ = path.resolve(__dirname, "..", "..");

const args = process.argv.slice(2);
const tiene = (f: string) => args.includes(f);
function valores(flag: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) if (args[i] === flag && args[i + 1]) out.push(args[i + 1]!);
  return out;
}

const SOLO = valores("--solo");
const CHECK = tiene("--check");
const GASTAR = tiene("--gastar");
const SIN_GUARDAR = tiene("--sin-guardar");
const SOLO_CODIGO = tiene("--solo-codigo");
const PRECIO = tiene("--precio");
const DONDE = valores("--donde")[0] ?? "local";

function commitCorto(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: RAIZ,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * La puerta de la PANTALLA para reconstruir una rejilla.
 *
 * Se monta aquí y no dentro de `lib/salud/` porque `proponerMatrizCelda` vive
 * en `app/`, y `lib/` no puede depender de `app/` (`docs/ESTRUCTURA.md`). El
 * guion sí puede mirar a los dos lados, así que la dependencia se monta en el
 * único sitio donde no rompe la regla.
 *
 * Es una SERVER ACTION: fuera de un request necesita los shims de
 * `scripts/eval/shims/` (auth, supabase/server, next/navigation), que es por
 * lo que este guion corre con `tsconfig.v2.json` y no con `tsconfig.json`.
 */
const proponerRejilla: ProponerRejilla = async (workoutId) => {
  const vista = await proponerMatrizCelda({ workout_id: workoutId });
  if (!vista.ok) return { ok: false, error: vista.error };
  return { ok: true, matriz: vista.data.matriz };
};

function base(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Dice qué hay y qué cuesta ANTES de gastar nada. */
function pintarPrecio(): void {
  console.log("");
  console.log("QUÉ COMPRUEBA LA APP SOBRE SÍ MISMA, Y QUÉ CUESTA CADA COSA");
  console.log("=".repeat(96));
  for (const c of REGISTRO) {
    const coste =
      c.clase === "modelo"
        ? `CUESTA DINERO: ~$${(c.costeEstimadoUsd ?? 0).toFixed(3)} por columna`
        : c.clase === "lectura"
          ? "cuesta tiempo, no dinero"
          : "gratis";
    console.log(`\n· ${c.titulo}   [${c.clase}]`);
    console.log(`  ${c.caza}`);
    console.log(`  ${coste} · tarda ${c.tardaAprox} · clave: ${c.clave}`);
  }
  console.log("");
  console.log(
    "Las de clase `modelo` NO corren con las demás. Para lanzar una:\n" +
      "  npm run salud -- --solo <clave> --gastar",
  );
  console.log("");
}

async function main(): Promise<void> {
  if (PRECIO) {
    pintarPrecio();
    return;
  }

  const elegidas =
    SOLO.length > 0
      ? SOLO.map((k) => {
          const c = porClave(k);
          if (!c) throw new Error(`no existe la comprobación «${k}». Corre \`npm run salud -- --precio\` para verlas.`);
          return c;
        })
      : SOLO_CODIGO
        ? lasQueCorrenSolas().filter((c) => c.clase === "codigo")
        : lasQueCorrenSolas();

  // El aviso de dinero, ANTES de gastarlo. Nunca después.
  const dePago = elegidas.filter((c) => c.clase === "modelo");
  if (dePago.length > 0) {
    const total = dePago.reduce((a, c) => a + (c.costeEstimadoUsd ?? 0), 0);
    console.log("");
    console.log(`⚠ ESTO VA A GASTAR DINERO: ~$${total.toFixed(3)} en total`);
    for (const c of dePago) console.log(`    · ${c.titulo}: ~$${(c.costeEstimadoUsd ?? 0).toFixed(3)}`);
    if (!GASTAR) {
      console.log("\nNo se ha gastado nada. Añade `--gastar` si quieres lanzarlo.\n");
      process.exit(0);
    }
    console.log("");
  }

  const ctx: Contexto = { raiz: RAIZ, db: base(), gastar: GASTAR, proponerRejilla };
  if (!ctx.db && elegidas.some((c) => c.clase === "lectura")) {
    console.log(
      "\n⚠ Sin credenciales de lectura: las comprobaciones que leen la base saldrán ROTAS.\n" +
        "  No se saltan y no salen a cero — no poder medir NO es estar bien.\n",
    );
  }

  const pasada = await correrPasada(elegidas, ctx, {
    donde: DONDE,
    commit: commitCorto(),
    alEmpezar: (c) => process.stdout.write(`  … ${c.titulo} [${c.clase}, ${c.tardaAprox}]\n`),
    alTerminar: (r) =>
      process.stdout.write(
        r.estado === "rota"
          ? `  ✗ ${r.titulo}: no se pudo medir — ${r.fallo}\n`
          : `  ✓ ${r.titulo}: ${r.medidas.length} medidas en ${(r.duracionMs / 1000).toFixed(1)} s\n`,
      ),
  });

  const historial = leerHistorial(RAIZ);
  const cambios = compararPasadas(pasada, baseParaComparar(historial, pasada));

  console.log(informeDeConsola(pasada, cambios));

  // Lo que existe y NO se ha lanzado tiene que verse: si no, el informe daría
  // a entender que se comprobó todo.
  const corridas = new Set(pasada.resultados.map((r) => r.clave));
  const sinCorrer = REGISTRO.filter((c) => !corridas.has(c.clave)).map((c) => ({
    titulo: c.titulo,
    clase: c.clase,
    porQueNo:
      c.clase === "modelo"
        ? `cuesta dinero (~$${(c.costeEstimadoUsd ?? 0).toFixed(3)}). Se lanza a mano: \`npm run salud -- --solo ${c.clave} --gastar\``
        : "no entraba en esta pasada",
  }));

  if (!SIN_GUARDAR) {
    guardarPasada(RAIZ, pasada);
    guardarMd(RAIZ, informeMd(pasada, cambios, sinCorrer));
    console.log(`guardado en ${FICHERO_PASADAS} y ${FICHERO_MD}`);
  } else {
    console.log("(--sin-guardar: el histórico no se ha tocado)");
  }

  if (CHECK && hayQueAvisar(cambios)) {
    console.error(
      "\n✗ algo ha EMPEORADO o no se ha podido medir. Mira el informe de arriba.",
    );
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
