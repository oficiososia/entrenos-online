/**
 * «GENERAR Y ENTREGAR AL RECIBIR» (migración 52; decisión del dueño, 2-dic):
 * con el interruptor del entrenador encendido, una petición pública de un
 * ADULTO se genera con la IA y se entrega en su enlace personal sin esperar a
 * su revisión. Lo dispara Nexo al guardar la petición (aviso firmado,
 * `firma-al-recibir.ts`) y lo atiende `app/api/preparar-carrera/al-recibir`,
 * que delega aquí. SIN sesión: todo por las RPC con el secreto
 * `preparar_carrera`, como el cron de la D-7.
 *
 *   1. `abrirAlRecibir`: `informe_auto_abrir` decide (la ÚNICA regla, en la
 *      base: interruptor y formulario encendidos, adulto, aviso visto, primera
 *      versión y tope diario) y abre la versión 1 automática. Si no, el motivo:
 *      la petición espera al entrenador como siempre.
 *   2. `generarYEntregar` (en segundo plano, `after`): el MISMO motor que
 *      «Generar» (`rellenarConEstructura`, motor/servidor.ts) con la IA. Cada
 *      sección de la IA pasa su validador o se queda con el texto de las
 *      reglas (`aplicarRedaccion`, motor/redaccion.ts): nunca prosa sin validar.
 *      Encima, la validación ENTERA de aprobar (`validacionFinal`): si algo no
 *      pasa, NO se entrega y se queda en borrador para el entrenador.
 *   3. `informe_auto_entregar` vuelve a mirar el interruptor y la edad, aprueba
 *      (`previa`, sin quién; D-7 en `revisar`) y la entrega «en su enlace»,
 *      con el motivo `entrega_automatica` en el historial. (55) Con RETRASO
 *      (`retraso_entrega_automatica_min`), la deja PROGRAMADA: validada, en
 *      «Por revisar» con su hora, y la entrega la base cuando alguien mira y
 *      ya es la hora (`private.informe_auto_vencer`), si nadie la detuvo.
 * Si algo falla, la versión queda en `error` con su motivo (o en borrador) en
 * la bandeja del entrenador: nunca se pierde. El gasto de la IA queda en la
 * versión (`coste_usd`, `modelo`); sin sesión no va a `ai_usage` (como la D-7).
 * No registra textos de nadie (G-01): solo ids y claves.
 */
import "server-only";

import type { RespuestasDelFormulario } from "../modelo";
import { validacionFinal } from "./enmiendas";
import { expedienteDeFila } from "./queries";
import { DEPENDENCIAS, huella, rellenarConEstructura, type ClienteDelServidor, type Dependencias } from "./servidor";

export const RPC_AL_RECIBIR = {
  abrir: "informe_auto_abrir",
  entregar: "informe_auto_entregar",
} as const;

/** Por qué una petición NO sale sola (la base, `private.informe_auto_motivo`) o lo que falla al abrir. */
export const MOTIVOS_PARA_ESPERAR = ["no_existe", "no_es_publica", "apagado", "menor", "sin_aviso", "ya_empezado", "tope", "sin_activar", "fallo"] as const;
export type MotivoParaEsperar = (typeof MOTIVOS_PARA_ESPERAR)[number];

export interface AbiertaAlRecibir {
  informeId: string;
  n: number;
  catalogoId: string;
  respuestas: RespuestasDelFormulario;
}

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** 1. ¿Sale sola? Si sí, la versión 1 abierta (`generando`); si no, por qué espera. Nunca lanza. */
export async function abrirAlRecibir(cliente: Pick<ClienteDelServidor, "rpc">, secreto: string, informeId: string): Promise<{ ok: true; abierta: AbiertaAlRecibir } | { ok: false; motivo: MotivoParaEsperar }> {
  try {
    const { data, error } = await cliente.rpc(RPC_AL_RECIBIR.abrir, { p_secreto: secreto, p_informe_id: informeId });
    if (error) {
      // Sin la 52, la función no existe: la petición espera, como antes.
      const sinActivar = error.code === "PGRST202" || error.code === "42883";
      if (!sinActivar) console.error("[preparar-carrera.al_recibir] abrir", informeId, error.code ?? "");
      return { ok: false, motivo: sinActivar ? "sin_activar" : "fallo" };
    }
    const r = objeto(data);
    if (r?.resultado === "ok" && Number.isInteger(r.n) && typeof r.catalogo_id === "string") {
      return { ok: true, abierta: { informeId, n: r.n as number, catalogoId: r.catalogo_id, respuestas: (objeto(r.respuestas) ?? {}) as RespuestasDelFormulario } };
    }
    const motivo = MOTIVOS_PARA_ESPERAR.find((m) => m === r?.resultado) ?? "fallo";
    return { ok: false, motivo };
  } catch (e) {
    console.error("[preparar-carrera.al_recibir] abrir", informeId, e instanceof Error ? e.name : "error");
    return { ok: false, motivo: "fallo" };
  }
}

export type Desenlace =
  /** En su enlace, sin revisar. */
  | { resultado: "entregada"; conIa: boolean }
  /** (55) Validada y programada: sale a esta hora si nadie la detiene. */
  | { resultado: "programada"; conIa: boolean; entregarA: string }
  /** Guardada, pero se queda en borrador para el entrenador (no pasa la validación, apagó el interruptor…). */
  | { resultado: "en_borrador"; motivo: string }
  /** La versión quedó en `error` con su motivo (la bandeja la enseña y se puede reintentar). */
  | { resultado: "fallida"; motivo: string };

/** Las dependencias del motor SIN sesión: el gasto no va a `ai_usage` (sin usuario), queda en la versión. */
export const DEPENDENCIAS_AL_RECIBIR: Dependencias = {
  ...DEPENDENCIAS,
  apuntarGasto: async (_cliente, _coach, uso, informeId, n) => {
    console.info(JSON.stringify({ event: "preparar_carrera.al_recibir.gasto", informe: informeId, n, modelo: uso.modelo, entrada: uso.entrada, salida: uso.salida }));
  },
};

/** 2 y 3. Genera la versión abierta con el motor (y la IA), la valida entera y, si todo pasa, la entrega. Nunca lanza. */
export async function generarYEntregar(cliente: ClienteDelServidor, secreto: string, a: AbiertaAlRecibir, dep: Dependencias = DEPENDENCIAS_AL_RECIBIR): Promise<Desenlace> {
  const log = (d: Desenlace) => {
    console.info(JSON.stringify({ event: "preparar_carrera.al_recibir", informe: a.informeId, n: a.n, ...d }));
    return d;
  };
  try {
    // El expediente tal como lo deja la petición pública (`informe_publico_pedir`): lo que el motor necesita.
    const e = expedienteDeFila({
      id: a.informeId,
      catalogo_id: a.catalogoId,
      tipo: "personal",
      origen: "publica",
      estado: "pendiente",
      solicitud: a.respuestas,
      entradas: { respuestas: a.respuestas },
      adulto: true,
      version_borrador: a.n,
    });
    const r = await rellenarConEstructura({
      cliente,
      coachId: "",
      informeId: a.informeId,
      n: a.n,
      motivo: "solicitud",
      e,
      adulto: true,
      redactor: dep.redactor(),
      aviso: undefined,
      dep,
      secreto,
    });
    if (!r.resultado.ok || !r.estructura) return log({ resultado: "fallida", motivo: r.resultado.ok ? "sin_estructura" : "generar" });

    // La validación ENTERA de aprobar (`aprobar`, motor/servidor.ts): sin enmiendas, cada texto visible contra su validador.
    const { estructura, validacion } = validacionFinal(r.estructura, []);
    if (!validacion.ok) {
      return log({ resultado: "en_borrador", motivo: `validacion:${Object.keys(validacion.rechazos).join(",") || (validacion.entradasIaLimpias ? "conflictos" : "entradas_ia")}` });
    }
    const { data, error } = await cliente.rpc(RPC_AL_RECIBIR.entregar, { p_secreto: secreto, p_informe_id: a.informeId, p_n: a.n, p_final: estructura, p_hash: huella(estructura) });
    if (error) return log({ resultado: "en_borrador", motivo: `entregar:${error.code ?? "error"}` });
    const resultado = objeto(data)?.resultado;
    const entregarA = objeto(data)?.entregar_a;
    if (resultado === "programada" && typeof entregarA === "string") return log({ resultado: "programada", conIa: r.resultado.datos.conIa, entregarA });
    if (resultado !== "ok") return log({ resultado: "en_borrador", motivo: typeof resultado === "string" ? resultado : "sin_respuesta" });
    return log({ resultado: "entregada", conIa: r.resultado.datos.conIa });
  } catch (err) {
    console.error("[preparar-carrera.al_recibir]", a.informeId, err instanceof Error ? err.message.slice(0, 120) : "error");
    return log({ resultado: "fallida", motivo: "fallo_del_motor" });
  }
}
