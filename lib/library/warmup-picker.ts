/**
 * ELEGIR LA PIEZA DE CALENTAMIENTO PARA UN BLOQUE — por disciplina, tamaño y zona.
 *
 * El cuarto eslabón del circuito: "que quede asociado a la matriz de entrenos".
 *
 * QUÉ ESTABA ROTO (medido en BD el 2026-08-14): el selector de calentamiento de
 * la ficha del bloque listaba **todas** las piezas sin filtrar por nada salvo
 * `piece_kind` — un bloque de ciclismo ofrecía calentamientos de natación — y
 * sin ninguna señal de si la pieza le pega al bloque. El resultado se ve en los
 * datos: **340 bloques de bici y carrera comparten UNA sola pieza** y los 92
 * bloques de natación con calentamiento se reparten **4**. La cobertura del
 * 100% en bici/carrera es un espejismo: todos apuntan a la misma fila.
 *
 * ESTE MÓDULO NO ESCRIBE NADA. Ordena y anota; quien elige es el entrenador.
 * Es deliberado: la asociación es una decisión suya, y su histórico dice que el
 * foco técnico —lo que de verdad distingue una preparación de otra— **no
 * ordena** (r con el tamaño −0,109, p=0,341: cae en cualquier casilla). Una
 * máquina que eligiera "la mejor" estaría inventando un criterio que él no
 * tiene. Lo que sí se puede hacer, y es lo que se hace, es quitar de en medio
 * las que no encajan y decirle a cuánto queda cada una de lo que pide el
 * peldaño.
 */

import {
  numeroDeZona,
  pideActivacion,
  type DisciplinaConDoctrina,
  type RatiosDeRespaldo,
  type TipoDePiezaDelBloque,
} from "@/lib/library/warmup-doctrine";
import {
  ZONA_MINIMA_PARA_CONTAR_ACTIVACION_EN_EL_CATALOGO,
  bandaDelPeldano,
} from "@/lib/library/warmup-checks";

/** Una pieza candidata, con lo mínimo para juzgar si le pega a un bloque. */
export interface PiezaCandidata {
  id: string;
  name: string;
  /** Código de disciplina de la pieza. `null` = compartida (la rampa de bici/carrera). */
  disciplineCode?: string | null;
  /** Suma de `volume_meters` (natación) o `duration_seconds` (bici/carrera) de sus series. */
  totalAmount: number | null;
  /** Nº de series de la pieza. */
  nSeries: number;
  /** Nº de series marcadas como activación (`swim_role === 'preset'`). */
  nActivaciones: number;
  /**
   * CUÁNTAS VECES LA ESCRIBIÓ ÉL (`workout_sessions.historical_uses`).
   * `null`/ausente = no consta, y entonces no desempata (ver `valorarPiezas`).
   *
   * Las piezas `compuesto` la tienen a NULL **a propósito**: él nunca escribió
   * el conjunto, solo las series sueltas que lo forman
   * (`lib/library/piece-provenance.ts`). Ese NULL es información, no un hueco.
   */
  vecesEscrita?: number | null;
}

/**
 * El bloque para el que se busca calentamiento — la COORDENADA ENTERA.
 *
 * `mainZone` es OBLIGATORIO (`null` = «no consta», que no es lo mismo que
 * olvidarlo). Era opcional, y esa opcionalidad es media avería: fuera del agua la
 * zona ES el eje que decide la banda (su decisión del 2026-08-16), así que un
 * llamante que la omitiera recibía la banda de respaldo por ratio sin un solo
 * aviso — y juzgaba las piezas contra un rango que él no ha elegido.
 */
export interface BloqueDestino {
  disciplineCode: DisciplinaConDoctrina;
  /** Volumen/duración del principal de ESTE peldaño. */
  mainAmount: number | null | undefined;
  /** Zona del principal (`"Z4"`). `null` = no consta. */
  mainZone: string | null;
  /** Qué pieza se está eligiendo. Default `"warmup"`; en `"cooldown"` no hay banda. */
  kind?: TipoDePiezaDelBloque;
}

/** Por qué una pieza no sirve para este bloque. */
export type MotivoExclusion = "otra_disciplina";

/** Aviso: la pieza sirve, pero con un pero. */
export type AvisoEncaje =
  /** El principal es Z2+ y la pieza no trae ninguna serie de activación. */
  | "sin_activacion_y_la_pide"
  /** El principal es Z1 y la pieza trae activación (se le quitará al servirla). */
  | "activacion_que_sobra"
  /** No llega al objetivo ni entera, y crecer pide añadir series (no agrandarlas). */
  | "demasiado_pequena"
  /** Se pasa del techo de la banda: al servirla habrá que recortarla. */
  | "demasiado_grande";

export interface PiezaValorada {
  pieza: PiezaCandidata;
  /** true si la pieza es de otra disciplina (se excluye de la lista). */
  excluida: MotivoExclusion | null;
  /** Distancia absoluta entre el tamaño de la pieza y el objetivo del peldaño. `null` si no se pudo calcular. */
  desvio: number | null;
  /** Desvío como fracción del objetivo (0 = clavado). `null` si no se pudo calcular. */
  desvioRelativo: number | null;
  avisos: AvisoEncaje[];
}

/**
 * Valora una lista de piezas contra un bloque: excluye las de otra disciplina,
 * calcula a cuánto queda cada una del objetivo y anota los avisos de doctrina.
 *
 * Devuelve la lista ORDENADA: primero las que encajan (por desvío ascendente y,
 * A IGUAL DESVÍO, por las veces que él la escribió — ver `desempate`), después
 * las que solo tienen avisos, y al final las excluidas — que se devuelven
 * igualmente, marcadas, para que la UI pueda decidir si las esconde o las enseña
 * en gris. Nunca se borran en silencio: una pieza que desaparece sin explicación
 * es indistinguible de una consulta que falló.
 *
 * ── LA BANDA NO SE PASA: SE DEDUCE ──────────────────────────────────────────
 * Y ese es el arreglo. Antes la banda entraba por el tercer parámetro, así que
 * cada llamante tenía que ACORDARSE de inyectar la banda por zona de bici y
 * carrera: el reparto se acordaba (`configDelBloque`) y la ficha del bloque no
 * —pasaba `scalingConfigForDiscipline(...).config` crudo—, y la misma pieza
 * salía limpia en una pantalla y `demasiado_pequena` en la otra. Medido sobre
 * las filas reales el 2026-08-17: 35 de 502 bloques con dos veredictos.
 *
 * Ahora la banda la resuelve `bandaDelPeldano` a partir de la coordenada, que ya
 * viene entera en `bloque`. No hay forma de pasarla mal porque no hay forma de
 * pasarla: el tercer parámetro solo lleva los RATIOS de respaldo y su tipo
 * (`RatiosDeRespaldo`) no admite banda.
 */
export function valorarPiezas(
  piezas: readonly PiezaCandidata[],
  bloque: BloqueDestino,
  /** Ratios de respaldo a medida (tests, medición). Por defecto los de la disciplina. */
  ratiosDeRespaldo?: RatiosDeRespaldo,
): PiezaValorada[] {
  const banda =
    bandaDelPeldano(
      {
        disciplineCode: bloque.disciplineCode,
        mainZone: bloque.mainZone,
        kind: bloque.kind,
      },
      bloque.mainAmount,
      ratiosDeRespaldo,
    )?.banda ?? null;
  const objetivo = banda?.objetivo ?? null;
  const quiereActivacion = pideActivacion(bloque.mainZone);

  const valoradas = piezas.map<PiezaValorada>((pieza) => {
    const excluida = encajaDisciplina(pieza, bloque.disciplineCode)
      ? null
      : ("otra_disciplina" as const);

    const total = pieza.totalAmount;
    const desvio =
      objetivo != null && total != null && total > 0
        ? Math.abs(total - objetivo)
        : null;
    const desvioRelativo =
      desvio != null && objetivo != null && objetivo > 0 ? desvio / objetivo : null;

    const avisos: AvisoEncaje[] = [];
    if (quiereActivacion === true && pieza.nActivaciones === 0) {
      avisos.push("sin_activacion_y_la_pide");
    }
    if (quiereActivacion === false && pieza.nActivaciones > 0) {
      avisos.push("activacion_que_sobra");
    }
    if (banda != null && total != null && total > 0) {
      // LA BANDA TIENE DOS BORDES, Y LOS DOS AVISAN. Decisión suya del
      // 2026-08-30, literal: *«Tu banda es una banda: si 1.300 es el suelo,
      // 2.100 es el techo.»*
      //
      // Quedarse corta es un problema porque crecer NO es agrandar las
      // repeticiones (eso convierte un `6x25` de técnica en un `6x125`): es
      // AÑADIR series, y eso no se puede hacer sin inventar contenido suyo.
      if (total < banda.min) avisos.push("demasiado_pequena");

      // ── POR QUÉ EL TECHO NO ESTABA, Y POR QUÉ ENTRA COMO AVISO ────────────
      // Aquí decía que pasarse «ya NO es un problema de encaje» porque el
      // escalado de nivel la baja con su mecánica (b). Es CIERTO —medido el
      // 2026-08-30 sobre los 80 bloques que hoy cuelgan de una pieza que se
      // pasa: los 80 se sirven DENTRO de banda después de `ajustarCalentamiento`
      // (el bloque 136 recibe 1.500 m, no los 3.900 m que dice su puntero)—,
      // pero contesta a otra pregunta. Que se pueda recortar no dice que
      // convenga colgarla: una pieza de 3.900 m servida como 1.500 es una pieza
      // distinta de la que él escribió, y el bloque acaba apuntando a algo que
      // nunca va a recibir entero.
      //
      // Por eso es un AVISO y no un veto, que es la diferencia que importa:
      //   · la pieza NO se excluye — sigue en el desplegable y él puede
      //     elegirla (su decisión del 2026-08-17: *«podemos generar varios
      //     calentamientos: más largos, más cortos, incluso más de 2.100»*, y
      //     para eso está `DeclaracionDeBanda` en la doctrina);
      //   · el reparto solo deja de PROPONERLA cuando hay alguna limpia, y si
      //     no la hay sigue proponiendo la menos mala (`proponerReparto`).
      // Así no se repite el fallo que arregló restaurar la (b): nada se queda
      // sin pieza por pasarse de grande.
      if (total > banda.max) avisos.push("demasiado_grande");
    }

    return { pieza, excluida, desvio, desvioRelativo, avisos };
  });

  return valoradas.sort((a, b) => {
    if ((a.excluida != null) !== (b.excluida != null)) return a.excluida ? 1 : -1;
    if (a.avisos.length !== b.avisos.length) return a.avisos.length - b.avisos.length;
    if ((a.desvio == null) !== (b.desvio == null)) return a.desvio == null ? 1 : -1;
    if (a.desvio != null && b.desvio != null && a.desvio !== b.desvio) {
      return a.desvio - b.desvio;
    }
    return desempate(a.pieza, b.pieza);
  });
}

/**
 * EL DESEMPATE — «gana la forma que él MÁS REPITE».
 *
 * ── POR QUÉ HACE FALTA UNO, MEDIDO ──────────────────────────────────────────
 * En natación la banda es ABSOLUTA desde su calibración del 2026-08-16
 * (1.300-2.100, objetivo 1.600), así que el objetivo NO se mueve con el
 * principal: medido sobre las filas reales el 2026-08-29 con la zona fija en Z4
 * y el principal en 400 / 800 / 1.200 / 2.000 / 3.000 / 5.000 m, salen **las
 * mismas 27 candidatas sin aviso y el mismo desvío 0** en los seis casos. El
 * empate no es un caso raro: es el caso NORMAL. Para un principal cualquiera,
 * **5 piezas empatan a desvío 0** (las cinco de 1.600 m).
 *
 * Sin desempate, quien ganaba el empate era el ORDEN DEL ARRAY — es decir, el
 * `order("name")` de la query. Y eso tiene consecuencia: la que salía primera
 * (`0aa757ee`) él la escribió **una vez**, y en el mismo empate estaba
 * `510bd620`, que escribió **cuatro**.
 *
 * ── LA REGLA ES SUYA, NO SE INVENTA AQUÍ ────────────────────────────────────
 * Está aprobada por él y escrita en la migración del reenganche
 * (`20260812181644_reattach_swim_blocks_to_whole_warmups.sql`), literal:
 *
 *   «gana la forma que él MÁS REPITE (`historical_uses`), y el desempate es la
 *    cercanía de tamaño. Por eso 82 bloques caen sobre 3 formas y no sobre 46:
 *    **repetir lo que él repite es parte de la doctrina, no un atajo**.»
 *
 * ⚠️ EL ORDEN NO ES EL DE LA MIGRACIÓN, Y ES A PROPÓSITO. Allí manda
 * `historical_uses` y el tamaño desempata; aquí manda el TAMAÑO (la banda, su
 * calibración VIGENTE del 2026-08-16, cuatro días posterior) y `historical_uses`
 * desempata. Es la lectura conservadora: no toca ni un veredicto de banda, solo
 * decide entre las que la banda ya declaró igual de buenas. **Invertir los dos
 * es una pregunta para él**, no una decisión de este módulo.
 *
 * Efecto medido sobre los 162 bloques de natación (2026-08-29): cambia la
 * primera de la lista en 162, y en 142 a una que él escribió MÁS veces; en 20 a
 * una escrita las mismas veces (ahí decide el nº de series); en NINGUNO a una
 * escrita menos.
 *
 * `nSeries` desempata lo que `vecesEscrita` deja empatado porque el nº de series
 * ES su mecanismo del tamaño (*«un calentamiento grande se hace añadiendo
 * series»*, r=0,532): a igual tamaño y misma frecuencia, la de más partes es la
 * más entera. Y el `id` cierra el orden para que sea TOTAL: una lista que se
 * reordena sola entre dos refrescos no se puede confiar.
 */
function desempate(a: PiezaCandidata, b: PiezaCandidata): number {
  const va = a.vecesEscrita ?? 0;
  const vb = b.vecesEscrita ?? 0;
  if (va !== vb) return vb - va;
  if (a.nSeries !== b.nSeries) return b.nSeries - a.nSeries;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * ¿Es esta pieza de la disciplina del bloque?
 *
 * `disciplineCode == null` = pieza COMPARTIDA y vale para todas: así está en BD
 * la rampa de bici/carrera (`discipline_id` NULL, enganchada a los 340 bloques
 * de ambas). No es un dato que falte: es el modelo.
 */
export function encajaDisciplina(
  pieza: Pick<PiezaCandidata, "disciplineCode">,
  disciplineCode: string,
): boolean {
  if (pieza.disciplineCode == null) return true;
  return pieza.disciplineCode === disciplineCode;
}

/** Texto listo para pintar de cada aviso. */
export const AVISO_ENCAJE_LABELS: Record<AvisoEncaje, string> = {
  sin_activacion_y_la_pide:
    "El principal no es Z1: esta pieza no trae serie de activación.",
  activacion_que_sobra:
    "El principal es Z1: la activación de esta pieza no se servirá (Z1 no lleva).",
  demasiado_pequena: "Se queda corta para el tamaño de este peldaño.",
  demasiado_grande: "Se pasa del techo de tu banda: al servirla habrá que recortarla.",
};

/**
 * Zona a la que llega una pieza, leída de la zona más alta que toque su texto.
 * Se usa para decidir si una pieza SIN `swim_role` relleno tiene activación de
 * facto — 48 de las 182 series de calentamiento en BD lo tienen a NULL.
 *
 * El umbral (2) ya NO está escrito aquí: vive en `warmup-checks.ts`, pegado al
 * otro umbral de activación (3, el del juez), para que la contradicción entre los
 * dos se lea de un vistazo. **El valor no cambia** — cuál de los dos cede es
 * decisión del entrenador, no del código.
 */
export function tocaZonaDeActivacion(
  zonasDeLasSeries: readonly (string | null | undefined)[],
): boolean {
  return zonasDeLasSeries.some((z) => {
    const n = numeroDeZona(z);
    return n !== null && n >= ZONA_MINIMA_PARA_CONTAR_ACTIVACION_EN_EL_CATALOGO;
  });
}

/**
 * Las zonas que menciona un texto de serie (`6x20"Z7/1'40suave` → `["Z7"]`).
 *
 * `session_segments` NO tiene columna de zona: la zona vive DENTRO de la
 * notación que escribe el entrenador. Sin esta lectura, `tocaZonaDeActivacion`
 * no tenía de dónde sacar su entrada — y por eso llevaba desde que se escribió
 * sin un solo llamante.
 */
export function zonasDelTexto(texto: string | null | undefined): string[] {
  if (!texto) return [];
  return texto.match(/Z\s?(?:10|[1-9])/gi)?.map((z) => z.replace(/\s/g, "")) ?? [];
}

/** Una serie de una pieza, con lo justo para saber si es de activación. */
export interface SerieDePieza {
  /** `session_segments.swim_role`. `'preset'` = activación declarada (natación). */
  swimRole?: string | null;
  /** `custom_description` — la notación del entrenador. */
  texto?: string | null;
}

/**
 * CUÁNTAS SERIES DE ACTIVACIÓN tiene una pieza — en las TRES disciplinas.
 *
 * Existe porque `PiezaCandidata.nActivaciones` se venía rellenando con una sola
 * señal, `swim_role === 'preset'`, que es de NATACIÓN por definición: la propia
 * columna lo declara («NULL = … o no es de natación»), y `saveWarmupsToLibrary`
 * la deja a NULL a propósito fuera del agua. Consecuencia medida sobre las filas
 * reales: NINGUNA pieza de bici o carrera podía tener activación, así que los
 * 206 de 226 bloques de carrera con principal Z2+ salían todos con el aviso
 * «esta pieza no trae serie de activación» — un aviso que sale en el 91% de los
 * casos no informa de nada, y encima era falso: el catálogo tiene ocho piezas de
 * carrera cuyo `piece_kind` es literalmente `activation`.
 *
 * Tres señales, de la más explícita a la más indirecta:
 *   1. `swim_role === 'preset'` — la declaración serie a serie (natación).
 *   2. `piece_kind === 'activation'` — la pieza ENTERA es una activación. Es lo
 *      que dice el modelo desde que el calentamiento se partió en dos actos
 *      (migración 20260805190000), y vale para las tres disciplinas.
 *   3. `tocaZonaDeActivacion` sobre las zonas que menciona el texto — la red
 *      para las piezas que no declaran ni una cosa ni la otra.
 */
export function contarActivaciones(pieza: {
  pieceKind?: string | null;
  series: readonly SerieDePieza[];
}): number {
  const declaradas = pieza.series.filter((s) => s.swimRole === "preset").length;
  if (declaradas > 0) return declaradas;
  if (pieza.pieceKind === "activation") return Math.max(1, pieza.series.length);
  const zonas = pieza.series.flatMap((s) => zonasDelTexto(s.texto));
  return tocaZonaDeActivacion(zonas) ? 1 : 0;
}
