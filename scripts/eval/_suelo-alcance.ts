/**
 * ¿A QUIÉN LE CAMBIA EL VEREDICTO AL SUBIR EL SUELO DE BICI/CARRERA? — SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_suelo-alcance.ts
 *
 * CERO escrituras: solo `select`. Y PAGINA con `.range()`, porque PostgREST corta
 * en `db_max_rows` = 1.000 filas y `.limit()` NO lo levanta: devuelve 1.000 sin
 * decir que faltan, y una pieza medio leída cambia de veredicto sola.
 *
 * ── QUÉ COMPARA ─────────────────────────────────────────────────────────────
 * Sobre las MISMAS filas reales, dos calibraciones:
 *
 *   A) ANTES (2026-08-16): banda Z3+ = [600, 750, 900] s y suelo duro global de
 *      480 s. Se RECONSTRUYE aquí —y solo aquí— para poder medir el delta; en
 *      `lib/` ya no existe.
 *   B) HOY: lo que dice la doctrina viva (`bandaPorZonaBiciCarrera`).
 *
 * ── LA PREGUNTA CARA ────────────────────────────────────────────────────────
 * Subir el suelo cambia qué piezas del catálogo quedan «en banda». Si el
 * catálogo NO tiene piezas de 10-20', subir el suelo deja bloques SIN candidata
 * válida. Eso se mide aquí (`bloques sin ninguna limpia`), no se descubre luego.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { valorarPiezas, type PiezaCandidata } from "@/lib/library/warmup-picker";
import { bandaDelPeldano } from "@/lib/library/warmup-checks";
import {
  bandaPorZonaBiciCarrera,
  numeroDeZona,
  scalingConfigForDiscipline,
  TAMANOS_MEDIDOS_DEL_HISTORICO,
} from "@/lib/library/warmup-doctrine";
import { variantesDeCalentamiento } from "@/lib/library/warmup-variants";
import { mainAmountForScaling } from "@/lib/library/catalog-volume";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const FUERA_DEL_AGUA = ["ciclismo", "carrera"] as const;
type Disc = "natacion" | "ciclismo" | "carrera";

const min = (s: number) => `${(s / 60).toFixed(1)}'`;

/* ── LA CALIBRACIÓN ANTERIOR, reconstruida SOLO para medir el delta ────────── */

/** Banda de bici/carrera ANTES del 2026-08-20. Z1-Z2 igual; Z3+ = [600,750,900]. */
function bandaAntes(mainZone: string | null): { min: number; objetivo: number; max: number } | null {
  const n = numeroDeZona(mainZone);
  if (n === null) return null;
  if (n <= 2) return { min: 0, objetivo: 450, max: 600 };
  return { min: 600, objetivo: 750, max: 900 };
}

/** Suelo duro ANTES: uno solo para las tres zonas, 480 s. */
const SUELO_DURO_ANTES = 480;

/* ── Paginación ───────────────────────────────────────────────────────────── */

type ConsultaPaginable = {
  range: (
    desde: number,
    hasta: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  in: (columna: string, valores: readonly string[]) => ConsultaPaginable;
};

async function todasLasFilas<T>(
  tabla: string,
  columnas: string,
  afinar?: (q: ConsultaPaginable) => ConsultaPaginable,
): Promise<T[]> {
  const PASO = 1000;
  const out: T[] = [];
  for (let desde = 0; ; desde += PASO) {
    const cruda = db.from(tabla).select(columnas) as unknown as ConsultaPaginable;
    const q = afinar ? afinar(cruda) : cruda;
    const { data, error } = await q.range(desde, desde + PASO - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PASO) return out;
  }
}

interface FilaBloque {
  id: number;
  name: string | null;
  default_warmup_session_id: string | null;
  discipline_id: number | null;
  zone_id: number | null;
  level_id: number | null;
  zone_volume_meters: number | null;
  zone_volume_seconds: number | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}
interface FilaPieza {
  id: string;
  name: string;
  piece_kind: string | null;
  discipline_id: number | null;
}
interface FilaSerie {
  session_id: string;
  volume_meters: number | null;
  duration_seconds: number | null;
  swim_role: string | null;
}

async function main() {
  const discs = await todasLasFilas<{ id: number; code: string }>("disciplines", "id, code");
  const discById = new Map(discs.map((d) => [d.id, d.code]));
  const zones = await todasLasFilas<{ id: number; code: string }>("zones", "id, code");
  const zoneById = new Map(zones.map((z) => [z.id, z.code]));
  const niveles = await todasLasFilas<{ id: number; n: number }>("athlete_levels", "id, n");
  const nById = new Map(niveles.map((l) => [l.id, l.n]));

  const blocks = await todasLasFilas<FilaBloque>(
    "workout_blocks",
    "id, name, default_warmup_session_id, discipline_id, zone_id, level_id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds",
  );
  const pieces = await todasLasFilas<FilaPieza>(
    "workout_sessions",
    "id, name, piece_kind, discipline_id",
    (q) => q.in("piece_kind", ["warmup", "preparation", "activation"]),
  );
  const segs = await todasLasFilas<FilaSerie>(
    "session_segments",
    "session_id, volume_meters, duration_seconds, swim_role",
    (q) => q.in("segment_kind", ["warmup", "cooldown"]),
  );

  console.log(
    `Filas leídas (paginadas): ${blocks.length} bloques · ${pieces.length} piezas de calentamiento · ${segs.length} series\n`,
  );

  const agg = new Map<string, { m: number; s: number; n: number; act: number }>();
  for (const r of segs) {
    const a = agg.get(r.session_id) ?? { m: 0, s: 0, n: 0, act: 0 };
    a.m += r.volume_meters ?? 0;
    a.s += r.duration_seconds ?? 0;
    a.n += 1;
    if (r.swim_role === "preset") a.act += 1;
    agg.set(r.session_id, a);
  }

  /* ══ 1. ¿QUÉ TIENE EL CATÁLOGO FUERA DEL AGUA? ═══════════════════════════ */
  console.log("=== 1. LAS PIEZAS DE CALENTAMIENTO QUE HAY FUERA DEL AGUA ===");
  const fuera = pieces.filter((p) => {
    const d = p.discipline_id == null ? null : discById.get(p.discipline_id);
    return d == null || d === "ciclismo" || d === "carrera";
  });
  const tamanos: { id: string; name: string; disc: string; s: number }[] = [];
  for (const p of fuera) {
    const a = agg.get(p.id);
    const s = a?.s ?? 0;
    if (s > 0) {
      tamanos.push({
        id: p.id,
        name: p.name,
        disc: p.discipline_id == null ? "(compartida)" : (discById.get(p.discipline_id) ?? "?"),
        s,
      });
    }
  }
  tamanos.sort((a, b) => a.s - b.s);
  console.log(
    `  ${fuera.length} piezas de bici/carrera/compartidas · ${tamanos.length} con duración medible`,
  );
  for (const t of tamanos) {
    console.log(`    ${String(t.s).padStart(5)} s (${min(t.s).padStart(6)})  ${t.disc.padEnd(13)} ${t.name}`);
  }
  const enElRango = (lo: number, hi: number) => tamanos.filter((t) => t.s >= lo && t.s <= hi).length;
  console.log(
    `\n  ¿HAY PIEZAS QUE CUMPLAN EL SUELO NUEVO?  en [600, 1200] s (10'-20'): ${enElRango(600, 1200)} · ` +
      `en [480, 599] s (8'-10'): ${enElRango(480, 599)} · por debajo de 480 s: ${enElRango(0, 479)} · ` +
      `por encima de 1200 s: ${enElRango(1201, 999999)}`,
  );

  /* ══ 1bis. ¿A QUÉ PIEZA APUNTAN HOY LOS BLOQUES DE BICI/CARRERA? ═════════ */
  console.log("\n=== 1bis. LA PIEZA YA ASIGNADA (`default_warmup_session_id`) ===");
  const nombrePieza = new Map(pieces.map((p) => [p.id, p.name]));
  for (const disc of FUERA_DEL_AGUA) {
    const bs = blocks.filter((b) => discById.get(b.discipline_id ?? -1) === disc);
    const cuenta = new Map<string, number>();
    for (const b of bs) {
      const k =
        b.default_warmup_session_id == null
          ? "(sin calentamiento asignado)"
          : `${nombrePieza.get(b.default_warmup_session_id) ?? b.default_warmup_session_id} (${agg.get(b.default_warmup_session_id)?.s ?? "?"}s)`;
      cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
    }
    console.log(`  ${disc} (${bs.length} bloques):`);
    for (const [k, n] of [...cuenta].sort((a, b) => b[1] - a[1])) {
      console.log(`      ${String(n).padStart(3)} × ${k}`);
    }
  }

  /* ══ 2. LAS BANDAS, ANTES Y HOY ══════════════════════════════════════════ */
  console.log("\n=== 2. LA BANDA POR ZONA, ANTES Y HOY ===");
  for (const z of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"]) {
    const a = bandaAntes(z)!;
    const b = bandaPorZonaBiciCarrera(z)!;
    const igual = a.min === b.min && a.objetivo === b.objetivo && a.max === b.max;
    console.log(
      `  ${z}  ANTES [${a.min}, ${a.objetivo}, ${a.max}] (${min(a.min)}-${min(a.max)})   ` +
        `HOY [${b.min}, ${b.objetivo}, ${b.max}] (${min(b.min)}-${min(b.max)})${igual ? "   = sin cambio" : ""}`,
    );
  }

  /* ══ 3. LAS TRES VARIANTES DE CARRERA, CONTRA SU PRÁCTICA MEDIDA ═════════ */
  console.log("\n=== 3. LAS TRES VARIANTES DE CARRERA (principal Z4 de 1.200 s) ===");
  const suyos = TAMANOS_MEDIDOS_DEL_HISTORICO.carrera!;
  console.log(
    `  SU PRÁCTICA MEDIDA (n=${suyos.n}): ${suyos.modas.corta} / ${suyos.modas.media} / ${suyos.modas.larga} s ` +
      `(${min(suyos.modas.corta)} / ${min(suyos.modas.media)} / ${min(suyos.modas.larga)})`,
  );
  for (const nivel of [1, 3, 5, 8, 10]) {
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z4" },
      { mainAmount: 1200, levelN: nivel },
    );
    const linea = v.variantes
      .map((x) => `${String(x.objetivo).padStart(4)} s (${min(x.objetivo).padStart(5)})`)
      .join(" / ");
    console.log(`  N${String(nivel).padEnd(2)} objetivo ${String(v.objetivoDelPeldano).padStart(4)} s → ${linea}`);
  }

  /* ══ 4. EL CAMBIO DE VEREDICTO, BLOQUE A BLOQUE ══════════════════════════ */
  console.log("\n=== 4. CAMBIO DE VEREDICTO SOBRE EL CATÁLOGO ENTERO ===");
  console.log("   A = banda ANTES (Z3+ [600,900], suelo duro 480) · B = doctrina de HOY\n");

  const direcciones = new Map<string, number>();
  const cambiosDePieza = new Map<string, number>();
  let totalBloques = 0;
  let bloquesQueCambian = 0;
  let cambiaDePieza = 0;

  for (const disc of ["natacion", ...FUERA_DEL_AGUA] as Disc[]) {
    const { measure } = scalingConfigForDiscipline(disc);
    const cand: PiezaCandidata[] = pieces.map((p) => {
      const a = agg.get(p.id);
      const total = measure === "meters" ? (a?.m ?? 0) : (a?.s ?? 0);
      return {
        id: p.id,
        name: p.name,
        disciplineCode:
          p.discipline_id == null ? null : (discById.get(p.discipline_id ?? -1) ?? null),
        totalAmount: total > 0 ? total : null,
        nSeries: a?.n ?? 0,
        nActivaciones: a?.act ?? 0,
      };
    });

    const bs = blocks.filter((b) => discById.get(b.discipline_id ?? -1) === disc);
    let cambian = 0;
    let limpiasA = 0;
    let limpiasB = 0;
    let sinPoolA = 0;
    let sinPoolB = 0;
    const porZona = new Map<string, { total: number; cambian: number; sinPoolB: number }>();

    for (const b of bs) {
      const zona = zoneById.get(b.zone_id ?? -1) ?? null;
      const mainAmount = mainAmountForScaling(b, measure);
      const bloque = { disciplineCode: disc, mainAmount, mainZone: zona };

      // B = HOY.
      const bb = valorarPiezas(cand, bloque);
      // A = ANTES: la misma valoración, con el aviso de tamaño Y el desvío
      // recalculados contra la banda vieja (fuera del agua es la única que
      // cambia). El desvío importa tanto como el aviso: es lo que ORDENA las
      // candidatas, o sea lo que decide QUÉ PIEZA se sirve.
      const vieja = disc === "natacion" ? null : bandaAntes(zona);
      const a =
        vieja == null
          ? bb
          : [...bb]
              .map((v) => ({
                ...v,
                desvio:
                  v.pieza.totalAmount != null && v.pieza.totalAmount > 0
                    ? Math.abs(v.pieza.totalAmount - vieja.objetivo)
                    : null,
                avisos: [
                  ...v.avisos.filter((x) => x !== "demasiado_pequena"),
                  ...(v.pieza.totalAmount != null &&
                  v.pieza.totalAmount > 0 &&
                  v.pieza.totalAmount < vieja.min
                    ? (["demasiado_pequena"] as const)
                    : []),
                ],
              }))
              .sort((x, y) => {
                if ((x.excluida != null) !== (y.excluida != null)) return x.excluida ? 1 : -1;
                if (x.avisos.length !== y.avisos.length) return x.avisos.length - y.avisos.length;
                if (x.desvio == null) return y.desvio == null ? 0 : 1;
                if (y.desvio == null) return -1;
                return x.desvio - y.desvio;
              });

      // ¿CAMBIA LA PIEZA QUE SE SIRVE? La primera no excluida es la que gana.
      const ganaA = a.find((v) => v.excluida == null && v.pieza.totalAmount != null)?.pieza ?? null;
      const ganaB = bb.find((v) => v.excluida == null && v.pieza.totalAmount != null)?.pieza ?? null;
      if (ganaA?.id !== ganaB?.id) {
        cambiaDePieza += 1;
        const k = `${disc}: ${ganaA?.name ?? "—"} (${ganaA?.totalAmount}s) → ${ganaB?.name ?? "—"} (${ganaB?.totalAmount}s)`;
        cambiosDePieza.set(k, (cambiosDePieza.get(k) ?? 0) + 1);
      }

      const avA = new Map(
        a.filter((v) => v.excluida == null).map((v) => [v.pieza.id, [...v.avisos].sort().join("+")]),
      );
      const avB = new Map(
        bb.filter((v) => v.excluida == null).map((v) => [v.pieza.id, [...v.avisos].sort().join("+")]),
      );
      let cambiaEste = false;
      for (const [id, av] of avA) {
        const nuevo = avB.get(id);
        if (nuevo !== av) {
          cambiaEste = true;
          const clave = `${disc}: ${av || "(limpia)"} → ${nuevo || "(limpia)"}`;
          direcciones.set(clave, (direcciones.get(clave) ?? 0) + 1);
        }
      }

      // «Limpia» AQUÍ = limpia DE TAMAÑO. El otro aviso que da el valorador
      // (`sin_activacion_y_la_pide`) no lo toca este cambio y, si se cuenta,
      // ahoga la señal: hoy lo llevan casi todas las piezas de bici/carrera.
      const soloTamano = (v: { avisos: readonly string[]; pieza: PiezaCandidata; excluida: unknown }) =>
        v.excluida == null && v.pieza.totalAmount != null && !v.avisos.includes("demasiado_pequena");
      const lA = a.filter(soloTamano);
      const lB = bb.filter(soloTamano);
      limpiasA += lA.length;
      limpiasB += lB.length;
      if (lA.length === 0) sinPoolA += 1;
      if (lB.length === 0) sinPoolB += 1;

      const clave = `${disc} ${zona ?? "(sin zona)"}`;
      const acc = porZona.get(clave) ?? { total: 0, cambian: 0, sinPoolB: 0 };
      acc.total += 1;
      if (cambiaEste) acc.cambian += 1;
      if (lB.length === 0) acc.sinPoolB += 1;
      porZona.set(clave, acc);

      totalBloques += 1;
      if (cambiaEste) {
        cambian += 1;
        bloquesQueCambian += 1;
      }
    }

    console.log(
      `  ${disc.padEnd(9)} ${String(bs.length).padStart(3)} bloques · CAMBIAN ${String(cambian).padStart(3)} ` +
        `· piezas limpias (suma sobre bloques) A→B ${limpiasA}→${limpiasB} ` +
        `· bloques SIN ninguna candidata limpia A→B ${sinPoolA}→${sinPoolB}`,
    );
    for (const [k, v] of [...porZona].sort()) {
      if (v.cambian > 0 || v.sinPoolB > 0) {
        console.log(
          `      ${k.padEnd(22)} cambian ${String(v.cambian).padStart(3)}/${String(v.total).padStart(3)} · sin candidata limpia HOY ${v.sinPoolB}`,
        );
      }
    }
  }

  console.log(
    `\n  TOTAL: ${bloquesQueCambian} de ${totalBloques} bloques cambian de AVISO · ` +
      `${cambiaDePieza} cambian de PIEZA SERVIDA (la que gana el orden).`,
  );
  console.log("\n  En qué DIRECCIÓN cambia cada par (bloque × pieza):");
  for (const [clave, n] of [...direcciones].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(n).padStart(5)} × ${clave}`);
  }
  console.log("\n  Y qué pieza pasa a servirse en su lugar:");
  for (const [clave, n] of [...cambiosDePieza].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(n).padStart(4)} × ${clave}`);
  }

  /* ══ 5. ¿A QUÉ NIVEL ESTÁN LOS BLOQUES DE BICI/CARRERA? ══════════════════ */
  console.log("\n=== 5. LOS BLOQUES DE BICI/CARRERA POR NIVEL Y ZONA (el eje que mueve el objetivo) ===");
  for (const disc of FUERA_DEL_AGUA) {
    const bs = blocks.filter((b) => discById.get(b.discipline_id ?? -1) === disc);
    const porN = new Map<number | null, number>();
    for (const b of bs) {
      const n = b.level_id == null ? null : (nById.get(b.level_id) ?? null);
      porN.set(n, (porN.get(n) ?? 0) + 1);
    }
    const linea = [...porN]
      .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))
      .map(([n, c]) => `N${n ?? "?"}:${c}`)
      .join(" ");
    console.log(`  ${disc.padEnd(9)} ${bs.length} bloques · ${linea}`);
  }

  /* ══ 6. LO QUE VE HOY CADA BLOQUE: banda resuelta y objetivo ═════════════ */
  console.log("\n=== 6. MUESTRA TRAZADA (5 bloques de carrera Z4+ con nivel) ===");
  const muestra = blocks
    .filter((b) => discById.get(b.discipline_id ?? -1) === "carrera")
    .filter((b) => (numeroDeZona(zoneById.get(b.zone_id ?? -1) ?? null) ?? 0) >= 3)
    .slice(0, 5);
  for (const b of muestra) {
    const zona = zoneById.get(b.zone_id ?? -1) ?? null;
    const nivel = b.level_id == null ? null : (nById.get(b.level_id) ?? null);
    const mainAmount = mainAmountForScaling(b, "seconds");
    const r = bandaDelPeldano({ disciplineCode: "carrera", mainZone: zona }, mainAmount);
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: zona },
      { mainAmount, levelN: nivel },
    );
    console.log(
      `  #${b.id} ${String(b.name ?? "").slice(0, 40).padEnd(40)} ${zona ?? "?"} N${nivel ?? "?"} ` +
        `principal ${mainAmount ?? "?"} s · banda [${r?.banda.min}, ${r?.banda.max}] · ` +
        `variantes ${v.variantes.map((x) => x.objetivo).join("/")} s`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
