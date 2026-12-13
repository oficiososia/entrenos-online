/**
 * LA D-7 de «Preparar carrera» sobre el CICLO del motor único
 * (docs/specs/preparar-carrera/MOTOR-UNICO.md §3.5 y D1). Cada mañana, para
 * cada expediente de `informes_carrera_para_regenerar` (entregado con el
 * tiempo TÍPICO, `d7_modo` ≠ `sin_d7`, su D-7 ya llegó):
 *   1. la PREVISIÓN de la sede (Open-Meteo). Sin coordenadas o sin previsión
 *      NO hay versión nueva: `informe_d7_sin_prevision` (la persona conserva
 *      lo entregado);
 *   2. abre la versión de D-7 (`informe_version_abrir(id, 'd7', secreto)`);
 *   3. la arma el motor (`motor/preparar.ts`, con los productos del catálogo
 *      releídos por id: `leerProductosDelInforme`) y la guarda en la VERSIÓN
 *      (`informe_version_guardar`), nunca en la fila. LA PROSA (P-1 del dueño,
 *      29-nov; VALIDACION-DATOS §1): si puede salir sola (modo
 *      `sola_si_no_cambia`, sin frenos), NO llama a la IA y copia la prosa
 *      aprobada (`conLaProsaAprobada`); si así hay algo material (también una
 *      prosa que ya no vale), va a revisión y solo entonces redacta la IA
 *      (`redactar-con-ia.ts`). En `revisar`, la IA si hay redactor;
 *   4. compara con lo ENTREGADO (`cambiosEntreVersiones`, `cambioMaterial`) y
 *      decide con el modo del entrenador (`decisionDeLaD7`): si sale sola,
 *      `informe_aprobar_previa` (aprueba), `informe_entregar(…, 'nexo', …)`
 *      (pasa a la fila) y, solo DESPUÉS, el push «actualizado con el tiempo»
 *      (si no sale, una segunda fila de entrega con su resultado); si no, se
 *      queda «D-7 por revisar» y la persona no recibe nada.
 *
 * LO ENTREGADO. El cron no tiene sesión y la RLS no le deja leer la fila
 * entregada (sus cifras y secciones), el `d7_modo` ni las enmiendas del
 * entrenador; se lo da la RPC con secreto `informe_d7_contexto` (migración
 * 20261128200000, `lectorDeLoEntregado`). Sin ellas, aprobar «sola» mandaría
 * la versión SIN la nota ni los textos del entrenador, que él no ha visto así:
 * si no se pueden leer (sin la 33, o falla), si el entrenador tocó alguna
 * enmienda DESPUÉS de aprobar lo entregado (`editadasDespues`: las vigentes ya
 * no son las que aprobó) o si hay algo pendiente posterior a lo entregado
 * (`pendientePosterior`, la 34; sin ella se da por sí), la D-7 queda por revisar. Sin lo entregado, los
 * `cambios` de la versión se calculan contra las cifras de lo entregado
 * REHECHAS desde su foto congelada (`entradas`: la carrera, las respuestas y
 * lo típico de entonces).
 *
 * Solo sale sola la de un atleta de Nexo (D11): la del externo y la guía las
 * entrega el entrenador en PDF, y la petición pública (correo) es de la fase 4.
 *
 * EL GASTO de la IA queda en la versión (`coste_usd`, `modelo`) y en la línea
 * de registro `preparar_carrera.d7`: el cron no tiene usuario, así que no va a
 * `ai_usage`. No registra textos (G-01): solo ids, claves y números.
 *
 * Con sus dependencias inyectadas (cliente, previsión, redactor, aviso); lo
 * llama `app/api/cron/preparar-carrera/route.ts`.
 */

import { registrarError } from "@/lib/errores-registro";
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";

import { leerEntradaDelCatalogo } from "./catalogo-queries";
import { RPC_PREPARAR, type CifrasDelInforme, type ClimaDelInforme, type EntradaDelCatalogo, type EntradasDelInforme, type SeccionDelInforme } from "./modelo";
import { cambioMaterial, cambiosEntreVersiones, conLaProsaAprobada, decisionDeLaD7, MODOS_D7, type ModoD7 } from "./motor/ciclo";
import { arrastrar, sinLoDeLasOcultas, validacionFinal, type EnmiendaDelMotor } from "./motor/enmiendas";
import { MOTOR_VERSION, preparar, prepararCifras, type EntradasDelMotor, type EstructuraDelInforme } from "./motor/preparar";
import { enmiendaDeFila, leerEntornoDeLaCarrera, type ResultadoDeEntrega } from "./motor/queries";
import { marcadoresDe, type Redactor, type UsoDeLaIa } from "./motor/redaccion";
import { estructuraDe, huella, leerProductosDelInforme, RPC_MOTOR, type ClienteDelServidor } from "./motor/servidor";
import { sinElRitmoMenor, toleranciaDelRitmo } from "./prevision/resumen";
import { REGLAS_VERSION } from "./reglas";

/** Las RPC con secreto del cron (migración 20261128160000). */
export const RPC_D7 = {
  abrir: RPC_MOTOR.abrir,
  guardar: RPC_MOTOR.guardar,
  aprobarPrevia: "informe_aprobar_previa",
  entregar: RPC_MOTOR.entregar,
  sinPrevision: "informe_d7_sin_prevision",
  /** Migración 20261128200000 (la 33). */
  contexto: "informe_d7_contexto",
} as const;

export interface FilaParaRegenerar {
  id: string;
  /** La versión ENTREGADA (la de la fila). */
  version: number;
  athlete_id: string | null;
  peticion_id: string | null;
  catalogo_id: string | null;
  carrera_id: string | null;
  fecha_carrera: string | null;
  /** Las de lo entregado. */
  entradas: EntradasDelInforme;
}

/** La previsión de la sede para la carrera (null si no se pudo pedir). */
export type PrevisionDeLaSede = (q: { lat: number; lon: number; fecha: string; hora: string | null; duracionMin: number | null }) => Promise<ClimaDelInforme | null>;

/** Lo que el cron necesita de lo entregado para decidir si sale sola (`informe_d7_contexto`). */
export interface LoEntregado {
  d7_modo: ModoD7;
  /** La estructura de la fila (lo que la persona tiene delante). */
  estructura: EstructuraDelInforme;
  /** Las enmiendas vigentes del expediente. */
  enmiendas: EnmiendaDelMotor[];
  /** ¿Tocó el entrenador alguna enmienda después de aprobar lo entregado? Entonces se queda por revisar. */
  editadasDespues?: boolean;
  /** ¿Hay algo pendiente posterior a lo entregado (migración 34, p. ej. una petición nueva, D6)? Entonces se queda por revisar. */
  pendientePosterior?: boolean;
}

/** La respuesta de `informe_d7_contexto` → `LoEntregado`; `null` si falta algo (entonces, por revisar). */
export function loEntregadoDe(data: unknown): LoEntregado | null {
  const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const o = objeto(data);
  if (!o || typeof o.d7_modo !== "string" || !(MODOS_D7 as readonly string[]).includes(o.d7_modo)) return null;
  const estructura = estructuraDe({
    entradas: objeto(o.entradas) as EntradasDelInforme | null,
    entradas_ia: null,
    cifras: objeto(o.cifras) as CifrasDelInforme | null,
    secciones: Array.isArray(o.secciones) ? (o.secciones as SeccionDelInforme[]) : null,
  });
  if (!estructura || !Array.isArray(o.enmiendas)) return null;
  const filas = o.enmiendas.map(objeto);
  if (filas.some((f) => !f)) return null;
  const enmiendas = (filas as Array<Record<string, unknown>>).map(enmiendaDeFila);
  if (enmiendas.some((e) => !e.id || !e.ruta || !e.creada_at)) return null;
  // Lo que la base no dice se da por sí (por revisar): sin la 34 no llega `pendiente_posterior`.
  return { d7_modo: o.d7_modo as ModoD7, estructura, enmiendas, editadasDespues: o.editadas_despues !== false, pendientePosterior: o.pendiente_posterior !== false };
}

/**
 * `leerLoEntregado` de verdad: la RPC con secreto. Sin la migración, o si
 * falla, `null` (la D-7 se queda por revisar). Lo cablea el cron.
 */
export function lectorDeLoEntregado(cliente: Pick<ClienteDelServidor, "rpc">, secreto: string): (informeId: string) => Promise<LoEntregado | null> {
  return async (informeId) => {
    const { data, error } = await cliente.rpc(RPC_D7.contexto, { p_secreto: secreto, p_informe_id: informeId });
    if (error) {
      if (!esSinActivar(error)) console.error("[cron.preparar-carrera] d7_contexto", informeId, error.code ?? "", error.message);
      return null;
    }
    return loEntregadoDe(data);
  };
}

export interface DependenciasDeLaD7 {
  cliente: ClienteDelServidor;
  secreto: string;
  ahora: Date;
  prevision: PrevisionDeLaSede;
  redactor: Redactor | null;
  coste: (uso: UsoDeLaIa) => number | null;
  /** Push «actualizado con el tiempo» al atleta. Ausente = sin VAPID (`sin_proveedor`). */
  avisarAtleta?: (athleteId: string, informeId: string, carrera: string) => Promise<ResultadoDeEntrega>;
  /** Ausente o `null` = no se sabe qué entregó el entrenador: la D-7 queda por revisar. */
  leerLoEntregado?: (informeId: string) => Promise<LoEntregado | null>;
  limite?: number;
}

export interface ResumenDeLaD7 {
  ok: boolean;
  revisados: number;
  /** Versiones de D-7 guardadas (borrador). */
  rehechos: number;
  salieronSolas: number;
  porRevisar: number;
  sinCoordenadas: number;
  sinPrevision: number;
  /** De las que salieron solas, las que llegaron por push. */
  avisados: number;
  fallidos: number;
  costeUsd: number;
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;

export async function pasadaDeLaD7(dep: DependenciasDeLaD7): Promise<ResumenDeLaD7> {
  const r: ResumenDeLaD7 = { ok: true, revisados: 0, rehechos: 0, salieronSolas: 0, porRevisar: 0, sinCoordenadas: 0, sinPrevision: 0, avisados: 0, fallidos: 0, costeUsd: 0 };
  const rpc: Rpc = async (fn, args) => dep.cliente.rpc(fn, args);
  const { data, error } = await rpc(RPC_PREPARAR.paraRegenerar, { p_secreto: dep.secreto, p_hasta: dep.ahora.toISOString(), p_limite: dep.limite ?? 50 });
  if (error) {
    // Sin la migración la función no existe: no es una avería del cron.
    if (!esSinActivar(error)) console.error("[cron.preparar-carrera] para_regenerar", error.code ?? "", error.message);
    return { ...r, ok: esSinActivar(error) };
  }
  const hoy = dep.ahora.toISOString().slice(0, 10);
  for (const f of (Array.isArray(data) ? data : []) as FilaParaRegenerar[]) {
    r.revisados++;
    try {
      await unaD7(f, dep, rpc, hoy, r);
    } catch (e) {
      r.fallidos++;
      console.error("[cron.preparar-carrera] informe", f.id, e instanceof Error ? e.message : "error");
    }
  }
  r.costeUsd = Math.round(r.costeUsd * 1e6) / 1e6;
  return r;
}

async function unaD7(f: FilaParaRegenerar, dep: DependenciasDeLaD7, rpc: Rpc, hoy: string, r: ResumenDeLaD7): Promise<void> {
  const sinPrevision = async (motivo: "sin_coordenadas" | "sin_prevision") => {
    const { error } = await rpc(RPC_D7.sinPrevision, { p_secreto: dep.secreto, p_informe_id: f.id, p_motivo: motivo });
    if (error) console.error("[cron.preparar-carrera] sin_prevision", f.id, error.code ?? "", error.message);
    if (motivo === "sin_coordenadas") r.sinCoordenadas++;
    else r.sinPrevision++;
  };

  // 1. La carrera de hoy y su previsión.
  const leida = f.catalogo_id ? await leerEntradaDelCatalogo(dep.cliente, f.catalogo_id) : null;
  if (leida && !leida.ok) {
    // No se pudo leer el catálogo: mañana se vuelve a intentar.
    r.fallidos++;
    return;
  }
  const carrera = leida?.datos ?? null;
  if (!carrera) return sinPrevision("sin_prevision");
  if (carrera.lat === null || carrera.lon === null) return sinPrevision("sin_coordenadas");
  const e: EntradasDelInforme = f.entradas ?? { respuestas: {} };
  const respuestas = e.respuestas ?? {};
  const fecha = carrera.fecha ?? f.fecha_carrera;
  // Que la previsión FALLE (Open-Meteo caído, red) no es lo mismo que que no la haya: antes el fallo caía en
  // `null` y se apuntaba «sin previsión» (la persona se quedaba con el típico y el entrenador leía que no había
  // previsión). Ahora se registra y cuenta como fallo: mañana se vuelve a intentar, como el catálogo de arriba.
  // Auditoría 2026-12, 02 M4.
  const previsionFallida: { error: unknown } = { error: null };
  const prevision = fecha
    ? await dep
        .prevision({ lat: carrera.lat, lon: carrera.lon, fecha, hora: carrera.hora_salida, duracionMin: typeof respuestas.tiempo_objetivo_min === "number" ? respuestas.tiempo_objetivo_min : null })
        .catch((err: unknown) => {
          previsionFallida.error = err ?? new Error("previsión: fallo sin detalle");
          return null;
        })
    : null;
  if (previsionFallida.error) {
    registrarError("preparar_carrera.d7_prevision", previsionFallida.error, { contexto: { informe: f.id } });
    r.fallidos++;
    return;
  }
  if (!prevision) return sinPrevision("sin_prevision");

  // 2. La versión de D-7.
  const abierta = await rpc(RPC_D7.abrir, { p_informe_id: f.id, p_motivo: "d7", p_secreto: dep.secreto });
  const n = Number(abierta.data);
  if (abierta.error || !Number.isInteger(n) || n < 1) {
    console.error("[cron.preparar-carrera] abrir", f.id, abierta.error?.code ?? "", abierta.error?.message ?? "sin n");
    r.fallidos++;
    return;
  }

  // 3. El motor y la versión guardada.
  let guardada = false;
  try {
    const entorno = await leerEntornoDeLaCarrera(dep.cliente, carrera.id);
    // Relee el catálogo de productos (los elegidos y los de la carrera): una ficha corregida entra en la D-7 (NUTRICION-TOMAS §8).
    const productos = e.alcance === "generico" ? null : await leerProductosDelInforme(dep.cliente, respuestas, carrera);
    if (productos && !productos.ok) throw new Error("productos: no se pudieron leer");
    const entradas: EntradasDelMotor = {
      carrera,
      alcance: e.alcance === "generico" ? "generico" : "personal",
      respuestas,
      adulto: typeof e.atleta?.adulto === "boolean" ? e.atleta.adulto : null,
      parametros: e.parametros ?? null,
      prevision,
      entorno: entorno.ok ? entorno.datos : null,
      entornoAnterior: e.entorno ?? null,
      hoy,
      productos: productos?.ok ? productos.datos : [],
    };
    // 4. Lo entregado, con las enmiendas del entrenador (si se puede leer), ANTES de redactar: decide si hace falta la IA.
    // Si no se puede leer, `null` = por revisar (lo prudente), pero registrado: no es lo mismo que no haber nada.
    const lo = dep.leerLoEntregado
      ? await dep.leerLoEntregado(f.id).catch((err: unknown) => {
          registrarError("preparar_carrera.d7_lo_entregado", err, { contexto: { informe: f.id } });
          return null;
        })
      : null;
    // P-1 (29-nov): la que puede salir sola sale SOLO con el texto ya aprobado. Se arma SIN la IA y con la prosa
    // aprobada (`conLaProsaAprobada`); si así hay algo material (también una prosa que ya no vale), va a revisión
    // y solo entonces redacta la IA (lo va a leer el entrenador antes de que salga).
    const puedeSalirSola = !!lo && !!f.athlete_id && decisionDeLaD7(lo.d7_modo, false, lo) === "salir_sola";
    const frenteALoEntregado = (base: EstructuraDelInforme) => frenteALoEntregadoDe(base, lo, () => ({ entradas: e, cifras: cifrasDeLoEntregado(e, entradas) }));
    let p = await preparar(entradas, puedeSalirSola ? null : dep.redactor);
    let c = frenteALoEntregado(p.estructura);
    if (puedeSalirSola && lo) {
      const conLaAprobada = { ...p.estructura, secciones: conLaProsaAprobada(p.estructura.secciones, lo.estructura.secciones, marcadoresDe(lo.estructura), marcadoresDe(p.estructura)) };
      c = frenteALoEntregado(conLaAprobada);
      if (c.material && dep.redactor) {
        p = await preparar(entradas, dep.redactor);
        c = frenteALoEntregado(p.estructura);
      }
    }
    const coste = p.uso ? dep.coste(p.uso) : null;
    r.costeUsd += coste ?? 0;
    const { nueva, arrastre, final, cambios, material, motivos } = c;
    const clima_origen = nueva.entradas.clima?.origen ?? "tipico";
    const modelo = p.uso?.modelo ?? null;
    const { error: eg } = await rpc(RPC_D7.guardar, {
      p_secreto: dep.secreto,
      p_informe_id: f.id,
      p_n: n,
      p_contenido: {
        estado: "borrador",
        entradas: nueva.entradas,
        entradas_ia: nueva.entradas_ia,
        cifras: nueva.cifras,
        secciones: nueva.secciones.map((s) => ({ ...s, visible: s.visible !== false })),
        cambios,
        validacion: p.rechazos,
        reglas_version: REGLAS_VERSION,
        motor_version: MOTOR_VERSION,
        clima_origen,
        modelo,
        coste_usd: coste,
        error_mensaje: null,
        ...(arrastre ? { conflictos: arrastre.conflictos.map((c) => c.id) } : {}),
      },
    });
    if (eg) throw new Error(`guardar: ${eg.code ?? ""} ${eg.message}`);
    guardada = true;
    r.rehechos++;

    // Las enmiendas tocadas después de aprobar, o algo pendiente posterior a lo entregado: por revisar (`decisionDeLaD7`).
    const decision = lo && f.athlete_id ? decisionDeLaD7(lo.d7_modo, material, lo) : "por_revisar";
    let salio = false;
    let aviso: ResultadoDeEntrega | null = null;
    if (decision === "salir_sola" && final && f.athlete_id) {
      // La misma forma y la misma firma que `aprobar` (motor/servidor.ts).
      const estructuraFinal = { ...final.estructura, cambios, clima_origen, modelo, coste_usd: coste, reglas_version: REGLAS_VERSION };
      const ap = await rpc(RPC_D7.aprobarPrevia, { p_secreto: dep.secreto, p_informe_id: f.id, p_n: n, p_final: estructuraFinal, p_hash: huella(final.estructura) });
      if (ap.error) {
        // modo_no_permite, version_vieja (alguien la tomó), hay_conflictos…: se queda por revisar.
        console.warn("[cron.preparar-carrera] aprobar_previa", f.id, ap.error.code ?? "", ap.error.message);
      } else {
        salio = true;
        // El push va DESPUÉS de entregar, nunca antes (la misma regla que `entregar`, motor/servidor.ts): se
        // apunta lo esperado («ok» si hay con qué avisar) y, si el aviso no sale, una segunda fila con lo que fue.
        const esperado: ResultadoDeEntrega = dep.avisarAtleta ? "ok" : "sin_proveedor";
        const en = await rpc(RPC_D7.entregar, { p_secreto: dep.secreto, p_informe_id: f.id, p_n: n, p_canal: "nexo", p_resultado: esperado });
        if (en.error) {
          console.error("[cron.preparar-carrera] entregar", f.id, en.error.code ?? "", en.error.message);
        } else {
          aviso = dep.avisarAtleta ? await dep.avisarAtleta(f.athlete_id, f.id, carrera.nombre).catch((): ResultadoDeEntrega => "fallo") : esperado;
          if (aviso !== esperado) {
            const c = await rpc(RPC_D7.entregar, { p_secreto: dep.secreto, p_informe_id: f.id, p_n: n, p_canal: "nexo", p_resultado: aviso });
            if (c.error) console.error("[cron.preparar-carrera] entregar.resultado", f.id, c.error.code ?? "", c.error.message);
          }
          if (aviso === "ok") r.avisados++;
        }
      }
    }
    if (salio) r.salieronSolas++;
    else r.porRevisar++;

    console.info(
      JSON.stringify({
        event: "preparar_carrera.d7",
        informe: f.id,
        n,
        decision: salio ? "salio_sola" : "por_revisar",
        sin_lo_entregado: !lo,
        editadas_despues: lo?.editadasDespues === true,
        pendiente_posterior: lo?.pendientePosterior === true,
        motivos,
        aviso,
        con_ia: p.conIa,
        rechazos: Object.keys(p.rechazos),
        modelo,
        tokens_entrada: p.uso?.entrada ?? 0,
        tokens_salida: p.uso?.salida ?? 0,
        coste_usd: coste,
      }),
    );
  } catch (err) {
    if (!guardada) {
      await rpc(RPC_D7.guardar, { p_secreto: dep.secreto, p_informe_id: f.id, p_n: n, p_contenido: { estado: "error", error_mensaje: "fallo_del_motor" } }).catch(() => undefined);
    }
    throw err;
  }
}

/**
 * La versión nueva FRENTE A LO ENTREGADO (con las enmiendas del entrenador):
 * nace sin las cifras de lo que él ocultó, arrastra sus enmiendas (conflictos),
 * pasa la validación final y dice qué cambió y si es material (D1). Sin lo
 * entregado (`lo` null), compara con `sinLo()` y no arrastra nada. La usan la
 * D-7 (aquí) y la previsión de D-2 (`prevision/pasada.ts`): un solo sitio. Y
 * la MISMA tolerancia del ritmo en las dos (decisión del dueño, 2-dic,
 * `sinElRitmoMenor`): la meta que se mueve menos de `R10.d2_ritmo_minimo_s` y
 * ningún km `R10.d2_ritmo_tramo_minimo_s_km` o más no es material.
 */
export function frenteALoEntregadoDe(base: EstructuraDelInforme, lo: LoEntregado | null, sinLo: () => Parameters<typeof cambiosEntreVersiones>[0]) {
  // Nace sin las cifras de lo que el entrenador ocultó (como se aprobará: `aplicarEnmiendas`).
  const nueva = lo ? sinLoDeLasOcultas(base, lo.enmiendas) : base;
  const arrastre = lo ? arrastrar(lo.enmiendas, lo.estructura, nueva) : null;
  const final = lo ? validacionFinal(nueva, lo.enmiendas) : null;
  // Los textos se comparan como los verá la persona (con las enmiendas puestas) contra lo que tiene delante.
  const cambios = cambiosEntreVersiones(lo ? lo.estructura : sinLo(), { ...nueva, secciones: (final?.estructura ?? nueva).secciones });
  const bruto = cambioMaterial(cambios, {
    conflictos: arrastre?.conflictos.length ?? 0,
    rechazos: final ? Object.keys(final.validacion.rechazos).length + (final.validacion.entradasIaLimpias ? 0 : 1) : 0,
  });
  const { material, motivos } = sinElRitmoMenor(cambios, bruto.motivos, toleranciaDelRitmo(lo?.estructura.entradas?.parametros ?? base.entradas.parametros));
  return { nueva, arrastre, final, cambios, material, motivos };
}

/**
 * Las cifras de lo ENTREGADO, rehechas desde su foto congelada (la carrera,
 * las respuestas, los parámetros y lo típico de entonces) con el reloj de hoy:
 * el cron no puede leer las de la fila. `null` si la foto no está.
 */
function cifrasDeLoEntregado(e: EntradasDelInforme, ahora: EntradasDelMotor): CifrasDelInforme | null {
  if (!e.carrera) return null;
  const carrera = { ...ahora.carrera, ...e.carrera } as EntradaDelCatalogo;
  return prepararCifras({ ...ahora, carrera, prevision: null, entorno: null, entornoAnterior: e.entorno ?? null }).cifras;
}
