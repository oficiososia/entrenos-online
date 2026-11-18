/**
 * scripts/rellenar-gps-icu.ts — RECUPERA de intervals.icu los streams (con la
 * POSICIÓN: `lat`/`lng`) de las actividades al aire libre ya guardadas que no
 * la tienen, y los guarda en `intervals_activity_details`.
 *
 * Por qué (18-nov-2026, aprobado por el dueño: «Sí, recupéralos ya»): la
 * posición solo se pide desde el 25-oct-2026 y la traída automática mira 7 días
 * atrás, así que lo de julio a primeros de octubre se quedó con su fila de
 * detalle (las zonas) pero SIN streams. intervals.icu dejará de servir lo que
 * le llega de Garmin: hay que traerlo mientras lo sirva.
 *
 * LAS MISMAS PIEZAS QUE LA APP: `pedirDetalleIcu` (lib/intervals/detalle.ts,
 * las dos llamadas de su API y el compactador común) y `esEnInterior`
 * (lib/actividades/detalle-queries.ts). Aquí solo hay la lista de candidatas,
 * el ritmo (en serie, con pausa, y espera en un 429) y el guardado.
 *
 * QUÉ ESCRIBE: solo `intervals_activity_details` (`streams`, y `laps` si no
 * las había). SOLO RELLENA: una fila sin streams los recibe; una con streams
 * sin posición se cambia solo si lo nuevo trae posición y TODAS las series que
 * ya tenía (igual de largas o más). Nunca pisa streams con algo más vacío. No
 * toca `intervals_activities` (el `max_watts` que la app saca de los streams no
 * se escribe aquí) ni escribe nada en intervals.icu (solo GET).
 *
 * Credenciales (del entorno, nunca se imprimen): `INTERVALS_ICU_API_KEY` (la
 * clave del entrenador: vale para quien le haya aceptado como coach allí y, en
 * Settings → Apps, deje leer a las apps de su entrenador; si no, 403) y
 * `SUPABASE_SERVICE_ROLE_KEY`, como los demás `scripts/rellenar-*`.
 *
 * USO (por defecto NO escribe: pide a intervals.icu y enseña lo que guardaría):
 *   npx dotenvx run -f .env.local --quiet -- npx tsx \
 *     --tsconfig scripts/eval/tsconfig.v2.json scripts/rellenar-gps-icu.ts \
 *     [--athlete=<uuid>] [--limite=<n>] [--pausa-ms=1500]
 *   ... --apply --backup=<ruta.json>
 *   ... --deshacer=<ruta.json>
 *
 * DESHACER: la copia (`--backup`) apunta, de cada fila tocada, si antes no
 * tenía streams ni vueltas; `--deshacer=<copia>` las vuelve a dejar a null
 * (las que ya tenían streams no se pueden deshacer y la copia lo dice).
 */
import { readFileSync, writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { esEnInterior } from "@/lib/actividades/detalle-queries";
import type { StreamsCompactos } from "@/lib/actividades/streams";
import { pedirDetalleIcu } from "@/lib/intervals/detalle";

type SC = SupabaseClient<Database>;

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const ATLETA = arg("athlete");
const BACKUP = arg("backup");
const DESHACER = arg("deshacer");
const LIMITE = Number(arg("limite") ?? "0") || 0;
const PAUSA_MS = Number(arg("pausa-ms") ?? "1500") || 1500;
const POR_CONSULTA = 100;
/** Tras tantos 403 seguidos de un atleta, se deja de pedir lo suyo (no nos deja leer). */
const TOPE_403_SEGUIDOS = 3;
const REINTENTOS_429 = 4;

/** Nado en piscina: sin posición por definición (no es «interior» para `esEnInterior`). */
const SIN_GPS_POR_TIPO = new Set(["Swim"]);

interface Candidata {
  id: string;
  athleteId: string;
  tipo: string;
  dia: string;
  teniaStreams: boolean;
  teniaVueltas: boolean;
}

interface Copia {
  id: string;
  teniaStreams: boolean;
  teniaVueltas: boolean;
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

function cliente(): SC {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/** Las actividades al aire libre guardadas cuyo detalle no tiene posición. */
async function candidatas(sb: SC): Promise<Candidata[]> {
  const acts: Array<{ id: string; athlete_id: string; type: string | null; trainer: boolean | null; start_date_local: string }> = [];
  for (let desde = 0; ; desde += 1000) {
    let q = sb.from("intervals_activities").select("id, athlete_id, type, trainer, start_date_local").order("id").range(desde, desde + 999);
    if (ATLETA) q = q.eq("athlete_id", ATLETA);
    const { data, error } = await q;
    if (error) throw new Error(`actividades: ${error.message}`);
    acts.push(...((data ?? []) as typeof acts));
    if ((data ?? []).length < 1000) break;
  }
  const fuera = acts.filter((a) => !esEnInterior({ trainer: a.trainer, sport_type: a.type }) && !SIN_GPS_POR_TIPO.has(a.type ?? ""));

  // Del detalle solo se lee SI hay cada cosa (los streams enteros pesan MB).
  const estado = new Map<string, { lat: boolean; streams: boolean; vueltas: boolean }>();
  for (let i = 0; i < fuera.length; i += POR_CONSULTA) {
    const { data, error } = await sb
      .from("intervals_activity_details")
      .select("activity_id, lat0:streams->lat->0, cubo:streams->bucket_s, vuelta0:laps->0")
      .in("activity_id", fuera.slice(i, i + POR_CONSULTA).map((a) => a.id));
    if (error) throw new Error(`detalle: ${error.message}`);
    for (const d of (data ?? []) as unknown as Array<{ activity_id: string; lat0: unknown; cubo: unknown; vuelta0: unknown }>) {
      estado.set(d.activity_id, { lat: d.lat0 != null, streams: d.cubo != null, vueltas: d.vuelta0 != null });
    }
  }
  return fuera
    .filter((a) => !estado.get(a.id)?.lat)
    .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local))
    .map((a) => ({
      id: a.id,
      athleteId: a.athlete_id,
      tipo: a.type ?? "?",
      dia: a.start_date_local.slice(0, 10),
      teniaStreams: estado.get(a.id)?.streams ?? false,
      teniaVueltas: estado.get(a.id)?.vueltas ?? false,
    }));
}

/** Lo último que respondió su API a cada una de las dos llamadas de una actividad. */
interface Respuestas {
  streams?: number;
  intervals?: number;
  /** Los tipos de serie que devolvió (para decir «el fichero no trae GPS»). */
  tipos?: string[];
}

/** `fetch` que apunta el estado de cada respuesta y, en un 429, espera y repite. */
function fetchConRitmo(apunte: Respuestas): typeof fetch {
  return async (url, init) => {
    const ruta = String(url);
    const cual = ruta.includes("/streams") ? "streams" : "intervals";
    for (let intento = 0; ; intento++) {
      const r = await fetch(url, init);
      apunte[cual] = r.status;
      if (cual === "streams" && r.ok) {
        const cuerpo: unknown = await r.clone().json().catch(() => null);
        apunte.tipos = Array.isArray(cuerpo) ? cuerpo.map((s) => String((s as { type?: unknown })?.type)) : [];
      }
      if (r.status !== 429 || intento >= REINTENTOS_429) return r;
      const pedido = Number(r.headers.get("Retry-After"));
      const espera = Math.min(Number.isFinite(pedido) && pedido > 0 ? pedido : 30 * 2 ** intento, 600);
      console.log(`    429 de intervals.icu: espero ${espera} s (intento ${intento + 1} de ${REINTENTOS_429})`);
      await dormir(espera * 1000);
    }
  };
}

/** Puntos con posición de verdad (ni nulos ni el 0,0 de «sin señal»). */
function puntosConPosicion(s: StreamsCompactos | null): number {
  if (!s?.lat || !s.lng) return 0;
  let n = 0;
  for (let i = 0; i < s.lat.length; i++) {
    const la = s.lat[i];
    const lo = s.lng[i];
    if (Number.isFinite(la) && Number.isFinite(lo) && !(la === 0 && lo === 0)) n++;
  }
  return n;
}

/** ¿Lo nuevo trae TODAS las series que ya había, igual de largas o más? */
async function esSuperconjunto(sb: SC, id: string, nuevo: StreamsCompactos): Promise<boolean> {
  const { data, error } = await sb.from("intervals_activity_details").select("streams").eq("activity_id", id).maybeSingle();
  if (error || !data?.streams || typeof data.streams !== "object" || Array.isArray(data.streams)) return false;
  const nuevas = nuevo as unknown as Record<string, unknown>;
  return Object.entries(data.streams as Record<string, unknown>).every(([k, v]) => {
    if (!Array.isArray(v)) return true;
    const n = nuevas[k];
    return Array.isArray(n) && n.length >= v.length;
  });
}

function motivoSinStreams(r: Respuestas, mensaje: string | null): string {
  if (r.streams === 403) return "403: el atleta no deja leer sus datos a las apps de su entrenador (Settings → Apps) o no le ha aceptado";
  if (r.streams === 401) return "401: intervals.icu rechaza la clave del entrenador";
  if (r.streams === 404) return "404: esa actividad ya no está en intervals.icu";
  if (r.streams === 429) return "429: límite de peticiones (agotados los reintentos)";
  if (r.streams === 200) return `200 sin series de tiempo (tipos: ${r.tipos?.join(",") || "ninguno"}): intervals.icu no guarda el fichero`;
  return `sin respuesta útil (${r.streams ?? "red"})${mensaje ? `: ${mensaje.slice(0, 120)}` : ""}`;
}

async function deshacer(sb: SC, ruta: string) {
  const copia = JSON.parse(readFileSync(ruta, "utf8")) as Copia[];
  let n = 0;
  for (const c of copia) {
    if (c.teniaStreams) {
      console.log(`  ${c.id}: ya tenía streams antes; no se deshace`);
      continue;
    }
    const cambio: Database["public"]["Tables"]["intervals_activity_details"]["Update"] = { streams: null, updated_at: new Date().toISOString() };
    if (!c.teniaVueltas) cambio.laps = null;
    const { data, error } = await sb.from("intervals_activity_details").update(cambio).eq("activity_id", c.id).select("activity_id");
    if (error) throw new Error(`deshaciendo ${c.id}: ${error.message}`);
    n += data?.length ?? 0;
  }
  console.log(`Deshecho: ${n} de ${copia.length} filas devueltas a sin streams.`);
}

async function main() {
  const sb = cliente();
  if (DESHACER) return deshacer(sb, DESHACER);
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");

  const clave = process.env.INTERVALS_ICU_API_KEY?.trim();
  if (!clave) throw new Error("Falta INTERVALS_ICU_API_KEY");

  let lista = await candidatas(sb);
  const porMes = new Map<string, number>();
  for (const c of lista) porMes.set(c.dia.slice(0, 7), (porMes.get(c.dia.slice(0, 7)) ?? 0) + 1);
  console.log(`Candidatas (aire libre sin posición): ${lista.length} de ${new Set(lista.map((c) => c.athleteId)).size} atleta(s)`);
  console.log(`  por mes: ${[...porMes].map(([m, n]) => `${m} ${n}`).join(" · ") || "—"}`);
  if (LIMITE > 0) lista = lista.slice(0, LIMITE);
  console.log(`${APPLY ? "ESCRIBIENDO" : "EN SECO"}: ${lista.length} actividades, en serie, pausa ${PAUSA_MS} ms\n`);

  const copia: Copia[] = [];
  const cuenta = { conPosicion: 0, sinGps: 0, sinStreams: 0, saltadas: 0, noSuperconjunto: 0, escritas: 0 };
  const sinDar: string[] = [];
  const seguidos403 = new Map<string, number>();

  for (const [i, c] of lista.entries()) {
    const etiqueta = `${String(i + 1).padStart(3)}/${lista.length} ${c.dia} ${c.tipo.padEnd(13)} ${c.id}`;
    if ((seguidos403.get(c.athleteId) ?? 0) >= TOPE_403_SEGUIDOS) {
      cuenta.saltadas++;
      sinDar.push(`${c.dia} ${c.tipo} ${c.id}: no pedida (403 repetido de su atleta)`);
      console.log(`${etiqueta}  — no pedida (403 repetido)`);
      continue;
    }

    const apunte: Respuestas = {};
    const d = await pedirDetalleIcu({ icuActivityId: c.id, credential: { kind: "coach-key", apiKey: clave }, fetchImpl: fetchConRitmo(apunte) });
    seguidos403.set(c.athleteId, apunte.streams === 403 ? (seguidos403.get(c.athleteId) ?? 0) + 1 : 0);

    const streams = d.ok ? d.streams : null;
    const vueltas = d.ok ? d.vueltas : null;
    const puntos = puntosConPosicion(streams);

    if (!streams) {
      cuenta.sinStreams++;
      const motivo = motivoSinStreams(apunte, d.ok ? null : d.mensaje);
      sinDar.push(`${c.dia} ${c.tipo} ${c.id}: ${motivo}`);
      console.log(`${etiqueta}  ✗ ${motivo}`);
    } else {
      if (puntos > 0) cuenta.conPosicion++;
      else {
        cuenta.sinGps++;
        sinDar.push(`${c.dia} ${c.tipo} ${c.id}: el fichero no trae GPS (series: ${apunte.tipos?.join(",") || "?"})`);
      }
      const series = Object.keys(streams).filter((k) => k !== "bucket_s" && k !== "sampled_at_s");
      console.log(`${etiqueta}  ${puntos > 0 ? "✓" : "·"} ${streams.sampled_at_s.length} s · posición ${puntos} · ${series.join(",")}${vueltas ? ` · ${vueltas.length} vueltas` : ""}`);

      // Una fila que ya tenía streams solo se cambia por algo que trae posición y todo lo que tenía.
      const seGuarda = !c.teniaStreams || (puntos > 0 && (await esSuperconjunto(sb, c.id, streams)));
      if (!seGuarda) {
        cuenta.noSuperconjunto++;
        console.log(`      no se guarda: ya tenía streams y lo nuevo no los contiene enteros con posición`);
      } else if (APPLY) {
        const cambio: Database["public"]["Tables"]["intervals_activity_details"]["Update"] = {
          streams: streams as unknown as Json,
          updated_at: new Date().toISOString(),
        };
        if (!c.teniaVueltas && vueltas) cambio.laps = vueltas as unknown as Json;
        let q = sb.from("intervals_activity_details").update(cambio).eq("activity_id", c.id);
        if (!c.teniaStreams) q = q.is("streams", null);
        const { data, error } = await q.select("activity_id");
        if (error) throw new Error(`guardando ${c.id}: ${error.message}`);
        if ((data?.length ?? 0) > 0) {
          cuenta.escritas++;
          copia.push({ id: c.id, teniaStreams: c.teniaStreams, teniaVueltas: c.teniaVueltas });
          // La copia, tras cada fila: si esto se corta a medias, lo escrito sigue apuntado.
          writeFileSync(BACKUP!, JSON.stringify(copia, null, 2));
        } else {
          console.log(`      no escrita: alguien le puso streams entretanto`);
        }
      }
    }
    await dormir(PAUSA_MS);
  }

  console.log(`\nPedidas: ${lista.length - cuenta.saltadas}`);
  console.log(`  con posición:            ${cuenta.conPosicion}`);
  console.log(`  streams pero sin GPS:    ${cuenta.sinGps}`);
  console.log(`  sin streams:             ${cuenta.sinStreams}`);
  console.log(`  no pedidas (403):        ${cuenta.saltadas}`);
  if (cuenta.noSuperconjunto) console.log(`  no guardadas (no era superconjunto): ${cuenta.noSuperconjunto}`);
  if (sinDar.length) console.log(`\nLo que intervals.icu no ha dado con posición:\n${sinDar.map((l) => `  ${l}`).join("\n")}`);
  if (!APPLY) {
    console.log("\nEn seco: no se ha escrito nada. Para escribir: --apply --backup=<ruta.json>");
    return;
  }
  console.log(`\nEscritas: ${cuenta.escritas}. Copia para deshacer: ${BACKUP} (${copia.length} filas).`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
