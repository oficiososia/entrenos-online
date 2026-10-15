/**
 * forma-del-plan.ts — LA FORMA del plan guardado de un atleta, tal cual la
 * pinta su mapa de temporada al abrirlo: la MISMA composición
 * (`mapaDelBorrador` sobre el guardado, con él en «CTL de» y lo puesto en el
 * plan), sin un segundo cálculo. Por eso la Foto, el PMC del análisis y las
 * señales de riesgo dicen el mismo TSB que el mapa para la misma semana: no lo
 * recalculan, lo leen de aquí.
 *
 * Puro (sin BD): `formaDelPlanLeido` toma lo que lee `leerMapaDelAtleta`. La
 * lectura está en `forma-del-plan-queries.ts` (`leerFormaDelPlan`). Lo prueba
 * `forma-prevista-deea0d1f.test.ts`, con el plan real del que salió el arreglo.
 */
import type { AnclaDeForma } from "@/lib/strava/metrics";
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
      /** Avisos de lectura que no tumban la forma (p. ej. lo puesto no se pudo leer). */
      avisos: string[];
    }
  | { estado: "sin_plan"; ancla: AnclaDeForma | null }
  | { estado: "error"; mensaje: string };

/** La forma del plan abierto en lo leído por `leerMapaDelAtleta`. PURA. */
export function formaDelPlanLeido(leido: Extract<MapaDelAtletaLeido, { estado: "ok" }>): FormaDelPlanLeida {
  const ancla = leido.atleta.forma ?? null;
  if (!leido.plan) return { estado: "sin_plan", ancla };
  const datos = datosDelMapaDelAtleta(leido);
  const mapa = mapaDelBorrador({
    borrador: borradorDesdeGuardado(leido.plan.guardado, datos.dueno.ciclo),
    atleta: leido.atleta,
    grupo: datos.dueno,
    carrerasDelGrupo: datos.carrerasParaMotor,
    mezclasPorBanda: datos.mezclasPorBanda,
    colocada: datos.plan?.colocada ?? null,
  });
  return { estado: "ok", planId: leido.plan.id, mapa, ancla, avisos: leido.avisosDeLectura };
}
