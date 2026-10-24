/**
 * forma-del-plan.ts — LA FORMA del plan guardado de un atleta, tal cual la
 * pinta su mapa de temporada al abrirlo: la MISMA composición
 * (`mapaDelBorrador` sobre el guardado, con él en «CTL de», su ancla y lo
 * puesto a él), sin un segundo cálculo. Por eso la Foto, el PMC del análisis
 * y las señales de riesgo dicen el mismo TSB que el mapa para la misma
 * semana: no lo recalculan, lo leen de aquí.
 *
 * Puro (sin BD): `formaDelPlanLeido` toma lo que lee `leerMapaDelAtleta` /
 * `leerMapasDeAtletas`. La lectura está en `forma-del-plan-queries.ts`. Lo
 * prueba `forma-prevista-deea0d1f.test.ts`, con el plan real del que salió el
 * arreglo.
 *
 * TRES estados que no se confunden: `ok`, `sin_plan` (el atleta NO tiene plan:
 * confirmado) y `error` (la lectura falló: nunca se pinta como «sin plan»).
 * `ok` lleva el estado del ancla (`formaDeHoy`: un ancla que no se pudo leer no
 * es un CTL desconocido) y los avisos que tocan a la forma.
 */
import type { AnclaDeForma } from "@/lib/actividades/metrics";
import type { FormaDeHoy } from "./ctl-de-hoy";
import { lunesDe } from "./carga-del-plan";
import { shiftIso } from "./utils";
import { borradorDesdeGuardado } from "./mapa-temporada/cambios-de-bloques";
import { mapaDelBorrador } from "./mapa-temporada/fuente";
import { datosDelMapaDelAtleta, type MapaDelAtletaLeido } from "./mapa-temporada/fuente-del-atleta";
import type { MapaTemporada } from "./mapa-temporada/tipos";

export type FormaDelPlanLeida =
  | {
      estado: "ok";
      planId: string;
      mapa: MapaTemporada;
      /** El ancla con la que se proyectó (`null` = sin ancla: el mapa no trae forma). */
      ancla: AnclaDeForma | null;
      /** El estado del ancla: `error` = no se pudo leer la carga real (no es «sin ancla»). */
      formaDeHoy: FormaDeHoy;
      /** Lo que no se pudo leer y toca a la forma (el ancla, lo puesto, las carreras…). */
      avisos: string[];
      /** Lo puesto en cada día, en TSS (lo que se proyecta además de la estimación). */
      puestoPorDia: Record<string, number>;
    }
  | { estado: "sin_plan"; ancla: AnclaDeForma | null; formaDeHoy: FormaDeHoy; avisos: string[] }
  | { estado: "error"; mensaje: string };

const FORMA_DESCONOCIDA: FormaDeHoy = { estado: "desconocido", razon: "sin_dato" };

/** La forma del plan abierto en lo leído por `leerMapaDelAtleta`. PURA. */
export function formaDelPlanLeido(leido: MapaDelAtletaLeido): FormaDelPlanLeida {
  if (leido.estado === "error") return { estado: "error", mensaje: leido.mensaje };
  if (leido.estado === "no_existe") return { estado: "error", mensaje: "El atleta o el plan no existen" };
  const ancla = leido.atleta.forma ?? null;
  const formaDeHoy = leido.forma ?? (ancla ? { estado: "ok" as const, ancla } : FORMA_DESCONOCIDA);
  const avisos = leido.avisosDeForma ?? [];
  if (!leido.plan) return { estado: "sin_plan", ancla, formaDeHoy, avisos };
  const datos = datosDelMapaDelAtleta(leido);
  const mapa = mapaDelBorrador({
    borrador: borradorDesdeGuardado(leido.plan.guardado, datos.dueno.ciclo),
    atleta: leido.atleta,
    grupo: datos.dueno,
    carrerasDelGrupo: datos.carrerasParaMotor,
    mezclasPorBanda: datos.mezclasPorBanda,
    // Las mini semanas del plan (fail-soft): su TSS previsto es el del mapa del plan.
    miniSemanas: leido.miniSemanas ?? null,
  });
  return {
    estado: "ok",
    planId: leido.plan.id,
    mapa,
    ancla,
    formaDeHoy,
    avisos,
    puestoPorDia: leido.atleta.colocada?.porDia ?? {},
  };
}

/**
 * La carga de cada día de `[desde, hasta]` para la PREVISIÓN del PMC del
 * análisis: dentro del mapa (hasta su último domingo), la del mapa —lo
 * puesto en cualquier plan + la estimación de los bloques para lo que
 * falta—; después, solo lo puesto (en cualquier plan). Es la misma carga que
 * la Foto y el mapa para las mismas semanas. PURA.
 */
export function cargaParaLaPrevision(
  forma: Extract<FormaDelPlanLeida, { estado: "ok" | "sin_plan" }>,
  desde: string,
  hasta: string,
): Map<string, number> {
  const out = new Map<string, number>();
  const finDelMapa =
    forma.estado === "ok" && forma.mapa.fin ? shiftIso(lunesDe(forma.mapa.fin), 6) : null;
  const puesto = forma.estado === "ok" ? forma.puestoPorDia : {};
  for (let d = desde; d <= hasta; d = shiftIso(d, 1)) {
    const v = forma.estado === "ok" && finDelMapa != null && d <= finDelMapa ? forma.mapa.carga_forma[d] : puesto[d];
    if (v != null && Number.isFinite(v) && v > 0) out.set(d, v);
  }
  return out;
}
