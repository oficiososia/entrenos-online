/**
 * scripts/medir-segmentos.ts — MIDE, sobre salidas REALES, cuánto se equivoca
 * el detector de pasos de «Mis segmentos» y cuántos pasos salen dudosos. Es lo
 * que pide `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §4.5 antes de dar el paso 1
 * por bueno:
 *   (a) el tiempo del detector (traza resumida) contra el de la serie a 1 s;
 *   (b) el porcentaje de `gps_dudoso`.
 *
 * SOLO LEE: todas sus consultas son `select` (de `intervals_activities`,
 * `actividad_trazas` e `intervals_activity_details.streams`); calcula en
 * memoria y escribe en la consola. No necesita que exista ningún segmento guardado (ni las tablas de
 * la migración 20261119100000).
 *
 * CÓMO MIDE (las cuentas, en `lib/segmentos/precision.ts`, con su test):
 *   1. de cada salida de bici o carrera con traza (las más recientes primero)
 *      corta EN MEMORIA dos segmentos: un trozo hacia el primer tercio y otro
 *      hacia el segundo (cada uno, el 8 % de la salida, entre 400 m y 4 km);
 *   2. PROPIO — el segmento contra la salida de la que salió: tiene que dar UN
 *      paso (si no, se cuenta como fallo), y su tiempo se compara con lo que la
 *      serie a 1 s tarda entre esas dos distancias;
 *   3. CRUZADO — el segmento contra las demás salidas del mismo atleta y
 *      deporte cuya caja lo contiene: cada paso que salga se compara con el
 *      del MISMO detector sobre la serie a 1 s de esa salida. De aquí sale la
 *      parte de `gps_dudoso` que de verdad importa: la de pasar otro día;
 *   4. para al llegar a `--pasos` pasos cruzados (20 por defecto).
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como `scripts/rellenar-trazas.ts`.
 *
 * USO:
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/medir-segmentos.ts
 *   …  scripts/medir-segmentos.ts --athlete=<uuid> --pasos=40 --salidas=30
 *
 * DIAGNÓSTICO de UN segmento contra UNA salida (o varias), también solo lectura:
 *   …  scripts/medir-segmentos.ts --diagnostico=<actividad> --km=<a>-<b> [--contra=<actividad>[,<otra>…]] [--serie]
 *   …  scripts/medir-segmentos.ts --diagnostico=<actividad> --corte=<1|2>  (el MISMO trozo que corta la medida, al metro)
 * Corta el segmento de `--diagnostico` y cuenta lo que el detector mira (`explicarPasos`, el mismo código que
 * detecta) contra esa misma salida o contra las de `--contra`: cada cruce de cada puerta con su rumbo y a cuánto
 * pasó de lado, y cada intento con su recorrido, su desvío, su cobertura y por qué valió o no. `--serie` lo repite
 * sobre la serie a 1 s. SOLO NÚMEROS (metros, grados, segundos): no imprime ni una coordenada.
 *
 * Lo que salga se apunta en MIS-SEGMENTOS.md §9 («Sin verificar»): si el error
 * pasa de 1 s, los pasos se afinan con la serie; si los dudosos pasan del
 * 20 %, se revisan la tolerancia y las holguras (`PARAMETROS_DE_DETECCION`).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { serieDeStreams, type SerieActividad } from "@/lib/actividades/serie";
import type { StreamsCompactos } from "@/lib/actividades/streams";
import { trazaDeLaFila, type FilaDeTraza, type TrazaResumida } from "@/lib/actividades/traza-resumida";
import { cajaContiene, deporteDeLaActividad, detectarPasos, explicarPasos, PARAMETROS_DE_DETECCION, type CruceExplicado, type ExplicacionDePasos } from "@/lib/segmentos/detectar";
import { compararPasos, resumenDeLaMedida, segmentoDeUnTrozo, tiempoPorDistancia, trazaDeReferencia, type PasoComparado } from "@/lib/segmentos/precision";
import type { DeporteDeSegmento, SegmentoParaDetectar } from "@/lib/segmentos/segmento";

type SC = SupabaseClient<Database>;

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ATLETA = arg("athlete");
const PASOS = Number(arg("pasos") ?? "20") || 20;
const SALIDAS = Number(arg("salidas") ?? "20") || 20;
const DIAGNOSTICO = arg("diagnostico");
const KM = arg("km");
const CORTE = Number(arg("corte") ?? "0") || 0;
const CONTRA = (arg("contra") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const CON_SERIE = process.argv.includes("--serie");

/** Dónde se corta cada segmento de prueba: el centro (parte de la salida) y lo que mide. */
const CORTES = [0.3, 0.65];
const PARTE = 0.08;
const LARGO_MIN_M = 400;
const LARGO_MAX_M = 4_000;

function cliente(): SC {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

interface Salida {
  id: string;
  athleteId: string;
  dia: string;
  deporte: DeporteDeSegmento;
  traza: TrazaResumida;
}

/** Las salidas de bici y carrera con traza, de la más reciente a la más antigua. */
async function salidas(sb: SC): Promise<Salida[]> {
  const out: Salida[] = [];
  for (let desde = 0; ; desde += 200) {
    let q = sb.from("actividad_trazas").select("actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon").order("actividad_id").range(desde, desde + 199);
    if (ATLETA) q = q.eq("athlete_id", ATLETA);
    const { data, error } = await q;
    if (error) throw new Error(`trazas: ${error.message}`);
    const filas = (data ?? []) as unknown as Array<FilaDeTraza>;
    if (filas.length === 0) break;
    const a = await sb.from("intervals_activities").select("id, type, trainer, start_date_local").in("id", filas.map((f) => f.actividad_id));
    if (a.error) throw new Error(`actividades: ${a.error.message}`);
    const porId = new Map((a.data ?? []).map((x) => [x.id, x]));
    for (const f of filas) {
      const actividad = porId.get(f.actividad_id);
      const deporte = actividad ? deporteDeLaActividad({ tipo: actividad.type, rodillo: actividad.trainer }) : null;
      const traza = deporte ? trazaDeLaFila(f) : null;
      if (actividad && deporte && traza) out.push({ id: f.actividad_id, athleteId: f.athlete_id, dia: actividad.start_date_local.slice(0, 10), deporte, traza });
    }
    if (filas.length < 200) break;
  }
  return out.sort((x, y) => y.dia.localeCompare(x.dia));
}

/** La serie a 1 s de una actividad (una fila, 60-180 KB), con caché para no leerla dos veces. */
const series = new Map<string, SerieActividad | null>();
async function serieDe(sb: SC, id: string): Promise<SerieActividad | null> {
  if (series.has(id)) return series.get(id)!;
  const { data, error } = await sb.from("intervals_activity_details").select("streams").eq("activity_id", id).maybeSingle();
  if (error) throw new Error(`serie de ${id}: ${error.message}`);
  const serie = serieDeStreams((data?.streams ?? null) as unknown as StreamsCompactos | null);
  series.set(id, serie);
  return serie;
}

const seg = (s: number | null) => (s == null ? "—" : s.toFixed(1));
const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)} %`);

function imprimir(titulo: string, pasos: readonly PasoComparado[]) {
  const r = resumenDeLaMedida(pasos);
  console.log(`\n${titulo}`);
  console.log(`  pasos: ${r.pasos} · comparados con la serie a 1 s: ${r.comparados}`);
  console.log(`  error |traza − serie|: media ${seg(r.errorMedioS)} s · mediana ${seg(r.errorMedianoS)} s · p90 ${seg(r.errorP90S)} s · máximo ${seg(r.errorMaximoS)} s`);
  console.log(`  a 1 s o menos de la serie: ${pct(r.aUnSegundo)}`);
  console.log(`  gps_dudoso: ${pct(r.dudosos)} · con_pausa: ${pct(r.conPausa)}`);
}

/* ------------------------------------------------------------ Diagnóstico */

/** La traza y el deporte de UNA actividad. */
async function salidaDe(sb: SC, id: string): Promise<Salida> {
  const [t, a] = await Promise.all([
    sb.from("actividad_trazas").select("actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon").eq("actividad_id", id).maybeSingle(),
    sb.from("intervals_activities").select("id, type, trainer, start_date_local").eq("id", id).maybeSingle(),
  ]);
  if (t.error || a.error) throw new Error(`leyendo ${id}: ${t.error?.message ?? a.error?.message}`);
  if (!t.data || !a.data) throw new Error(`${id}: no tiene traza guardada o no existe`);
  const fila = t.data as unknown as FilaDeTraza;
  const deporte = deporteDeLaActividad({ tipo: a.data.type, rodillo: a.data.trainer });
  const traza = trazaDeLaFila(fila);
  if (!deporte || !traza) throw new Error(`${id}: no es una salida de bici o carrera al aire libre con traza legible (${a.data.type})`);
  return { id, athleteId: fila.athlete_id, dia: a.data.start_date_local.slice(0, 10), deporte, traza };
}

const cruce = (c: CruceExplicado) =>
  `      a ${String(c.en_m).padStart(6)} m · ${c.tipo === "cruce" ? "cruza     " : "sin cruzar"} · de lado ${String(c.lado_m).padStart(6)} m · rumbo a ${String(c.angulo).padStart(3)}° del segmento · ${c.descartado ? `NO VALE (${c.descartado})` : "vale"}`;

function contar(titulo: string, e: ExplicacionDePasos) {
  console.log(`\n  ── ${titulo}`);
  if (!e.segmento || !e.traza) {
    console.log("    El segmento o la traza no se pueden mirar (sin puntos, o sin largo).");
    return;
  }
  const g = e.segmento;
  console.log(`    segmento: ${g.largo_m} m en ${g.puntos} puntos · tolerancia ${g.tolerancia_m} m · puertas: inicio a ${g.rumbo_de_inicio}°, fin a ${g.rumbo_de_fin}°, ${g.entre_puertas_m} m entre las dos`);
  console.log(`    recorrido admitido entre puertas: de ${g.recorrido_min_m} a ${g.recorrido_max_m} m`);
  console.log(`    traza: ${e.traza.vertices} vértices · ${e.traza.linea_m} m sobre su línea · ${e.traza.reloj_m} m según el reloj`);
  console.log(`    PUERTA DE INICIO: ${e.salidas.length} pasada(s), ${e.salidas.filter((c) => !c.descartado).length} vale(n)`);
  for (const c of e.salidas) console.log(cruce(c));
  console.log(`    PUERTA DE FIN: ${e.llegadas.length} pasada(s), ${e.llegadas.filter((c) => !c.descartado).length} vale(n)`);
  for (const c of e.llegadas) console.log(cruce(c));
  console.log(`    INTENTOS: ${e.intentos.length}`);
  for (const [n, i] of e.intentos.entries()) {
    console.log(`      ${n + 1}. inicio a ${i.inicio_m} m → fin ${i.fin_m == null ? "—" : `a ${i.fin_m} m`} · VEREDICTO: ${i.veredicto}`);
    if (i.fin_m != null) {
      console.log(`         recorrido ${i.recorrido_m} m = ${i.veces_el_largo} × el largo · ${i.duracion_s ?? "—"} s (parado ${i.pausa_s ?? "—"} s)`);
      console.log(`         corredor: ${i.vertices_fuera} de ${i.vertices} vértices a más de la tolerancia · desvío máximo ${i.desvio_max_m} m a ${i.desvio_max_en_m} m del inicio · fuera ${((i.fuera ?? 0) * 100).toFixed(1)} % del recorrido`);
      console.log(`         cobertura: ${((i.cobertura ?? 0) * 100).toFixed(1)} % del segmento${i.sin_cubrir_m.length ? ` · sin cubrir (m del segmento): ${i.sin_cubrir_m.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")}` : ""}`);
    }
    if (i.otro_inicio_a_m != null) console.log(`         la traza vuelve a pasar por la puerta de inicio a los ${i.otro_inicio_a_m} m (antes del mínimo de recorrido)`);
  }
  console.log(`    PASOS: ${e.pasos.length}${e.pasos.length ? ` → ${e.pasos.map((x) => `${x.indice}.º a los ${x.t_inicio_s} s, ${x.duracion_s} s, ${x.calidad}`).join(" | ")}` : ""}`);
}

async function diagnosticar(sb: SC, origenId: string) {
  const origen = await salidaDe(sb, origenId);
  const total = origen.traza.d_m[origen.traza.d_m.length - 1];
  let desde: number;
  let hasta: number;
  if (CORTE >= 1 && CORTE <= CORTES.length) {
    // El mismo trozo que corta la medida, al metro.
    const largo = Math.max(LARGO_MIN_M, Math.min(LARGO_MAX_M, total * PARTE));
    desde = Math.round(total * CORTES[CORTE - 1] - largo / 2);
    hasta = Math.round(desde + largo);
  } else {
    const m = /^([0-9]+(?:[.,][0-9]+)?)-([0-9]+(?:[.,][0-9]+)?)$/.exec(KM ?? "");
    if (!m) throw new Error("Falta de dónde a dónde: --km=<a>-<b> (en km, p. ej. --km=3.09-4.04) o --corte=<1|2>");
    desde = Math.round(Number(m[1].replace(",", ".")) * 1000);
    hasta = Math.round(Number(m[2].replace(",", ".")) * 1000);
  }
  const segmento = segmentoDeUnTrozo(origen.traza, origen.deporte, desde, hasta);
  if (!segmento) throw new Error(`De ${origenId} no sale un segmento entre los ${desde} y los ${hasta} m (su traza mide ${Math.round(total)} m; mínimo 200 m)`);
  console.log(`SEGMENTO cortado de ${origen.dia} ${origen.id} (${origen.deporte}), del m ${desde} al m ${hasta} de ${Math.round(total)}${segmento.tipo === "subida" ? ` · subida, ${segmento.subidaM} m+` : ""}`);

  for (const id of CONTRA.length > 0 ? CONTRA : [origenId]) {
    const otra = id === origenId ? origen : await salidaDe(sb, id);
    console.log(`\nCONTRA ${otra.dia} ${otra.id} (${otra.deporte})${id === origenId ? " — su propia salida" : ""}`);
    if (otra.deporte !== origen.deporte) console.log("  OJO: es de otro deporte; la app no la mediría contra este segmento.");
    if (!cajaContiene(otra.traza.caja, segmento.caja, segmento.toleranciaM)) console.log("  OJO: su caja no contiene la del segmento; la app la descartaría antes de mirarla (prefiltro).");
    contar("sobre su TRAZA RESUMIDA (lo que mide la app)", explicarPasos(segmento, otra.traza));
    if (id === origenId) {
      const real = tiempoPorDistancia(await serieDe(sb, id), desde, hasta);
      console.log(`\n  La serie a 1 s tarda ${seg(real)} s entre esas dos distancias.`);
    }
    if (CON_SERIE) {
      const referencia = trazaDeReferencia(await serieDe(sb, id));
      if (referencia) contar("sobre su SERIE A 1 s (la referencia)", explicarPasos(segmento, referencia));
      else console.log("\n  Sin serie a 1 s con posición y distancia.");
    }
  }
}

async function main() {
  const sb = cliente();
  if (DIAGNOSTICO) return diagnosticar(sb, DIAGNOSTICO);
  const todas = await salidas(sb);
  console.log(`Salidas de bici y carrera con traza: ${todas.length} de ${new Set(todas.map((s) => s.athleteId)).size} atleta(s)`);
  const origenes = todas.slice(0, SALIDAS);
  console.log(`Segmentos de prueba: ${CORTES.length} por salida, de las ${origenes.length} más recientes. Para a los ${PASOS} pasos cruzados.\n`);

  const propios: PasoComparado[] = [];
  const cruzados: PasoComparado[] = [];
  const fallos: string[] = [];
  let segmentos = 0;
  let desiguales = 0;

  for (const origen of origenes) {
    if (cruzados.length >= PASOS) break;
    const total = origen.traza.d_m[origen.traza.d_m.length - 1];
    const serie = await serieDe(sb, origen.id);
    for (const centro of CORTES) {
      const largo = Math.max(LARGO_MIN_M, Math.min(LARGO_MAX_M, total * PARTE));
      const desde = Math.round(total * centro - largo / 2);
      const hasta = Math.round(desde + largo);
      const segmento: SegmentoParaDetectar | null = segmentoDeUnTrozo(origen.traza, origen.deporte, desde, hasta);
      if (!segmento) continue;
      segmentos++;
      const etiqueta = `${origen.dia} ${origen.id} ${origen.deporte} km ${(desde / 1000).toFixed(2)}–${(hasta / 1000).toFixed(2)}${segmento.tipo === "subida" ? ` (subida, ${segmento.subidaM} m+)` : ""}`;

      // PROPIO: tiene que dar un paso (con el ancla en el metro del corte, como en la app), y se compara con la serie por distancia.
      const suyos = detectarPasos(segmento, origen.traza, PARAMETROS_DE_DETECCION, desde);
      const real = tiempoPorDistancia(serie, desde, hasta);
      if (suyos.length !== 1) {
        fallos.push(`${etiqueta}: ${suyos.length} pasos en su propia salida`);
      } else {
        const diferencia = real != null ? Math.round((suyos[0].duracion_s - real) * 10) / 10 : null;
        propios.push({ indice: 1, resumidaS: suyos[0].duracion_s, referenciaS: real, diferenciaS: diferencia, calidad: suyos[0].calidad });
        console.log(`${etiqueta}\n    propio   ${seg(suyos[0].duracion_s).padStart(7)} s · serie ${seg(real).padStart(7)} s · dif ${seg(diferencia).padStart(5)} s · ${suyos[0].calidad}`);
      }

      // CRUZADO: las demás salidas del atleta, de ese deporte, que lo envuelven.
      for (const otra of todas) {
        if (cruzados.length >= PASOS) break;
        if (otra.id === origen.id || otra.athleteId !== origen.athleteId || otra.deporte !== origen.deporte) continue;
        if (!cajaContiene(otra.traza.caja, segmento.caja, segmento.toleranciaM)) continue;
        if (detectarPasos(segmento, otra.traza).length === 0) continue;
        const c = compararPasos(segmento, otra.traza, trazaDeReferencia(await serieDe(sb, otra.id)));
        if (c.enLaResumida !== c.enLaReferencia) desiguales++;
        for (const p of c.pasos) {
          cruzados.push(p);
          console.log(`    ${otra.dia} ${otra.id.padEnd(12)} ${seg(p.resumidaS).padStart(7)} s · serie ${seg(p.referenciaS).padStart(7)} s · dif ${seg(p.diferenciaS).padStart(5)} s · ${p.calidad}${c.enLaResumida !== c.enLaReferencia ? `  (traza ${c.enLaResumida} pasos, serie ${c.enLaReferencia})` : ""}`);
        }
      }
    }
  }

  console.log(`\n────────────────────────────────────────────────────────`);
  console.log(`Segmentos de prueba: ${segmentos} · series leídas: ${series.size}`);
  imprimir("PROPIOS (la salida de la que se cortó; referencia: la serie a 1 s por distancia)", propios);
  imprimir("CRUZADOS (otro día por el mismo sitio; referencia: el mismo detector sobre la serie a 1 s)", cruzados);
  console.log(`\nSegmentos cuya propia salida NO dio exactamente un paso: ${fallos.length} de ${segmentos}`);
  for (const f of fallos) console.log(`  ${f}`);
  console.log(`Salidas en las que la traza resumida y la serie a 1 s dan distinto número de pasos: ${desiguales}`);
  if (cruzados.length < PASOS) console.log(`\nSolo han salido ${cruzados.length} pasos cruzados (se pedían ${PASOS}): prueba con --salidas=${SALIDAS * 3}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
