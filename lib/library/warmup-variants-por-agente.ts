/**
 * LAS TRES VARIANTES, CONSTRUIDAS POR EL AGENTE — no multiplicadas.
 *
 * Su corrección de rumbo (2026-08-19), literal: *«Respecto a los calentamientos,
 * usamos agentes que modifiquen los calentamientos entendiendo el concepto del
 * calentamiento y cómo se trabaja.»*
 *
 * ── QUÉ CAMBIA RESPECTO A `warmup-variants.ts` ───────────────────────────────
 * Aquel fichero da **un número** por variante (p. ej. 1.120 / 1.493 / 2.240 m).
 * Un número no sabe dos cosas que aquí sí se saben:
 *
 *   1. **Qué parte crece y cuál no.** La variante larga crece SOLO en rodaje
 *      suave; la activación no escala con el tamaño (Tomaras & MacIntosh 2011 —
 *      el daño medido venía de 4 sprints contra 1, no de los minutos aeróbicos).
 *      Un multiplicador estira las dos por igual, que es justo lo contrario.
 *   2. **Su mecánica.** Cuando el agente escaló un calentamiento suyo a N3 no
 *      dividió: bajó `2x400` a `1x400` y abrió la pausa `/10"` a `/15"`. Un 0,75
 *      habría dado «1.800 m» y el problema de la FORMA seguiría entero.
 *
 * ── QUÉ REUTILIZA, QUE ES CASI TODO ──────────────────────────────────────────
 *   · los TRES TAMAÑOS y su orden de composición → `variantesDeCalentamiento`
 *   · la lectura VERBATIM de la pieza            → `entenderCalentamiento(BikeRun)`
 *   · la reescritura con su mecánica             → `modificarCalentamiento(BikeRun)`
 *     con la instrucción `escalar_a_variante`
 *   · el juicio de doctrina y el diff medido     → ya viven dentro de esas dos
 *
 * Lo propio de este módulo es el ORQUESTADOR: una lectura + una modificación por
 * tamaño, con el contexto de variante correcto en cada una, y el resultado
 * puesto en una sola forma para las tres disciplinas.
 *
 * ── SU CORRECCIÓN DEL 2026-08-19, QUE ES LA REGLA QUE MANDA AQUÍ ─────────────
 * Tras leer las doce variantes de la primera tanda: *«me gusta cómo va, pero el
 * problema es que **inventa entrenos** y **no es proporcional**. Tendría que
 * tener **de todo**, pero **menos estímulo a veces**, y que las cosas se
 * mantengan: **calentamiento, técnica, activación, volumen**.»*
 *
 * En consecuencia, una variante ya no vale solo por llegar al tamaño:
 *   · si le FALTA una parte de su pieza → `estado: "invalida"`, y se dice cuál;
 *   · si trae material que él no escribió → igual;
 *   · si el reparto entre partes se ha deformado → igual.
 * Lo mide `comprobarPartesDeLaPieza`, que vive del lado de la doctrina.
 *
 * ── LO QUE **NO** DECIDE ─────────────────────────────────────────────────────
 * Cómo encoge la corta. Esa es `PREGUNTA_ABIERTA_DEL_RECORTE` y sigue siendo
 * suya: el defecto es el SUYO (`"proporcional"` — todo encoge, la parte intensa
 * también, y nada desaparece) y viaja declarado en el resultado, con las tres
 * procedencias enfrentadas, para que se lea en pantalla en vez de esconderse.
 * La contradicción con Tomaras 2011 sigue abierta a propósito.
 *
 * ── COSTE Y ESCRITURAS ───────────────────────────────────────────────────────
 * **CERO escrituras en el catálogo.** Lo único que se escribe es `ai_usage`, por
 * el camino que ya existe (`recordAiUsage`, dentro de los dos motores). El coste
 * se agrega y se DEVUELVE: 1 + N llamadas por bloque, N = tamaños pedidos.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { sumarCostes, type CosteAgregado, type CosteDeLlamada } from "@/lib/ai/usage-recorder";
import {
  entenderCalentamiento,
  type ResultadoEntender,
} from "@/lib/ai/swim/warmup-understanding";
import {
  cantidadDeActivacion,
  modificarCalentamiento,
  type ResultadoModificacion,
} from "@/lib/ai/swim/warmup-modification";
import {
  entenderCalentamientoBikeRun,
  type ResultadoEntenderBikeRun,
} from "@/lib/ai/bike/warmup-understanding";
import {
  cantidadDeAproximacion,
  modificarCalentamientoBikeRun,
  type ResultadoModificacionBikeRun,
} from "@/lib/ai/bike/warmup-modification";
import type { DisciplinaTiempo } from "@/lib/ai/bike/warmup-proposals";
import type { Comprobacion, DisciplinaCalentamiento } from "@/lib/library/warmup-checks";
import {
  TAMANOS_DE_VARIANTE,
  type TamanoDeVariante,
  type WarmupMeasureUnit,
} from "@/lib/library/warmup-doctrine";
import {
  cosaDelPapel,
  LAS_CUATRO_COSAS,
  POLITICA_DE_RECORTE_POR_DEFECTO,
  PREGUNTA_ABIERTA_DEL_RECORTE,
  contextoDeVariante,
  variantesDeCalentamiento,
  type CosaDelCalentamiento,
  type JuicioDePartes,
  type PapelDeVariante,
  type PoliticaDeRecorte,
  type VarianteDeCalentamiento,
} from "@/lib/library/warmup-variants";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Entrada                                                                    */
/* ========================================================================== */

export interface ParametrosDeConstruccion {
  /** El calentamiento ENTERO, tal y como lo escribió él. */
  textoCrudo: string;
  disciplineCode: DisciplinaCalentamiento;
  /** Zona del principal (`"Z4"`). `null` = no consta, y entonces no se juzga la activación. */
  mainZone: string | null;
  /** Volumen (m) o duración (s) del principal, en la unidad de la disciplina. */
  mainAmount: number | null;
  /** Nivel del peldaño. `null` = no consta ⇒ factor 1. */
  levelN: number | null;
  /** Qué tamaños construir. Por defecto los tres. */
  tamanos?: readonly TamanoDeVariante[];
  /**
   * De dónde recorta la CORTA. Decisión suya pendiente
   * (`PREGUNTA_ABIERTA_DEL_RECORTE`); por defecto la conservadora.
   */
  politicaDeRecorte?: PoliticaDeRecorte;
  /** Lo que viene DETRÁS en su sesión: sirve para detectar cortes de la importación. */
  textoPosterior?: string | null;
  poolLengthM?: 25 | 50;
  /** Ritmo del calentamiento en s/100 m — solo para poder dar los minutos en natación. */
  ritmoPor100S?: number | null;
}

/**
 * Sustituye las llamadas al modelo. **Solo tests**: son cuatro campos y no dos
 * porque natación y bici/carrera tienen esquemas distintos, y un `unknown` con
 * un cast sería exactamente el agujero por el que se cuela un test que no prueba
 * nada. La modificación se inyecta POR TAMAÑO: las tres piezas tienen que poder
 * salir distintas, que es lo que hay que comprobar.
 */
export interface InyeccionDeModelo {
  lecturaSwim?: NonNullable<Parameters<typeof entenderCalentamiento>[2]>["generate"];
  lecturaBikeRun?: NonNullable<Parameters<typeof entenderCalentamientoBikeRun>[2]>["generate"];
  modificacionSwim?: (
    tamano: TamanoDeVariante,
  ) => NonNullable<NonNullable<Parameters<typeof modificarCalentamiento>[2]>["generate"]>;
  modificacionBikeRun?: (
    tamano: TamanoDeVariante,
  ) => NonNullable<NonNullable<Parameters<typeof modificarCalentamientoBikeRun>[2]>["generate"]>;
}

export interface ConstruirOpts {
  modelId?: string;
  usageUserId?: string | null;
  usageMetadata?: Record<string, unknown> | null;
  usageTool?: string;
  timeoutMs?: number;
  /** Inyectable en tests. En producción va vacío y manda el modelo de verdad. */
  modelo?: InyeccionDeModelo;
}

/* ========================================================================== */
/* Salida                                                                     */
/* ========================================================================== */

/** Una fila del diff, en la unidad que toque. Unifica natación y bici/carrera. */
export interface FilaDeDiff {
  antes: string | null;
  despues: string | null;
  cambio: "conservado" | "modificado" | "anadido" | "quitado";
  cantidadAntes: number | null;
  cantidadDespues: number | null;
}

export interface VarianteConstruida {
  tamano: TamanoDeVariante;
  etiqueta: string;
  /** `referencia` (la media) o `excepcion` (corta y larga). */
  papel: PapelDeVariante;
  /**
   * `construida` = el agente la escribió y la doctrina dura la aceptó.
   * `rechazada`  = la escribió y rompe una regla INNEGOCIABLE (se enseña igual).
   * `invalida`   = **le falta una parte de su pieza, o trae material inventado.**
   *                Su corrección del 2026-08-19: una variante a la que le falta
   *                la técnica no es «la misma más corta», es otra pieza. Se
   *                enseña igual —con la parte perdida señalada— pero no se
   *                puede servir como variante de ese bloque.
   * `no_construida` = no se llegó a pedir (y `porQueNo` dice por qué).
   */
  estado: "construida" | "rechazada" | "invalida" | "no_construida";
  porQueNo: string | null;
  /** La pieza ENTERA en su notación. `null` si no se construyó. */
  texto: string | null;
  /** Destino al que apuntaba (m o s), con el nivel dentro. */
  objetivo: number;
  /** Lo que ha salido, medido sobre el texto. */
  total: number | null;
  unidad: "m" | "s";
  minutos: number | null;
  /** Tope de la parte intensa — EL MISMO para las tres. */
  topeDeActivacion: number | null;
  /** ¿Se ha hecho lo pedido? Medido, no confiado. `null` = no medible. */
  cumplida: boolean | null;
  verificacion: string;
  /**
   * ¿Sobrevive cada parte de su pieza y se mantiene el reparto entre ellas?
   * `null` = la instrucción no lo mide (no debería pasar aquí: esto siempre
   * construye variantes). Es la comprobación que sustituyó a «la activación
   * queda intacta en metros» tras su corrección del 2026-08-19.
   */
  partes: JuicioDePartes | null;
  /** Cuántos tramos han salido LITERALES de su pieza, sobre el total. */
  conservados: number;
  tramos: number;
  diff: FilaDeDiff[];
  comprobaciones: Comprobacion[];
  motivoRechazo: string | null;
  resumenDelCambio: string | null;
  loQueNoHeTocado: string | null;
  /** Qué la distingue de las otras dos (aritmética, de `warmup-variants`). */
  porQue: string;
  /** PARA QUÉ contexto es. */
  paraQue: string;
  procedencia: string;
  avisos: string[];
  coste: CosteDeLlamada | null;
  latenciaMs: number;
}

export interface ResultadoVariantesConAgente {
  status: "ok" | "sin_banda";
  disciplineCode: DisciplinaCalentamiento;
  mainZone: string | null;
  measure: WarmupMeasureUnit;
  unidad: "m" | "s";
  levelN: number | null;
  factorNivel: number;
  /** El ancla de las tres: objetivo del peldaño con el nivel dentro. */
  objetivoDelPeldano: number | null;
  banda: { min: number; max: number; objetivo: number } | null;
  /** Qué falta, si `status !== "ok"`. */
  question?: string;
  /** La pieza de partida, tal y como él la escribió. */
  textoDePartida: string;
  /** Tamaño medido de la pieza de partida. */
  totalDePartida: number | null;
  /** Lo que el agente ha leído de ella (1-3 frases, en su idioma). */
  lecturaGlobal: string | null;
  /** Avisos de la LECTURA (verbatim, cobertura, cabeza sin cuerpo…). */
  avisosDeLaLectura: string[];
  /** El resultado entero de la lectura, para quien quiera pintarlo. */
  lectura: ResultadoEntender | ResultadoEntenderBikeRun | null;
  variantes: VarianteConstruida[];
  /** La política aplicada a la corta, y la pregunta que sigue siendo suya. */
  politicaDeRecorte: PoliticaDeRecorte;
  preguntaAbierta: typeof PREGUNTA_ABIERTA_DEL_RECORTE;
  /** Avisos que valen para las tres. */
  avisos: string[];
  /** Coste agregado de la tanda. `null` = no se pudo medir, que no es 0. */
  coste: CosteAgregado | null;
  llamadas: number;
  latenciaMs: number;
}

/* ========================================================================== */
/* El orquestador                                                             */
/* ========================================================================== */

/**
 * Construye las variantes de un calentamiento SUYO con el agente que lo entiende.
 *
 * Una lectura (`entenderCalentamiento`) + una modificación por tamaño
 * (`escalar_a_variante`). NO ESCRIBE EN EL CATÁLOGO.
 *
 * Si no hay banda de la que derivar los tamaños, se devuelve `sin_banda` y **no
 * se llama al modelo**: un metraje fabricado es una decisión de entrenador
 * fabricada, y aquí además costaría dinero.
 */
export async function construirVariantesConAgente(
  supabase: Db,
  params: ParametrosDeConstruccion,
  opts: ConstruirOpts = {},
): Promise<ResultadoVariantesConAgente> {
  const t0 = Date.now();
  const politicaDeRecorte = params.politicaDeRecorte ?? POLITICA_DE_RECORTE_POR_DEFECTO;
  const quiere = params.tamanos ?? TAMANOS_DE_VARIANTE;

  // 1) LOS TAMAÑOS. Aritmética pura sobre la banda del peldaño: banda → ×nivel →
  //    ×variante, en ese orden y sin copiar la fórmula (vive en `warmup-variants`).
  const tres = variantesDeCalentamiento(
    { disciplineCode: params.disciplineCode, mainZone: params.mainZone },
    {
      mainAmount: params.mainAmount,
      levelN: params.levelN,
      tamanos: quiere,
      ritmoPor100S: params.ritmoPor100S,
    },
  );

  const unidad: "m" | "s" = tres.measure === "meters" ? "m" : "s";
  const base = {
    disciplineCode: params.disciplineCode,
    mainZone: params.mainZone,
    measure: tres.measure,
    unidad,
    levelN: tres.levelN,
    factorNivel: tres.factorNivel,
    objetivoDelPeldano: tres.objetivoDelPeldano,
    banda: tres.banda,
    textoDePartida: params.textoCrudo,
    politicaDeRecorte,
    preguntaAbierta: PREGUNTA_ABIERTA_DEL_RECORTE,
  };

  if (tres.status !== "ok") {
    return {
      ...base,
      status: "sin_banda",
      question: tres.question,
      totalDePartida: null,
      lecturaGlobal: null,
      avisosDeLaLectura: [],
      lectura: null,
      variantes: [],
      avisos: tres.avisos,
      coste: null,
      llamadas: 0,
      latenciaMs: Date.now() - t0,
    };
  }

  // 2) LA LECTURA. Una sola, compartida por las tres modificaciones: la pieza de
  //    partida es la misma y releerla por variante sería pagar tres veces lo
  //    mismo. `entenderCalentamiento` no reescribe nada — sus tramos son VERBATIM
  //    y eso se comprueba sobre la salida, no se confía.
  const esNatacion = params.disciplineCode === "natacion";
  const usoBase = {
    modelId: opts.modelId,
    usageUserId: opts.usageUserId,
    usageMetadata: opts.usageMetadata,
    usageTool: opts.usageTool ?? "variantes_calentamiento",
  };

  const lectura = esNatacion
    ? await entenderCalentamiento(
        supabase,
        {
          textoCrudo: params.textoCrudo,
          mainZone: params.mainZone,
          textoPosterior: params.textoPosterior ?? null,
          poolLengthM: params.poolLengthM ?? 25,
          levelN: params.levelN,
        },
        { ...usoBase, generate: opts.modelo?.lecturaSwim },
      )
    : await entenderCalentamientoBikeRun(
        supabase,
        {
          textoCrudo: params.textoCrudo,
          disciplineCode: params.disciplineCode as DisciplinaTiempo,
          mainZone: params.mainZone,
          textoPosterior: params.textoPosterior ?? null,
          levelN: params.levelN,
        },
        { ...usoBase, generate: opts.modelo?.lecturaBikeRun },
      );

  const totalDePartida = esNatacion
    ? (lectura as ResultadoEntender).contraste.metrosDelAgente
    : (lectura as ResultadoEntenderBikeRun).contraste.segundosDelAgente;

  const avisos = [...tres.avisos];

  // ── QUÉ DE LAS CUATRO COSAS TRAE SU PIEZA, Y QUÉ NO SE VA A INVENTAR ─────
  // Su punto 5: lo que la pieza de partida no trae, no lo trae ninguna de las
  // tres variantes. Se dice ANTES de enseñarlas, no después de que él pregunte.
  const papelesDePartida = lectura.lectura.tramos.map((t) => t.papel as string);
  const cosas = cosasDeLaPieza(papelesDePartida, params.disciplineCode);
  avisos.push(
    `Tu pieza de partida tiene ${papelesDePartida.length} serie(s) y trae: ${
      cosas.trae.length > 0 ? cosas.trae.join(", ") : "ninguna de las tres que la lectura sabe nombrar"
    }.` +
      (cosas.noTrae.length > 0
        ? ` NO trae ${cosas.noTrae.join(" ni ")}, y ninguna de las tres variantes la va a inventar: lo que no está en tu pieza no sale de la nada.`
        : "") +
      ` Del «volumen» no se dice nada porque la lectura no lo distingue del rodaje (los dos son Z1-Z2): lo que sí` +
      ` se garantiza —y es más fuerte— es que ninguna de tus ${papelesDePartida.length} serie(s) desaparece en ninguna variante.`,
  );

  // ── ¿SE PARECE SU PIEZA A LOS TAMAÑOS DE ESTE PELDAÑO? ───────────────────
  // Si la pieza de partida ya cae fuera del rango de las tres, las «variantes»
  // van a ser un viaje largo desde otro sitio, y eso hay que decirlo antes de
  // que él lea tres piezas y se pregunte por qué no se parecen a la suya.
  const objetivos = tres.variantes.map((v) => v.objetivo);
  const minObj = Math.min(...objetivos);
  const maxObj = Math.max(...objetivos);
  if (totalDePartida != null && (totalDePartida < minObj || totalDePartida > maxObj)) {
    avisos.push(
      `Tu pieza de partida mide ${totalDePartida} ${unidad} y las tres variantes de este peldaño van de ${minObj} a ${maxObj} ${unidad}: ` +
        `la pieza cae ${totalDePartida < minObj ? "POR DEBAJO" : "POR ENCIMA"} de todas. Lo que salga no será un retoque, será una pieza ` +
        `bastante distinta de la tuya. Si eso no es lo que quieres, lo que hay que mover es el ancla (la banda o el nivel), no la variante.`,
    );
  }

  // ── ¿ES LA CORTA SIQUIERA ALCANZABLE SIN TOCAR LA PARTE INTENSA? ─────────
  // Solo lo pregunta ya `mas_activacion`, que es la ÚNICA política que sigue
  // prometiendo no bajar el trabajo intenso. Con `proporcional` esto dejó de ser
  // un suelo duro el 2026-08-19: su corrección dice que la parte intensa también
  // encoge (lo único prohibido es que desaparezca), así que un destino pequeño
  // ya no vuelve imposible la instrucción — la vuelve exigente, que es distinto.
  //
  // ⚠️ EL SUELO ES LA PARTE INTENSA SOLA, NO «lo que no se toca». La primera
  // serie también se conserva —el brief lo promete— pero conservarla NO es
  // mantenerle los metros: su mecánica es justo bajarle repeticiones y abrir la
  // pausa (`8x100/10"` → `4x100/15"`, medido en vivo el 2026-08-19). Contar sus
  // metros como intocables daba un falso aviso sobre una pieza que el agente
  // recortó perfectamente.
  const parteIntensa = medirParteIntensa(params.disciplineCode, lectura);
  const corta = tres.variantes.find((v) => v.tamano === "corta");
  if (
    corta &&
    parteIntensa != null &&
    parteIntensa > 0 &&
    corta.objetivo <= parteIntensa &&
    politicaDeRecorte === "mas_activacion"
  ) {
    avisos.push(
      `⚠️ La variante CORTA de este peldaño (${corta.objetivo} ${unidad}) no llega ni a cubrir la parte INTENSA sola de ` +
        `tu pieza (${parteIntensa} ${unidad}). Con la política «mas_activacion», que promete mantenerla o subirla, la ` +
        `instrucción es imposible: el agente tendrá que bajarla igualmente y elegirá él cuánto. Aquí es donde la ` +
        `decisión pendiente deja de ser teórica.`,
    );
  }

  // 3) UNA MODIFICACIÓN POR TAMAÑO, con SU contexto de variante.
  const variantes: VarianteConstruida[] = [];
  const costes: Array<CosteDeLlamada | null> = [lectura.coste];

  for (const v of tres.variantes) {
    const ctx = contextoDeVariante(v, politicaDeRecorte);
    const meta = {
      ...(opts.usageMetadata ?? {}),
      variante: v.tamano,
      politica_de_recorte: politicaDeRecorte,
    };

    if (esNatacion) {
      const m = await modificarCalentamiento(
        supabase,
        {
          textoCrudo: params.textoCrudo,
          lectura: (lectura as ResultadoEntender).lectura,
          instruccion: { clave: "escalar_a_variante", argumento: v.tamano },
          mainZone: params.mainZone,
          mainVolumeM: params.mainAmount,
          levelN: params.levelN,
          poolLengthM: params.poolLengthM ?? 25,
          variante: ctx,
        },
        {
          ...usoBase,
          usageMetadata: meta,
          timeoutMs: opts.timeoutMs,
          generate: opts.modelo?.modificacionSwim?.(v.tamano),
        },
      );
      costes.push(m.coste);
      variantes.push(deNatacion(v, ctx.topeDeActivacion, m));
      continue;
    }

    const m = await modificarCalentamientoBikeRun(
      supabase,
      {
        textoCrudo: params.textoCrudo,
        disciplineCode: params.disciplineCode as DisciplinaTiempo,
        lectura: (lectura as ResultadoEntenderBikeRun).lectura,
        instruccion: { clave: "escalar_a_variante", argumento: v.tamano },
        mainZone: params.mainZone,
        mainDurationS: params.mainAmount,
        levelN: params.levelN,
        variante: ctx,
      },
      {
        ...usoBase,
        usageMetadata: meta,
        timeoutMs: opts.timeoutMs,
        generate: opts.modelo?.modificacionBikeRun?.(v.tamano),
      },
    );
    costes.push(m.coste);
    variantes.push(deBikeRun(v, ctx.topeDeActivacion, m));
  }

  // ── ¿HAN SALIDO TRES PIEZAS DISTINTAS DE VERDAD? ─────────────────────────
  // Ofrecer «tres variantes» que son el mismo texto sería exactamente el defecto
  // que este repo persigue. Se mide sobre el TEXTO, no sobre el tamaño: dos
  // piezas pueden medir distinto y leerse igual, y al revés.
  const textos = variantes.map((x) => x.texto).filter((t): t is string => !!t);
  const distintos = new Set(textos.map((t) => t.replace(/\s+/g, " ").trim().toLowerCase()));
  if (textos.length > 1 && distintos.size < textos.length) {
    avisos.push(
      `⚠️ De las ${textos.length} variantes construidas solo hay ${distintos.size} TEXTO(s) distinto(s): el agente ha devuelto la misma pieza para más de un tamaño.`,
    );
  }

  return {
    ...base,
    status: "ok",
    totalDePartida,
    lecturaGlobal: lectura.lectura.lecturaGlobal,
    avisosDeLaLectura: lectura.avisos,
    lectura,
    variantes,
    avisos,
    coste: sumarCostes(costes),
    llamadas: 1 + variantes.length,
    latenciaMs: Date.now() - t0,
  };
}

/* ========================================================================== */
/* Traducción a la forma común                                                */
/* ========================================================================== */

/**
 * QUÉ DE LAS CUATRO COSAS SUYAS TRAE LA PIEZA DE PARTIDA — y cuáles NO.
 *
 * Su punto 5, literal: si una pieza no tiene alguna de las cuatro, **no se
 * inventa la que falta**; se dice que la pieza de partida no la trae. Pasa de
 * verdad y mucho: medido el 2026-08-19 sobre el catálogo, en carrera y ciclismo
 * NINGUNA pieza tiene más de una serie.
 *
 * `volumen` no aparece nunca en `trae` ni en `noTrae` A PROPÓSITO: la lectura no
 * lo sabe separar del rodaje (ver `LAS_CUATRO_COSAS`). Decir «no trae volumen»
 * sobre su escalera —que sí lo trae— sería peor que callarse.
 */
function cosasDeLaPieza(
  papeles: readonly string[],
  disciplineCode: DisciplinaCalentamiento,
): {
  trae: CosaDelCalentamiento[];
  noTrae: CosaDelCalentamiento[];
  sinNombrar: CosaDelCalentamiento[];
} {
  const vistas = new Set<CosaDelCalentamiento>();
  for (const p of papeles) {
    const c = cosaDelPapel(p, disciplineCode);
    if (c) vistas.add(c);
  }
  // Las que la lectura SÍ sabe nombrar. `volumen` queda fuera de las dos listas.
  // Y fuera del agua, la TÉCNICA tampoco se nombra: son 0 tramos de técnica en
  // 147 sesiones de bici y 1 en 228 de carrera, así que su papel ni existe en el
  // esquema (`PAPELES_TRAMO_BIKE_RUN`) y decir «no la trae» sonaría a reproche.
  const nombrables = LAS_CUATRO_COSAS.filter(
    (c) => c !== "volumen" && (disciplineCode === "natacion" || c !== "tecnica"),
  );
  return {
    trae: nombrables.filter((c) => vistas.has(c)),
    noTrae: nombrables.filter((c) => !vistas.has(c)),
    sinNombrar: disciplineCode === "natacion" ? ["volumen"] : ["volumen", "tecnica"],
  };
}

/**
 * Cuánto de la pieza de partida es TRABAJO INTENSO (m o s).
 *
 * Es el suelo duro de cualquier recorte que prometa no tocarlo. `0` es legítimo
 * (una pieza de puro rodaje) y `null` significa que hay trabajo intenso y no se
 * ha podido medir — que no es lo mismo y no se redondea a cero.
 */
function medirParteIntensa(
  disciplineCode: DisciplinaCalentamiento,
  lectura: ResultadoEntender | ResultadoEntenderBikeRun,
): number | null {
  if (disciplineCode === "natacion") {
    return cantidadDeActivacion(
      (lectura as ResultadoEntender).lectura.tramos.map((t) => ({
        texto: t.textoOriginal,
        metros: t.metros,
        papel: t.papel,
        zona: t.zona,
      })),
    );
  }
  return cantidadDeAproximacion(
    (lectura as ResultadoEntenderBikeRun).lectura.tramos.map((t) => ({
      texto: t.textoOriginal,
      segundos: t.segundos,
      papel: t.papel,
      zona: t.zona,
    })),
  );
}

/**
 * Cuántos tramos han salido LITERALES de su pieza.
 *
 * Es el número que mide *«su notación se conserva»*: no se cuenta lo que el
 * modelo DICE (`cambioDeclarado`), sino lo que se MIDE comparando textos
 * (`cambioMedido`), que es la misma distinción que hace el diff.
 */
function contarConservados(
  tramos: ReadonlyArray<{ cambioMedido: "conservado" | "modificado" | "anadido" }>,
): number {
  return tramos.filter((t) => t.cambioMedido === "conservado").length;
}

/**
 * EL ESTADO DE UNA VARIANTE, con su orden de precedencia.
 *
 * `rechazada` (doctrina INNEGOCIABLE) va primero porque es la regla más dura que
 * hay. `invalida` va después y es su corrección del 2026-08-19: si a la variante
 * le falta una parte de su pieza o trae material inventado, no se puede servir
 * aunque toda la doctrina esté verde — no es la misma pieza.
 *
 * ⚠️ EL REPARTO **NO** INVALIDA, y la distinción es suya: él dijo «si una parte
 * se pierde, la variante es inválida». Un reparto deformado es otra cosa —
 * están todas las partes, pero con otro peso—, así que sale como instrucción NO
 * cumplida y se explica, sin tirar la pieza. Fundirlas dejaría un umbral de
 * tolerancia (`TOLERANCIA_DE_CUOTA_PP`, que NO está medido) decidiendo qué se
 * puede servir.
 */
function estadoDeLaVariante(
  estadoDelMotor: "aceptada" | "aceptada_con_reparos" | "rechazada",
  partes: JuicioDePartes | null,
): VarianteConstruida["estado"] {
  if (estadoDelMotor === "rechazada") return "rechazada";
  if (partes && (partes.desaparecidas.length > 0 || partes.inventadosSinPermiso.length > 0)) {
    return "invalida";
  }
  return "construida";
}

/** Por qué esa variante NO vale, en sus términos. `null` si vale. */
function porQueNoVale(partes: JuicioDePartes | null): string | null {
  if (!partes) return null;
  if (partes.desaparecidas.length > 0) {
    return (
      `Le FALTAN ${partes.desaparecidas.length} parte(s) de tu pieza: ${partes.desaparecidas
        .map((t) => `«${t}»`)
        .join(", ")}. Las tres variantes tienen que traer de todo; lo que cambia es cuánto.`
    );
  }
  if (partes.inventadosSinPermiso.length > 0) {
    return `Trae ${partes.inventadosSinPermiso.length} tramo(s) que tú no escribiste: ${partes.inventadosSinPermiso
      .map((t) => `«${t}»`)
      .join(", ")}.`;
  }
  if (partes.desproporcionadas.length > 0) {
    return `El reparto entre partes se ha deformado en: ${partes.desproporcionadas
      .map((t) => `«${t}»`)
      .join(", ")}.`;
  }
  return null;
}

function deNatacion(
  v: VarianteDeCalentamiento,
  tope: number | null,
  m: ResultadoModificacion,
): VarianteConstruida {
  const partes = m.verificacion.partes ?? null;
  return {
    tamano: v.tamano,
    etiqueta: v.etiqueta,
    papel: v.papel,
    estado: estadoDeLaVariante(m.estado, partes),
    porQueNo: porQueNoVale(partes),
    texto: m.textoDespues,
    objetivo: v.objetivo,
    total: m.totalDespues,
    unidad: "m",
    minutos: v.minutos,
    topeDeActivacion: tope,
    cumplida: m.verificacion.cumplida,
    verificacion: m.verificacion.detalle,
    partes,
    conservados: contarConservados(m.tramosDespues),
    tramos: m.tramosDespues.length,
    diff: m.diff.map((f) => ({
      antes: f.antes,
      despues: f.despues,
      cambio: f.cambio,
      cantidadAntes: f.metrosAntes,
      cantidadDespues: f.metrosDespues,
    })),
    comprobaciones: m.comprobaciones,
    motivoRechazo: m.motivoRechazo,
    resumenDelCambio: m.resumenDelCambio,
    loQueNoHeTocado: m.loQueNoHeTocado,
    porQue: v.porQue,
    paraQue: v.paraQue,
    procedencia: v.procedencia,
    avisos: [...v.avisos, ...m.avisos],
    coste: m.coste,
    latenciaMs: m.latenciaMs,
  };
}

function deBikeRun(
  v: VarianteDeCalentamiento,
  tope: number | null,
  m: ResultadoModificacionBikeRun,
): VarianteConstruida {
  const partes = m.verificacion.partes ?? null;
  return {
    tamano: v.tamano,
    etiqueta: v.etiqueta,
    papel: v.papel,
    estado: estadoDeLaVariante(m.estado, partes),
    porQueNo: porQueNoVale(partes),
    texto: m.textoDespues,
    objetivo: v.objetivo,
    total: m.totalDespues,
    unidad: "s",
    minutos: v.minutos,
    topeDeActivacion: tope,
    cumplida: m.verificacion.cumplida,
    verificacion: m.verificacion.detalle,
    partes,
    conservados: contarConservados(m.tramosDespues),
    tramos: m.tramosDespues.length,
    diff: m.diff.map((f) => ({
      antes: f.antes,
      despues: f.despues,
      cambio: f.cambio,
      cantidadAntes: f.segundosAntes,
      cantidadDespues: f.segundosDespues,
    })),
    comprobaciones: m.comprobaciones,
    motivoRechazo: m.motivoRechazo,
    resumenDelCambio: m.resumenDelCambio,
    loQueNoHeTocado: m.loQueNoHeTocado,
    porQue: v.porQue,
    paraQue: v.paraQue,
    procedencia: v.procedencia,
    avisos: [...v.avisos, ...m.avisos],
    coste: m.coste,
    latenciaMs: m.latenciaMs,
  };
}

/* ========================================================================== */
/* Lo que se le enseña al entrenador, en texto                                */
/* ========================================================================== */

/**
 * Las tres piezas construidas, en texto plano, con la pregunta abierta a la
 * vista. Sirve igual para un volcado y para el prompt del que planifica.
 *
 * Se escribe aquí y no en el script de eval porque el mismo texto lo va a
 * necesitar la pantalla: tenerlo en dos sitios es como se pierde el criterio.
 */
export function resumenDeLasVariantes(r: ResultadoVariantesConAgente): string {
  if (r.status !== "ok") return r.question ?? "No hay variantes que construir para este bloque.";
  const u = r.unidad;
  const l: string[] = [
    `Tres calentamientos construidos por el agente sobre TU pieza (${r.disciplineCode}, principal ${r.mainZone ?? "sin zona"}, ` +
      `nivel ${r.levelN != null ? `N${r.levelN}` : "no consta"}, factor ${r.factorNivel.toFixed(2)}).`,
    `Pieza de partida: ${r.totalDePartida ?? "?"} ${u}. Banda del peldaño [${r.banda!.min}, ${r.banda!.max}] ${u}, objetivo ${r.objetivoDelPeldano ?? "?"} ${u}.`,
    "",
  ];
  for (const v of r.variantes) {
    const vivas = v.partes
      ? `${v.partes.partes.length - v.partes.desaparecidas.length}/${v.partes.partes.length} partes vivas`
      : "partes sin medir";
    l.push(
      `· ${v.etiqueta.toUpperCase()} [${v.papel === "referencia" ? "REFERENCIA" : "excepción, exige motivo"}] — ` +
        `destino ${v.objetivo} ${u}, salió ${v.total ?? "?"} ${u}` +
        `${v.minutos != null ? ` (≈${v.minutos}')` : ""}` +
        ` · ${vivas}` +
        ` · ${v.conservados}/${v.tramos} tramos LITERALES` +
        ` · ${v.cumplida === true ? "instrucción CUMPLIDA" : v.cumplida === false ? "instrucción NO cumplida" : "no medible"}` +
        `${v.estado === "rechazada" ? " · ✖ RECHAZADA por doctrina dura" : ""}` +
        `${v.estado === "invalida" ? " · ✖ INVÁLIDA" : ""}`,
    );
    l.push(`    ${v.texto ?? "(no construida)"}`);
    if (v.porQueNo) l.push(`    ✖ por qué NO vale: ${v.porQueNo}`);
    if (v.resumenDelCambio) l.push(`    qué ha hecho: ${v.resumenDelCambio}`);
    l.push(`    verificación: ${v.verificacion}`);
    l.push("");
  }
  l.push(`POLÍTICA DE RECORTE APLICADA A LA CORTA: «${r.politicaDeRecorte}».`);
  l.push(`DECISIÓN PENDIENTE (suya): ${r.preguntaAbierta.pregunta}`);
  for (const [clave, texto] of Object.entries(r.preguntaAbierta.posturas)) {
    l.push(`  · ${clave}${clave === r.politicaDeRecorte ? " ← EL APLICADO" : ""}: ${texto}`);
  }
  l.push(`LO QUE NO ESTÁ EN DISPUTA: ${r.preguntaAbierta.loQueNoEstaEnDisputa}`);
  if (r.avisos.length > 0) {
    l.push("");
    for (const a of r.avisos) l.push(`AVISO: ${a}`);
  }
  return l.join("\n");
}
