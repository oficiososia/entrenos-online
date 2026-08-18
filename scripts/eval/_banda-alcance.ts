/**
 * ¿A CUÁNTOS BLOQUES DEL CATÁLOGO LES CAMBIA EL VEREDICTO? — SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_banda-alcance.ts
 *
 * CERO escrituras: solo `select`.
 *
 * ── POR QUÉ PAGINA (y por qué las cifras de antes eran falsas) ───────────────
 * PostgREST corta en `db_max_rows` = 1.000 filas y `.limit(20000)` NO lo levanta:
 * devuelve 1.000 sin decir que faltan. `session_segments` tiene bastante más, así
 * que un `select` desnudo cuenta piezas a las que les faltan series — y una pieza
 * medio leída cambia de veredicto sola. Aquí se pagina con `.range()` en bucle
 * hasta que una página viene incompleta.
 *
 * ── QUÉ COMPARA ─────────────────────────────────────────────────────────────
 * Sobre las mismas filas reales, los dos caminos que convivían ANTES del arreglo
 * del 2026-08-17:
 *   A) `scalingConfigForDiscipline(disc).config` crudo — lo que pasaba la ficha
 *      del bloque a `valorarPiezas`: en bici/carrera, el RATIO de respaldo. Ese
 *      camino ya no existe; se RECONSTRUYE aquí (y solo aquí) para medir el delta.
 *   B) lo que dice HOY `valorarPiezas`, que deduce la banda de la coordenada:
 *      la banda POR ZONA de su decisión del 2026-08-16.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { valorarPiezas, type PiezaCandidata } from "@/lib/library/warmup-picker";
import {
  scalingConfigForDiscipline,
  bandaPorZonaBiciCarrera,
  type WarmupScalingConfig,
} from "@/lib/library/warmup-doctrine";
import { bandaDeCalentamiento } from "@/lib/library/warmup-cooldown-resolver";
import { mainAmountForScaling } from "@/lib/library/catalog-volume";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const DISCIPLINAS = ["natacion", "ciclismo", "carrera"] as const;
type Disc = (typeof DISCIPLINAS)[number];

/** Lo poco que se necesita de una consulta de PostgREST para poder paginarla. */
type ConsultaPaginable = {
  range: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  in: (columna: string, valores: readonly string[]) => ConsultaPaginable;
};

/* ── Las filas, con lo justo que se lee de cada una ────────────────────────── */

interface FilaBloque {
  id: number;
  name: string | null;
  discipline_id: number | null;
  zone_id: number | null;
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

/** PostgREST corta en 1.000: se pide de 1.000 en 1.000 hasta que la página viene corta. */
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

/* ── El camino VIEJO, reconstruido aquí SOLO para poder medir el delta ──────
   Ya no existe en producción: `valorarPiezas` deduce la banda de la coordenada y
   no admite que se la pasen. Se reconstruye en el script —y no en `lib/`— porque
   una segunda regla viva es justo lo que se ha quitado. */

/** A) lo que pasaba la ficha del bloque a `valorarPiezas`: la config cruda. */
function configCruda(disc: Disc): WarmupScalingConfig {
  return scalingConfigForDiscipline(disc).config;
}

/** El único aviso de tamaño que da el valorador: «se queda corta». */
function seQuedaCorta(
  total: number | null,
  banda: { min: number } | null,
): boolean {
  return banda != null && total != null && total > 0 && total < banda.min;
}

async function main() {
  const discs = await todasLasFilas<{ id: number; code: string }>("disciplines", "id, code");
  const discById = new Map(discs.map((d) => [d.id, d.code]));
  const zones = await todasLasFilas<{ id: number; code: string }>("zones", "id, code");
  const zoneById = new Map(zones.map((z) => [z.id, z.code]));

  const blocks = await todasLasFilas<FilaBloque>(
    "workout_blocks",
    "id, name, discipline_id, zone_id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds",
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
    `Filas leídas (paginadas): ${blocks.length} bloques · ${pieces.length} piezas de calentamiento · ${segs.length} series`,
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

  /* ── ¿Cuántos bloques NO declaran tamaño de principal? ─────────────────────
     Importa porque `bandaDeCalentamiento` exige `mainAmount > 0` ANTES de mirar
     nada: sin principal devuelve `null` aunque la banda (absoluta o por zona) no
     dependa del tamaño del principal para nada. Si hay bloques así, unificar por
     ese camino les quitaría la banda que hoy tienen. */
  console.log("\n=== ¿HAY BLOQUES CON ZONA PERO SIN TAMAÑO DE PRINCIPAL? ===");
  for (const disc of DISCIPLINAS) {
    const { measure } = scalingConfigForDiscipline(disc);
    const bs = blocks.filter((b) => discById.get(b.discipline_id ?? -1) === disc);
    let sinMain = 0;
    let sinMainConZona = 0;
    let sinZona = 0;
    for (const b of bs) {
      const zona = zoneById.get(b.zone_id ?? -1) ?? null;
      const main = mainAmountForScaling(b, measure);
      if (zona == null) sinZona += 1;
      if (!(main != null && main > 0)) {
        sinMain += 1;
        if (zona != null) sinMainConZona += 1;
      }
    }
    console.log(
      `  ${disc.padEnd(9)} ${String(bs.length).padStart(3)} bloques · sin tamaño de principal ${sinMain} (de ellos CON zona ${sinMainConZona}) · sin zona ${sinZona}`,
    );
  }

  /* ── El cambio de veredicto, bloque a bloque ────────────────────────────── */
  console.log("\n=== CAMBIO DE VEREDICTO AL UNIFICAR LA REGLA (banda por ZONA) ===");
  console.log(
    "   A = el camino VIEJO reconstruido (banda por RATIO, la que pasaba la ficha del bloque)\n" +
      "   B = lo que dice HOY `valorarPiezas` (la banda sale de la coordenada)\n",
  );

  let totalBloques = 0;
  let bloquesQueCambian = 0;
  let paresQueCambian = 0;
  const porZonaCambian = new Map<string, { total: number; cambian: number }>();
  const direcciones = new Map<string, number>();

  for (const disc of DISCIPLINAS) {
    const { measure } = scalingConfigForDiscipline(disc);
    const cand: PiezaCandidata[] = pieces.map((p) => {
      const a = agg.get(p.id);
      const total = measure === "meters" ? (a?.m ?? 0) : (a?.s ?? 0);
      return {
        id: p.id,
        name: p.name,
        disciplineCode: p.discipline_id == null ? null : (discById.get(p.discipline_id ?? -1) ?? null),
        totalAmount: total > 0 ? total : null,
        nSeries: a?.n ?? 0,
        nActivaciones: a?.act ?? 0,
      };
    });

    const bs = blocks.filter((b) => discById.get(b.discipline_id ?? -1) === disc);
    let cambian = 0;
    let pares = 0;
    let limpiasA = 0;
    let limpiasB = 0;
    let sinPoolA = 0;
    let sinPoolB = 0;

    for (const b of bs) {
      const zona = zoneById.get(b.zone_id ?? -1) ?? null;
      const mainAmount = mainAmountForScaling(
        {
          zone_volume_seconds: b.zone_volume_seconds,
          zone_volume_meters: b.zone_volume_meters,
          target_volume_meters: b.target_volume_meters,
          target_duration_seconds: b.target_duration_seconds,
        },
        measure,
      );
      const bloque = { disciplineCode: disc, mainAmount, mainZone: zona };

      // B = HOY (con el arreglo): la banda sale de la coordenada.
      const bb = valorarPiezas(cand, bloque);
      // A = el camino viejo, reconstruido: misma valoración, pero el aviso de
      // tamaño se recalcula contra la banda por RATIO que pasaba la ficha.
      const bandaVieja = bandaDeCalentamiento(mainAmount, configCruda(disc));
      const a = bb.map((v) => ({
        ...v,
        avisos: [
          ...v.avisos.filter((x) => x !== "demasiado_pequena"),
          ...(seQuedaCorta(v.pieza.totalAmount, bandaVieja) ? ["demasiado_pequena"] : []),
        ],
      }));

      const avisosA = new Map(a.filter((v) => v.excluida == null).map((v) => [v.pieza.id, [...v.avisos].sort().join("+")]));
      const avisosB = new Map(bb.filter((v) => v.excluida == null).map((v) => [v.pieza.id, [...v.avisos].sort().join("+")]));
      let cambiaEsteBloque = false;
      for (const [id, av] of avisosA) {
        const nuevo = avisosB.get(id);
        if (nuevo !== av) {
          pares += 1;
          cambiaEsteBloque = true;
          const clave = `${av || "(limpia)"} → ${nuevo || "(limpia)"}`;
          direcciones.set(clave, (direcciones.get(clave) ?? 0) + 1);
        }
      }
      const lA = a.filter((v) => v.excluida == null && v.avisos.length === 0 && v.pieza.totalAmount != null);
      const lB = bb.filter((v) => v.excluida == null && v.avisos.length === 0 && v.pieza.totalAmount != null);
      limpiasA += lA.length;
      limpiasB += lB.length;
      if (lA.length === 0) sinPoolA += 1;
      if (lB.length === 0) sinPoolB += 1;

      totalBloques += 1;
      if (cambiaEsteBloque) {
        cambian += 1;
        bloquesQueCambian += 1;
        const clave = `${disc} ${zona ?? "(sin zona)"}`;
        const acc = porZonaCambian.get(clave) ?? { total: 0, cambian: 0 };
        acc.cambian += 1;
        porZonaCambian.set(clave, acc);
      }
      const clave = `${disc} ${zona ?? "(sin zona)"}`;
      const acc = porZonaCambian.get(clave) ?? { total: 0, cambian: 0 };
      acc.total += 1;
      porZonaCambian.set(clave, acc);
    }
    paresQueCambian += pares;

    console.log(
      `  ${disc.padEnd(9)} ${String(bs.length).padStart(3)} bloques · CAMBIAN ${String(cambian).padStart(3)} ` +
        `· pares (bloque×pieza) que cambian de aviso ${pares} · piezas limpias A→B ${limpiasA}→${limpiasB} ` +
        `· bloques sin ninguna limpia A→B ${sinPoolA}→${sinPoolB}`,
    );
  }

  console.log(
    `\n  TOTAL: ${bloquesQueCambian} de ${totalBloques} bloques cambian de veredicto (${paresQueCambian} pares bloque×pieza).`,
  );

  console.log("\n  En qué DIRECCIÓN cambia cada par:");
  for (const [clave, n] of [...direcciones].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(n).padStart(4)} × ${clave}`);
  }

  console.log("\n  Desglose por zona (solo donde cambia algo):");
  for (const [clave, v] of [...porZonaCambian].sort()) {
    if (v.cambian > 0) console.log(`    ${clave.padEnd(22)} ${v.cambian} / ${v.total}`);
  }

  /* ── El otro lado del fallo: la banda con la que se JUZGA la propuesta ──── */
  console.log("\n=== EL PROPONEDOR DE BICI/CARRERA: el cruce que HABÍA (reconstruido) ===");
  const { config: cfgBike } = scalingConfigForDiscipline("ciclismo");
  let fueraDeBanda = 0;
  let conZona = 0;
  for (const b of blocks) {
    const disc = discById.get(b.discipline_id ?? -1);
    if (disc !== "ciclismo" && disc !== "carrera") continue;
    const zona = zoneById.get(b.zone_id ?? -1) ?? null;
    const z = bandaPorZonaBiciCarrera(zona);
    if (!z) continue;
    conZona += 1;
    const mainAmount = mainAmountForScaling(
      {
        zone_volume_seconds: b.zone_volume_seconds,
        zone_volume_meters: b.zone_volume_meters,
        target_volume_meters: b.target_volume_meters,
        target_duration_seconds: b.target_duration_seconds,
      },
      "seconds",
    );
    // Lo que hoy hace `proposeBikeRunWarmups`: banda por RATIO sobre el principal.
    const porRatio = bandaDeCalentamiento(mainAmount, cfgBike);
    if (!porRatio) continue;
    // El objetivo que le pide `warmup-proposal-for-block` viene de la zona.
    if (z.objetivo < porRatio.min || z.objetivo > porRatio.max) fueraDeBanda += 1;
  }
  console.log(
    `  ${fueraDeBanda} de ${conZona} bloques de bici/carrera con zona: ANTES del arreglo el tamaño que se ` +
      `PEDÍA al modelo caía fuera de la banda con la que se JUZGABA su respuesta, así que toda propuesta ` +
      `salía marcada «fuera de banda». Hoy las dos salen de bandaDelPeldano y el cruce es imposible.`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
