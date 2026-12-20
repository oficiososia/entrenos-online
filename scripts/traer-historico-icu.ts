/**
 * scripts/traer-historico-icu.ts — TRAE de intervals.icu el HISTÓRICO de cada
 * atleta (lo anterior a su primera traída), con el detalle y la TRAZA de las
 * salidas al aire libre, para que «Mis rutas» enseñe TODAS sus salidas.
 *
 * Por qué (20-dic-2026, «que todos los GPX se estén cargando»): la traída de
 * siempre mira 7 días (cron) o 90 (botón «Traer», tope 400) desde hoy; lo de
 * antes de la primera traída de cada atleta no entró nunca. En la base, el
 * 20-dic: 268 actividades de intervals.icu, desde el 27-jul la más antigua;
 * TODAS las que tienen GPS ya tienen traza (251); las 17 sin traza son rodillo,
 * mundos virtuales o natación. Lo que falta es lo anterior. Las cuentas puras
 * (ventanas, parada, estado) están en `lib/intervals/historico.ts`.
 *
 * LAS MISMAS PIEZAS QUE LA APP: `fetchIcuActivities` (la lista de una
 * ventana), `esDeStrava` (lo de Strava NO se guarda, como en la traída de
 * siempre), `guardarActividadesIcu` (la fila y sus zonas), `traerDetalleIcu`
 * (streams, vueltas, `max_watts` y la traza) y `backfillTssForAthlete` (la
 * carga nuestra de las nuevas, sin `forceAll`: no toca la de las que ya había).
 *
 * RITMO Y LÍMITES: en serie, con pausa (`--pausa-ms`, 1500 por defecto) tras
 * cada petición y espera en un 429 (su `Retry-After` o 30 s, 60 s…, cuatro
 * veces). Una lista por ventana de 30 días (`--ventana-dias`) y 2 peticiones
 * por salida al aire libre nueva. Un fallo (un 403: el atleta no deja leer a las apps
 * de su entrenador) deja a ese atleta para la próxima pasada.
 *
 * REANUDABLE: `--estado=<ruta.json>` guarda, tras cada ventana, por dónde va
 * cada atleta y qué ha creado. Relanzar con el mismo `--estado` sigue donde
 * iba; un atleta acabado (12 ventanas vacías seguidas, ~1 año, o `--hasta`) no
 * se vuelve a pedir. `--max-ventanas=<n>` corta la pasada tras n ventanas en
 * total (para ir por tandas).
 *
 * QUÉ ESCRIBE (solo con `--apply`): filas NUEVAS en `intervals_activities` (las
 * que ya están no se tocan), su detalle, su traza y su carga. Nada en
 * intervals.icu (solo GET).
 *
 * Credenciales (del entorno, nunca se imprimen): `INTERVALS_ICU_API_KEY` (la del
 * entrenador), `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * EN SECO EL 20-DIC (61 listas, ningún 429, ~2 min): 7a2f… tiene en intervals.icu
 * 323 actividades anteriores al 27-jul (de oct-2025 en adelante), 303 al aire
 * libre; 7cb8… 50 anteriores, TODAS de Strava (no se guardan); los otros dos,
 * nada anterior. Con `--apply`: ~303 × 2 peticiones con pausa ≈ 20 min.
 *
 * USO (por defecto NO escribe: pide las listas y cuenta lo que entraría; se
 * lanza desde la carpeta con `.env.local`, `tsx` lee el fichero sin imprimirlo):
 *   npm run icu:historico -- --estado=historico-seco.json [--athlete=<uuid>] [--hasta=2024-01-01]
 *   npm run icu:historico -- --apply --estado=historico.json [--max-ventanas=24]
 *   npm run icu:historico -- --deshacer=historico.json
 *
 * DESHACER: borra lo que la traída creó (apuntado en `creadas` del estado): sus
 * trazas y sus filas de `intervals_activities` (el detalle y las mini gráficas
 * se van en cascada). Lo que ya estaba antes no se toca.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { esEnInterior } from "@/lib/actividades/detalle-queries";
import { backfillTssForAthlete } from "@/lib/actividades/metrics-backfill";
import { fetchIcuActivities } from "@/lib/intervals/activities";
import { traerDetalleIcu } from "@/lib/intervals/detalle";
import {
  estadoInicial,
  leerEstado,
  siguienteVentana,
  trasLaVentana,
  VENTANA_DIAS,
  type EstadoDelAtleta,
  type EstadoDelHistorico,
} from "@/lib/intervals/historico";
import { guardarActividadesIcu } from "@/lib/intervals/store";
import { esDeStrava } from "@/lib/intervals/traer-actividades";

type SC = SupabaseClient<Database>;

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const ATLETA = arg("athlete");
const ESTADO = arg("estado");
const DESHACER = arg("deshacer");
const HASTA = arg("hasta") ?? null;
const DIAS = Number(arg("ventana-dias") ?? VENTANA_DIAS) || VENTANA_DIAS;
const PAUSA_MS = Number(arg("pausa-ms") ?? "1500") || 1500;
const MAX_VENTANAS = Number(arg("max-ventanas") ?? "0") || 0;
const REINTENTOS_429 = 4;
/** Nado en piscina: sin posición por definición. */
const SIN_GPS_POR_TIPO = new Set(["Swim"]);

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

function cliente(): SC {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/** `fetch` que apunta el último estado y, en un 429, espera y repite. */
function fetchConRitmo(apunte: { status?: number }): typeof fetch {
  return async (url, init) => {
    for (let intento = 0; ; intento++) {
      const r = await fetch(url, init);
      apunte.status = r.status;
      if (r.status !== 429 || intento >= REINTENTOS_429) return r;
      const pedido = Number(r.headers.get("Retry-After"));
      const espera = Math.min(Number.isFinite(pedido) && pedido > 0 ? pedido : 30 * 2 ** intento, 600);
      console.log(`    429 de intervals.icu: espero ${espera} s (intento ${intento + 1} de ${REINTENTOS_429})`);
      await dormir(espera * 1000);
    }
  };
}

const alAireLibre = (f: { type: string | null; trainer: boolean | null }) =>
  !esEnInterior({ trainer: f.trainer, sport_type: f.type }) && !SIN_GPS_POR_TIPO.has(f.type ?? "");

async function atletasVinculados(sb: SC): Promise<Array<{ id: string; icu: string }>> {
  let q = sb.from("athletes").select("id, intervals_icu_athlete_id").not("intervals_icu_athlete_id", "is", null);
  if (ATLETA) q = q.eq("id", ATLETA);
  const { data, error } = await q;
  if (error) throw new Error(`atletas: ${error.message}`);
  return (data ?? []).map((a) => ({ id: a.id, icu: String(a.intervals_icu_athlete_id) }));
}

async function masAntigua(sb: SC, athleteId: string): Promise<string | null> {
  const { data, error } = await sb
    .from("intervals_activities")
    .select("start_date_local")
    .eq("athlete_id", athleteId)
    .order("start_date_local", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`más antigua: ${error.message}`);
  return data?.start_date_local ?? null;
}

async function idsQueYaEstan(sb: SC, ids: string[]): Promise<Set<string>> {
  const ya = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from("intervals_activities").select("id").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`ya están: ${error.message}`);
    for (const r of data ?? []) ya.add(r.id);
  }
  return ya;
}

function guardarEstado(e: EstadoDelHistorico) {
  if (ESTADO) writeFileSync(ESTADO, JSON.stringify(e, null, 2));
}

async function deshacer(sb: SC, ruta: string) {
  const estado = leerEstado(readFileSync(ruta, "utf8"));
  if (!estado) throw new Error(`${ruta}: no es un estado de esta traída`);
  if (estado.enSeco) return console.log("Ese estado es de una pasada en seco: no escribió nada.");
  let trazas = 0;
  let filas = 0;
  for (const [athleteId, a] of Object.entries(estado.atletas)) {
    for (let i = 0; i < a.creadas.length; i += 200) {
      const tanda = a.creadas.slice(i, i + 200);
      const t = await sb.from("actividad_trazas").delete().in("actividad_id", tanda).select("actividad_id");
      if (t.error) throw new Error(`trazas de ${athleteId}: ${t.error.message}`);
      trazas += t.data?.length ?? 0;
      const f = await sb.from("intervals_activities").delete().eq("athlete_id", athleteId).in("id", tanda).select("id");
      if (f.error) throw new Error(`actividades de ${athleteId}: ${f.error.message}`);
      filas += f.data?.length ?? 0;
    }
  }
  console.log(`Deshecho: ${filas} actividades y ${trazas} trazas borradas (con su detalle en cascada).`);
  console.log("La carga (CTL/ATL) se recalcula sola en la próxima traída; si no, «Recalcular TSS» del atleta.");
}

async function main() {
  const sb = cliente();
  if (DESHACER) return deshacer(sb, DESHACER);
  if (APPLY && !ESTADO) throw new Error("--apply exige --estado=<ruta.json> (para reanudar y para deshacer)");

  const clave = process.env.INTERVALS_ICU_API_KEY?.trim();
  if (!clave) throw new Error("Falta INTERVALS_ICU_API_KEY");
  const credential = { kind: "coach-key" as const, apiKey: clave };

  const previo = ESTADO && existsSync(ESTADO) ? leerEstado(readFileSync(ESTADO, "utf8")) : null;
  if (ESTADO && existsSync(ESTADO) && !previo) throw new Error(`${ESTADO}: existe pero no es un estado de esta traída`);
  if (previo && previo.enSeco === APPLY) {
    throw new Error(`${ESTADO} es de una pasada ${previo.enSeco ? "en seco" : "que escribe"}: usa otro --estado para ${APPLY ? "--apply" : "en seco"}`);
  }
  const estado: EstadoDelHistorico = previo ?? { version: 1, enSeco: !APPLY, atletas: {} };
  const hoy = new Date();

  const atletas = await atletasVinculados(sb);
  console.log(`${APPLY ? "ESCRIBIENDO" : "EN SECO"}: ${atletas.length} atleta(s) vinculados · ventanas de ${DIAS} días · pausa ${PAUSA_MS} ms${HASTA ? ` · hasta ${HASTA}` : ""}\n`);

  let ventanasDeLaPasada = 0;
  for (const atleta of atletas) {
    let e: EstadoDelAtleta = estado.atletas[atleta.id] ?? estadoInicial(await masAntigua(sb, atleta.id), hoy);
    estado.atletas[atleta.id] = e;
    const desdeAntes = e.frontera;
    console.log(`Atleta ${atleta.id}: desde ${e.frontera} hacia atrás${e.acabado ? " (ya acabado)" : ""}`);
    let masViejaNueva: string | null = null;

    for (;;) {
      if (MAX_VENTANAS > 0 && ventanasDeLaPasada >= MAX_VENTANAS) break;
      const v = siguienteVentana(e, { dias: DIAS, hasta: HASTA });
      if (!v) {
        e = { ...e, acabado: true };
        break;
      }
      const apunte: { status?: number } = {};
      const lista = await fetchIcuActivities({
        icuAthleteId: atleta.icu,
        athleteId: atleta.id,
        credential,
        oldest: v.oldest,
        newest: v.newest,
        fetchImpl: fetchConRitmo(apunte),
      });
      ventanasDeLaPasada++;
      await dormir(PAUSA_MS);
      if (!lista.ok) {
        // Cualquier fallo deja al atleta para la próxima pasada (su frontera no se mueve).
        const porque = apunte.status === 403 ? "403: no deja leer sus datos a las apps de su entrenador (Settings → Apps)" : (lista.message ?? lista.reason);
        console.log(`  ${v.oldest} → ${v.newest}: ✗ ${porque}; se reintentará en la próxima pasada`);
        break;
      }

      const propias = lista.data.filter((t) => !esDeStrava(t));
      const ya = await idsQueYaEstan(sb, propias.map((t) => t.fila.id));
      const nuevas = propias.filter((t) => !ya.has(t.fila.id));
      const nuevasFuera = nuevas.filter((t) => alAireLibre(t.fila));
      const c = e.cuentas;
      c.deStrava += lista.data.length - propias.length;
      c.yaEstaban += ya.size;
      c.nuevas += nuevas.length;
      c.nuevasAlAireLibre += nuevasFuera.length;

      if (APPLY && nuevas.length > 0) {
        const g = await guardarActividadesIcu(sb, nuevas);
        if (!g.ok) throw new Error(`guardando ${v.oldest} → ${v.newest}: ${g.message}`);
        e.creadas.push(...nuevas.map((t) => t.fila.id));
        for (const t of nuevas) if (!masViejaNueva || t.fila.start_date_local < masViejaNueva) masViejaNueva = t.fila.start_date_local;
        guardarEstado(estado); // lo creado, apuntado antes de seguir: si se corta aquí, se puede deshacer
        for (const t of nuevasFuera) {
          const d = await traerDetalleIcu({ supabase: sb, icuActivityId: t.fila.id, credential, fetchImpl: fetchConRitmo(apunte) });
          if (d.ok && d.streams) {
            const { data } = await sb.from("actividad_trazas").select("actividad_id").eq("actividad_id", t.fila.id).maybeSingle();
            if (data) c.conTraza++;
          } else c.sinStreams++;
          await dormir(PAUSA_MS);
        }
      }

      e = trasLaVentana(e, v, lista.data.length);
      estado.atletas[atleta.id] = e;
      guardarEstado(estado);
      console.log(
        `  ${v.oldest} → ${v.newest}: ${lista.data.length} en intervals.icu` +
          (lista.data.length ? ` · ${nuevas.length} nuevas (${nuevasFuera.length} al aire libre) · ${ya.size} ya estaban · ${lista.data.length - propias.length} de Strava` : ""),
      );
    }

    estado.atletas[atleta.id] = e;
    guardarEstado(estado);
    if (APPLY && masViejaNueva) {
      const r = await backfillTssForAthlete(sb, atleta.id, { desde: masViejaNueva.slice(0, 10) });
      console.log(`  carga nuestra de las nuevas: ${r.updated} actualizadas`);
    }
    const c = e.cuentas;
    console.log(
      `  → ${desdeAntes} → ${e.frontera}${e.acabado ? " (acabado)" : " (sigue en la próxima pasada)"}: ` +
        `${c.nuevas} nuevas, ${c.nuevasAlAireLibre} al aire libre${APPLY ? `, ${c.conTraza} con traza, ${c.sinStreams} sin streams` : ""}, ${c.deStrava} de Strava (no se guardan)\n`,
    );
    if (MAX_VENTANAS > 0 && ventanasDeLaPasada >= MAX_VENTANAS) {
      console.log(`Tope de ${MAX_VENTANAS} ventanas en esta pasada: relanza con el mismo --estado para seguir.`);
      break;
    }
  }

  const total = Object.values(estado.atletas).reduce(
    (s, a) => ({ nuevas: s.nuevas + a.cuentas.nuevas, fuera: s.fuera + a.cuentas.nuevasAlAireLibre, traza: s.traza + a.cuentas.conTraza, strava: s.strava + a.cuentas.deStrava }),
    { nuevas: 0, fuera: 0, traza: 0, strava: 0 },
  );
  console.log(`TOTAL: ${total.nuevas} actividades anteriores a lo que había · ${total.fuera} salidas al aire libre · ${total.strava} de Strava (no se guardan)`);
  if (APPLY) console.log(`Con traza nueva en «Mis rutas»: ${total.traza}. Estado (reanudar y deshacer): ${ESTADO}`);
  else console.log("En seco: no se ha escrito nada. Para escribir: --apply --estado=<otra-ruta.json>");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
