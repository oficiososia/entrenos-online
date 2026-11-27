/**
 * NACE EN NEXO y se copia aquí idéntico (`npm run espejo:check` del atleta):
 * `entrenos-atleta/lib/preparacion-carrera/generar.ts`.
 *
 * EL GENERADOR de un informe: de la fila pendiente (o la de D-7) a la fila
 * escrita, por `informe_carrera_guardar` (secreto `preparar_carrera`, por
 * versión: si el informe cambió entretanto, no escribe nada). Pasos:
 *   1. las cifras por reglas (`informe.ts` → `plan.ts` → `reglas.ts`);
 *   2. lo que ve la IA, por lista blanca (`entradasParaLaIA`, sin identidad);
 *   3. la prosa encima (`prosa.ts`, con el `Redactor` de cada app) y su coste;
 *   4. `regenerar_at` = D-7 si el tiempo es el típico; con la previsión, ya no.
 *
 * Sin `server-only` a propósito: no toca nada de Next y lo prueban sus tests
 * con un cliente y un modelo de mentira. Quien lo llama: la acción de Nexo
 * (`app/(app)/preparar-carrera/actions.ts`), la confirmación de la página
 * pública (Nexo) y el cron de D-7 (entrenos-online). No registra textos (G-01).
 */

import { cambiosEntre, cifrasDelInforme, type DatosDelInforme } from "./informe";
import {
  entradasParaLaIA,
  fotoDeLaCarrera,
  momentoDeRegenerar,
  RPC_PREPARAR,
  type ClimaDelInforme,
  type EntradaDelCatalogo,
  type EntradasDelInforme,
  type RespuestasDelFormulario,
} from "./modelo";
import { cifrasParaLaIA, prosaDelInforme, type Redactor, type UsoDeLaIa } from "./prosa";
import { REGLAS_VERSION, type ParametrosDelEntrenador } from "./reglas";

export interface RpcDelGenerador {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export interface PedidoDeGeneracion {
  informeId: string;
  version: number;
  carrera: EntradaDelCatalogo | null;
  respuestas: RespuestasDelFormulario;
  adulto: boolean | null;
  hoy: string;
  /** La previsión real (D-7); null = lo típico del mes. */
  prevision: ClimaDelInforme | null;
  /** D-7: sube la versión y guarda qué cambió respecto a `anteriores`. */
  regeneracion: boolean;
  anteriores?: EntradasDelInforme | null;
  parametros?: ParametrosDelEntrenador | null;
  /** Ya no se reprograma la D-7 (p. ej. la carrera no tiene coordenadas para pedir la previsión). */
  sinMasRegeneraciones?: boolean;
}

export interface Dependencias {
  cliente: RpcDelGenerador;
  secreto: string;
  redactor: Redactor | null;
  /** Coste en USD de un uso (la tabla de precios de cada app); null = no se sabe. */
  coste: (uso: UsoDeLaIa) => number | null;
}

export type ResultadoDeGenerar =
  | {
      ok: true;
      version: number;
      conIa: boolean;
      seccionesDeReglas: number;
      costeUsd: number | null;
      uso: UsoDeLaIa | null;
      /** Lo que cambió (solo en la regeneración). */
      cambios: Record<string, unknown> | null;
    }
  | { ok: false; motivo: "sin_carrera" | "cambio_entretanto" | "error" };

export async function generarInforme(p: PedidoDeGeneracion, dep: Dependencias): Promise<ResultadoDeGenerar> {
  if (!p.carrera) {
    await guardar(dep, p, { estado: "error", error_mensaje: "sin_carrera_del_catalogo" });
    return { ok: false, motivo: "sin_carrera" };
  }
  try {
    const datos: DatosDelInforme = { carrera: p.carrera, respuestas: p.respuestas, prevision: p.prevision, adulto: p.adulto, hoy: p.hoy, parametros: p.parametros };
    const { cifras, plan, clima } = cifrasDelInforme(datos);
    const entradas_ia = entradasParaLaIA(p.carrera, p.respuestas, cifrasParaLaIA(cifras), clima);
    const prosa = await prosaDelInforme(entradas_ia, plan, p.carrera, dep.redactor);
    const costeUsd = prosa.uso ? dep.coste(prosa.uso) : null;
    const entradas: EntradasDelInforme = {
      respuestas: p.respuestas,
      carrera: fotoDeLaCarrera(p.carrera),
      ...(clima ? { clima } : {}),
      atleta: { adulto: p.adulto },
    };
    const contenido: Record<string, unknown> = {
      estado: "listo",
      entradas,
      entradas_ia,
      cifras,
      secciones: prosa.secciones,
      reglas_version: REGLAS_VERSION,
      clima_origen: clima?.origen ?? "tipico",
      regenerar_at: p.prevision || p.sinMasRegeneraciones ? null : momentoDeRegenerar(p.carrera.fecha),
      modelo: prosa.uso?.modelo ?? null,
      coste_usd: costeUsd,
      error_mensaje: null,
    };
    const cambios = p.regeneracion ? cambiosEntre(p.anteriores ?? null, entradas, cifras, datos) : null;
    if (cambios) contenido.cambios = cambios;
    const { data, error } = await dep.cliente.rpc(RPC_PREPARAR.guardar, {
      p_secreto: dep.secreto,
      p_informe_id: p.informeId,
      p_version_leida: p.version,
      p_regeneracion: p.regeneracion,
      p_contenido: contenido,
    });
    if (error) {
      console.error("[preparacion.generar] guardar", error.code ?? "", error.message);
      return { ok: false, motivo: "error" };
    }
    if (typeof data !== "number") return { ok: false, motivo: "cambio_entretanto" };
    // G-01: solo ids, estado y tiempos; nada del texto.
    console.info(
      JSON.stringify({
        event: "preparar_carrera.informe",
        informe: p.informeId,
        version: data,
        con_ia: prosa.conIa,
        rechazos: Object.keys(prosa.rechazos),
        modelo: prosa.uso?.modelo ?? null,
        tokens_entrada: prosa.uso?.entrada ?? 0,
        tokens_salida: prosa.uso?.salida ?? 0,
        coste_usd: costeUsd,
      }),
    );
    return {
      ok: true,
      version: data,
      conIa: prosa.conIa,
      seccionesDeReglas: prosa.secciones.filter((s) => s.origen !== "ia").length,
      costeUsd,
      uso: prosa.uso,
      cambios,
    };
  } catch (e) {
    console.error("[preparacion.generar]", e instanceof Error ? e.message : "error");
    await guardar(dep, p, { estado: "error", error_mensaje: "fallo_del_generador" });
    return { ok: false, motivo: "error" };
  }
}

async function guardar(dep: Dependencias, p: PedidoDeGeneracion, contenido: Record<string, unknown>): Promise<void> {
  try {
    await dep.cliente.rpc(RPC_PREPARAR.guardar, {
      p_secreto: dep.secreto,
      p_informe_id: p.informeId,
      p_version_leida: p.version,
      p_regeneracion: false,
      p_contenido: contenido,
    });
  } catch {
    // Nada: el informe se queda pendiente y se puede volver a pedir.
  }
}
