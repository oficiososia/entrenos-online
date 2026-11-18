/**
 * scripts/rellenar-trazas.ts — CALCULA la traza resumida (`actividad_trazas`,
 * migración 20261118110000) de las actividades de intervals.icu YA guardadas
 * que tienen posición en sus series y aún no tienen traza.
 *
 * Por qué (18-nov-2026, «Mis rutas» fase 2, etapa F0): desde hoy la traza se
 * guarda al traer el detalle de cada actividad, pero las que ya estaban
 * (172 de 182 con posición) no la ganan solas, y una pantalla NO la calcula al
 * abrirse (leer no escribe). Este script las pone al día una vez.
 *
 * LA MISMA PIEZA QUE LA APP: `trazaParaGuardar`
 * (lib/actividades/traza-resumida.ts), que decide si la actividad tiene
 * recorrido (ni rodillo, ni mundo virtual, ni GPS quieto) y arma su fila. Aquí
 * solo hay la lista de candidatas, la lectura de sus series (de UNA en una:
 * pesan ~60-100 KB) y el guardado.
 *
 * NO LLAMA A intervals.icu: todo sale de `intervals_activity_details.streams`.
 *
 * QUÉ ESCRIBE: solo `actividad_trazas`, y solo AÑADE (`insert`): una actividad
 * que ya tiene traza no se toca, salvo con `--rehacer` (para cuando cambie
 * `TRAZA_RESUMIDA`), que la sustituye y lo apunta en la copia.
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como los demás `scripts/rellenar-*`.
 *
 * USO (por defecto NO escribe: lee, calcula y enseña lo que guardaría, con sus
 * tamaños — es además la medida sobre salidas REALES que la cabecera de
 * `traza-resumida.ts` solo tiene sobre una inventada):
 *   npm run trazas:rellenar -- [--athlete=<uuid>] [--limite=<n>]
 *   npm run trazas:rellenar -- --apply --backup=<ruta.json>
 *   npm run trazas:rellenar -- --apply --backup=<ruta.json> --rehacer
 *   npm run trazas:rellenar -- --deshacer=<ruta.json>
 *
 * DESHACER: la copia (`--backup`) apunta cada fila escrita y si era nueva;
 * `--deshacer=<copia>` BORRA las que este script creó. Las que sustituyó con
 * `--rehacer` no se pueden deshacer (no se guarda la anterior: se recalcula de
 * las mismas series) y la copia lo dice.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { serieDeStreams } from "@/lib/actividades/serie";
import type { StreamsCompactos } from "@/lib/actividades/streams";
import { esAlAireLibre, trazaParaGuardar } from "@/lib/actividades/traza-resumida";
import { decodificarPolilinea } from "@/lib/actividades/traza";

type SC = SupabaseClient<Database>;

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const REHACER = process.argv.includes("--rehacer");
const ATLETA = arg("athlete");
const BACKUP = arg("backup");
const DESHACER = arg("deshacer");
const LIMITE = Number(arg("limite") ?? "0") || 0;
const POR_CONSULTA = 100;

interface Candidata {
  id: string;
  athleteId: string;
  tipo: string | null;
  rodillo: boolean | null;
  dia: string;
  teniaTraza: boolean;
}

interface Copia {
  id: string;
  /** `true`: la creó este script (se puede borrar). `false`: ya existía y se sustituyó. */
  nueva: boolean;
}

function cliente(): SC {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/**
 * Las actividades al aire libre cuyas series TRAEN la posición (y, sin
 * `--rehacer`, que no tienen traza). Se mira que la serie `lat` exista, NO su
 * primer valor: el reloj tarda en coger señal y las primeras muestras de una
 * salida con GPS suelen venir vacías (18-nov-2026: mirando `lat->0` se quedaron
 * fuera 9 de 172). Si de verdad hay recorrido lo decide luego `trazaParaGuardar`,
 * con la serie entera.
 */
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
  const fuera = acts.filter((a) => esAlAireLibre({ tipo: a.type, rodillo: a.trainer }));

  // Del detalle solo se lee SI trae la serie de posición (los streams enteros pesan MB); y de las trazas, cuáles hay.
  const conPosicion = new Set<string>();
  const conTraza = new Set<string>();
  for (let i = 0; i < fuera.length; i += POR_CONSULTA) {
    const ids = fuera.slice(i, i + POR_CONSULTA).map((a) => a.id);
    const [d, t] = await Promise.all([
      sb.from("intervals_activity_details").select("activity_id").in("activity_id", ids).not("streams->lat", "is", null),
      sb.from("actividad_trazas").select("actividad_id").in("actividad_id", ids),
    ]);
    if (d.error) throw new Error(`detalle: ${d.error.message}`);
    if (t.error) throw new Error(`trazas: ${t.error.message}${t.error.code === "PGRST205" ? " (¿falta aplicar la migración 20261118110000?)" : ""}`);
    for (const f of d.data ?? []) conPosicion.add(f.activity_id);
    for (const f of t.data ?? []) conTraza.add(f.actividad_id);
  }
  return fuera
    .filter((a) => conPosicion.has(a.id) && (REHACER || !conTraza.has(a.id)))
    .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local))
    .map((a) => ({
      id: a.id,
      athleteId: a.athlete_id,
      tipo: a.type,
      rodillo: a.trainer,
      dia: a.start_date_local.slice(0, 10),
      teniaTraza: conTraza.has(a.id),
    }));
}

async function deshacer(sb: SC, ruta: string) {
  const copia = JSON.parse(readFileSync(ruta, "utf8")) as Copia[];
  const nuevas = copia.filter((c) => c.nueva).map((c) => c.id);
  for (const c of copia) if (!c.nueva) console.log(`  ${c.id}: ya tenía traza y se sustituyó; no se deshace`);
  let n = 0;
  for (let i = 0; i < nuevas.length; i += POR_CONSULTA) {
    const { data, error } = await sb.from("actividad_trazas").delete().in("actividad_id", nuevas.slice(i, i + POR_CONSULTA)).select("actividad_id");
    if (error) throw new Error(`deshaciendo: ${error.message}`);
    n += data?.length ?? 0;
  }
  console.log(`Deshecho: ${n} de ${copia.length} trazas borradas.`);
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

async function main() {
  const sb = cliente();
  if (DESHACER) return deshacer(sb, DESHACER);
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");

  let lista = await candidatas(sb);
  const porMes = new Map<string, number>();
  for (const c of lista) porMes.set(c.dia.slice(0, 7), (porMes.get(c.dia.slice(0, 7)) ?? 0) + 1);
  console.log(`Candidatas (aire libre, con posición${REHACER ? "" : ", sin traza"}): ${lista.length} de ${new Set(lista.map((c) => c.athleteId)).size} atleta(s)`);
  console.log(`  por mes: ${[...porMes].map(([m, n]) => `${m} ${n}`).join(" · ") || "—"}`);
  if (LIMITE > 0) lista = lista.slice(0, LIMITE);
  console.log(`${APPLY ? "ESCRIBIENDO" : "EN SECO"}: ${lista.length} actividades\n`);

  const copia: Copia[] = [];
  const cuenta = { conTraza: 0, sinRecorrido: 0, escritas: 0, yaEstaba: 0, vertices: 0, bytes: 0, bytesDePolilinea: 0, muestras: 0 };

  for (const [i, c] of lista.entries()) {
    const etiqueta = `${String(i + 1).padStart(3)}/${lista.length} ${c.dia} ${(c.tipo ?? "?").padEnd(13)} ${c.id}`;
    const { data, error } = await sb.from("intervals_activity_details").select("streams").eq("activity_id", c.id).maybeSingle();
    if (error) throw new Error(`leyendo ${c.id}: ${error.message}`);
    const streams = (data?.streams ?? null) as unknown as StreamsCompactos | null;
    const fila = trazaParaGuardar({ actividadId: c.id, athleteId: c.athleteId, tipo: c.tipo, rodillo: c.rodillo, serie: serieDeStreams(streams) });
    if (!fila) {
      cuenta.sinRecorrido++;
      console.log(`${etiqueta}  · sin recorrido (GPS quieto o sin puntos válidos)`);
      continue;
    }
    const vertices = decodificarPolilinea(fila.polilinea).length;
    const bytes = JSON.stringify(fila).length;
    cuenta.conTraza++;
    cuenta.vertices += vertices;
    cuenta.bytes += bytes;
    cuenta.bytesDePolilinea += fila.polilinea.length;
    cuenta.muestras += streams?.sampled_at_s?.length ?? 0;
    console.log(`${etiqueta}  ✓ ${streams?.sampled_at_s?.length ?? 0} muestras → ${vertices} vértices · ${kb(bytes)} · canales ${Object.keys(fila.canales).join(",")}`);

    if (!APPLY) continue;
    const guardada = { ...fila, canales: fila.canales as unknown as Json };
    const r = c.teniaTraza
      ? await sb.from("actividad_trazas").update(guardada).eq("actividad_id", c.id).select("actividad_id")
      : await sb.from("actividad_trazas").insert(guardada).select("actividad_id");
    if (r.error) {
      // Alguien la guardó entretanto (la app, al traer su detalle): la suya vale.
      if (r.error.code === "23505") {
        cuenta.yaEstaba++;
        console.log(`      no escrita: ya tenía traza`);
        continue;
      }
      throw new Error(`guardando ${c.id}: ${r.error.message}`);
    }
    if ((r.data?.length ?? 0) > 0) {
      cuenta.escritas++;
      copia.push({ id: c.id, nueva: !c.teniaTraza });
      // La copia, tras cada fila: si esto se corta a medias, lo escrito sigue apuntado.
      writeFileSync(BACKUP!, JSON.stringify(copia, null, 2));
    }
  }

  const n = Math.max(1, cuenta.conTraza);
  console.log(`\nLeídas: ${lista.length}`);
  console.log(`  con traza:      ${cuenta.conTraza}`);
  console.log(`  sin recorrido:  ${cuenta.sinRecorrido}`);
  console.log(`  de media:       ${Math.round(cuenta.muestras / n)} muestras → ${Math.round(cuenta.vertices / n)} vértices · ${kb(cuenta.bytes / n)} por traza (${kb(cuenta.bytesDePolilinea / n)} la polilínea)`);
  console.log(`  en total:       ${kb(cuenta.bytes)} (${kb(cuenta.bytesDePolilinea)} de polilíneas: lo que lee el mapa antes de aligerarlas)`);
  if (!APPLY) {
    console.log("\nEn seco: no se ha escrito nada. Para escribir: --apply --backup=<ruta.json>");
    return;
  }
  if (cuenta.yaEstaba) console.log(`  ya tenían traza: ${cuenta.yaEstaba}`);
  console.log(`\nEscritas: ${cuenta.escritas}. Copia para deshacer: ${BACKUP} (${copia.length} filas).`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
