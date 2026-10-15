"use client";

/**
 * LA MATRIZ DE UNA CELDA, EN PANTALLA. Se mira Y SE ESCRIBE.
 *
 * Filas hacia el esfuerzo más CONCENTRADO a volumen fijo; columnas subiendo la
 * DOSIS. Bajar por una columna es el mismo volumen más apretado, y eso se
 * consigue de DOS maneras: trozos más largos o menos descanso (su corrección
 * del 2026-08-19, «es la opción 1 pero en la columna, o sea hacia abajo, porque
 * es más concentrado manteniendo volumen»).
 *
 * ── LA FILA NO SE ROTULA (él, 2026-08-20) ──────────────────────────────────
 * *«Quitar la columna de "trozos de", no me sirve y queda falta.»*
 *
 * La rejilla tuvo una columna a la izquierda que ponía nombre a cada fila. Al
 * principio contaba trozos («12 trozos») y él la cortó —*«no quiero que ponga el
 * número de trozos: ¿cómo lo va a medir en series mixtas de más de una cosa?»*—;
 * pasó entonces a decir el TAMAÑO del trozo (`≈41 m`) y ha cortado también eso.
 * Dos intentos, dos rechazos: **una fila no se identifica con una cifra**.
 *
 * Lo que la identifica es lo que hay dentro, escrito como lo escribe él. Por eso
 * el descanso baja a la CASILLA (ver `descansoDeCasilla`): ahí es donde de
 * verdad distingue, y ahí es exacto —el descanso relativo se conserva a lo largo
 * de la fila, pero el absoluto sube con el trozo, así que un rótulo de fila solo
 * podía decir el de la primera columna—.
 *
 * Medido sobre el catálogo entero antes de quitarla (472 celdas · 3.884 filas):
 * sin descanso en la casilla hay **1.840 pares de filas que se pintan idénticas**;
 * con el descanso dentro quedan **5**, en 5 celdas. La columna no era lo que
 * sostenía la lectura: el descanso sí.
 *
 * Cada casilla —llena o hueca— abre el panel «Escribir un entreno»
 * (`escribir-entreno-panel.tsx`), la única puerta para meter un entreno, y le
 * dice QUÉ casilla es y qué peldaños la ocupan: guardar escribe en ESA casilla
 * (hasta el 2026-10-14 escribía siempre el peldaño 1 y bajaba solo a los otros
 * niveles). El panel de la rejilla no guarda por su cuenta ni premarca.
 *
 * La escalera vive DENTRO de la rejilla (su corrección, 2026-08-16), así que se
 * marcan TODOS sus peldaños vía `matriz.peldanosUbicados` — no solo la semilla —
 * y los que no caben van LISTADOS debajo: un entreno suyo que la rejilla no
 * puede representar dice más de la rejilla que del entreno.
 *
 * LA VOZ: la pantalla habla de TÚ al entrenador; los comentarios, en tercera
 * persona. Falso amigo: «su atleta» se queda en tercera.
 *
 * Contrato visual copiado de `import-tp-grid.tsx` (estados distintos por
 * casilla, huecos en blanco, nada aprobado por defecto). El contrato, no el
 * componente: sus ejes son otros.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Target } from "lucide-react";

import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";
import { CopiarCasilla } from "@/components/library/copiar-casilla";
import {
  CrecerRejillaDialog,
  type PeticionDeCrecimiento,
} from "@/components/library/crecer-rejilla-dialog";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";
import type { MetricaDeZona } from "@/lib/library/casilla-a-estructura";
import {
  casillasDeFila,
  dosisDeColumnaNueva,
} from "@/lib/library/crecer-rejilla";
import { plazasLibres, PROCEDENCIA_TOPE_ESPINA } from "@/lib/library/tope-espina";
import type {
  EmpateDeSalida,
  HuecoUbicado,
  MatrizCeldaOk,
  PeldanoEnLaMatriz,
} from "@/lib/library/matriz-celda";
import type { BlancoPinchado } from "@/components/library/progresion-blanco-dialog";
import type { EslabonEnConstruccion } from "@/lib/library/progresiones-de-celda";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import {
  esCompuesta,
  notacionDeCasilla,
  notacionDeDescanso,
  piezaEfectiva,
  type MatrixCell,
} from "@/lib/workouts/cell-matrix";
import { notacionDeDosis, notacionDeVolumen } from "@/lib/workouts/grano";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** `0.028` → `"2,8"`. La coma decimal la pone `formatNumber` (fuente única). */
function pct(x: number, decimales = 1): string {
  return formatNumber(x * 100, decimales);
}

/**
 * Una dosis en la unidad de la celda, escrita como la escribe ÉL.
 *
 * En metros no hay nada que hacer (`1300`). En SEGUNDOS sí: su notación es
 * `1'`, `2'`, `40"`, `1'30"` — nunca `60 s` y nunca `1h` (medido: cero entrenos
 * suyos con horas; siete escritos en minutos de 60 para arriba, `60'` … `135'`).
 *
 * La regla vive en `lib/workouts/cell-matrix.ts` porque los avisos que se pintan
 * al lado de esta tabla se escriben en `matriz-celda.ts`, que no puede importar
 * un componente cliente: dos formateadores para la misma unidad en la misma
 * tabla es la divergencia silenciosa que este código ya pagó con las dos
 * tolerancias de volumen. Aquí solo se reexporta con el nombre de la casa.
 */
export function dosis(valor: number, unidad: "m" | "s"): string {
  return notacionDeDosis(valor, unidad);
}

/**
 * Un VOLUMEN (el total de una columna o de una casilla), no una repetición.
 *
 * La diferencia con `dosis` es solo la unidad escrita. Dentro de una casilla la
 * repetición va pegada a la zona y no lleva unidad —`8x200Z4`, `16x1'Z4`, que es
 * como él lo escribe—, pero un total suelto en una cabecera necesita decir de
 * qué habla: `1400 m`. En tiempo no hace falta, porque su propia notación ya la
 * lleva dentro (`48'` no se puede confundir con metros).
 */
function volumen(valor: number, unidad: "m" | "s"): string {
  return notacionDeVolumen(valor, unidad);
}

/**
 * El estado lleva SIEMPRE el `para` del entreno al que pertenece. Así, cuando
 * cambia `workoutId`, la pantalla vuelve a «cargando» sin un `setState`
 * síncrono dentro del efecto (que dispara renders en cascada): lo que había es
 * de otro entreno y se descarta al renderizar, no al montar.
 */
type EstadoPanel =
  | { fase: "cargando"; para: number }
  | { fase: "error"; para: number; mensaje: string }
  | { fase: "listo"; para: number; vista: MatrizDeCeldaVista };

/**
 * LO QUE LA REJILLA NECESITA SABER DE LAS PROGRESIONES.
 *
 * Todo entra por aquí y nada se guarda dentro del panel: el modo vive POR
 * ENCIMA del conmutador de nivel (`cell-levels-screen.tsx`) porque sus
 * progresiones cruzan niveles, y el panel se remonta entero al cambiar de
 * nivel. Ver `use-progresiones-de-celda.ts`.
 */
export interface ModoProgresionEnRejilla {
  /** Está encadenando: el clic en una casilla la mete en la cadena, no abre el editor. */
  activo: boolean;
  /** `workouts.id` → nº de orden de la progresión que está EN PANTALLA. */
  orden: ReadonlyMap<number, number>;
  /**
   * LA HUELLA PERMANENTE: `workouts.id` → en cuántas progresiones guardadas
   * está. Se pinta siempre, haya modo o no, y va en la ESQUINA — un cuarto
   * canal que no pelea con los tres estados que ya tiene la casilla.
   */
  huella: ReadonlyMap<number, number>;
  /** Ha pinchado un peldaño suyo estando en modo. */
  onEncadenar: (e: EslabonEnConstruccion) => void;
  /** Ha pinchado una casilla en blanco (hueco o propuesta) estando en modo. */
  onBlanco: (b: BlancoPinchado) => void;
  /** Cuántos peldaños lleva la cadena: para poder decir «entra como paso N». */
  pasosEnCadena: number;
}

export function CellMatrixPanel({
  workoutId,
  modo,
  onUnidad,
}: {
  workoutId: number;
  /** Sin esto la rejilla se comporta exactamente como siempre. */
  modo?: ModoProgresionEnRejilla;
  /**
   * La unidad medida de la celda, hacia arriba. La barra de la progresión la
   * necesita para escribir `+150 m` o `+15'`, y tiene que salir de la MISMA
   * medida que pinta la rejilla — dos formateadores para la misma unidad en la
   * misma pantalla es la divergencia silenciosa que este módulo ya pagó.
   */
  onUnidad?: (unidad: "m" | "s") => void;
}) {
  const router = useRouter();
  const escribir = useEscribirEntreno();
  const [estado, setEstado] = React.useState<EstadoPanel>({ fase: "cargando", para: workoutId });
  /**
   * REFRESCAR DE VERDAD. Sube uno cada vez que se guarda, y el efecto vuelve a
   * pedir la matriz.
   *
   * Hace falta ADEMÁS de `router.refresh()`, y las dos cosas por motivos
   * distintos. La rejilla no la pinta el servidor: sale de una acción que se
   * llama desde el cliente, así que un `revalidatePath` no la alcanza — y el de
   * `upsertCatalogCell` es `revalidatePath("/library", "page")`, que además NO
   * llega a las rutas anidadas como `/library/blocks/123` (para eso haría falta
   * `"layout"`). Este contador es lo que hace que la tabla enseñe lo guardado;
   * `router.refresh()` es lo que pone al día la ESCALERA de arriba, que sí la
   * pinta el servidor. Ya ha pasado dos veces en esta casa que una escritura no
   * se veía; no se repite ninguna de las dos.
   */
  const [recarga, setRecarga] = React.useState(0);
  /** El crecimiento que se está mirando (columna nueva o fila). `null` = ninguno. */
  const [creciendo, setCreciendo] = React.useState<PeticionDeCrecimiento | null>(null);

  React.useEffect(() => {
    let vivo = true;
    proponerMatrizCelda({ workout_id: workoutId })
      .then((res) => {
        if (!vivo) return;
        setEstado(
          res.ok
            ? { fase: "listo", para: workoutId, vista: res.data }
            : { fase: "error", para: workoutId, mensaje: res.error },
        );
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        // «La consulta falló» NUNCA se sirve como «no hay datos».
        console.error("[CellMatrixPanel] fallo pidiendo la matriz:", err);
        setEstado({
          fase: "error",
          para: workoutId,
          mensaje: "No se pudo calcular la rejilla de esta celda.",
        });
      });
    return () => {
      vivo = false;
    };
  }, [workoutId, recarga]);

  /* ── LA UNIDAD, HACIA ARRIBA ────────────────────────────────────────────
     En un efecto y no en el render: avisar al padre durante el render es
     escribir en su estado mientras se está pintando, y React lo castiga con un
     bucle. Se manda solo cuando la medida cambia de verdad. */
  const unidadMedida =
    estado.fase === "listo" && estado.vista.matriz.medible
      ? estado.vista.matriz.semilla.unidad
      : null;
  React.useEffect(() => {
    if (unidadMedida && onUnidad) onUnidad(unidadMedida);
  }, [unidadMedida, onUnidad]);

  if (estado.fase === "cargando" || estado.para !== workoutId) {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-4 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Midiendo la celda…
      </div>
    );
  }

  if (estado.fase === "error") {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>{estado.mensaje}</span>
      </div>
    );
  }

  const { matriz, coordenada, peldanos, metrica } = estado.vista;

  if (!matriz.medible) {
    return (
      <div className="rounded-md border bg-muted/20 px-3 py-2.5">
        <p className="text-sm font-medium text-foreground">
          Esta celda no se puede poner en rejilla todavía
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{matriz.motivo}</p>
      </div>
    );
  }

  /**
   * LA TABLA ES LA PANTALLA (su corrección del 2026-08-16, viéndola: «estás
   * metiendo cosas dentro de cosas… todo lo de la derecha es mucho más difícil
   * de lo que es: una tabla con filas y columnas con los entrenos y listo»).
   *
   * Orden, y no se toca: TABLA → lo que no cabe → leyenda → contexto plegado.
   * La leyenda va DEBAJO porque encima empujaría la rejilla hacia abajo, que es
   * exactamente lo que él cortó.
   */
  /**
   * TOCAR UNA CASILLA ABRE EL PANEL DE ESCRIBIR, con la casilla y los peldaños
   * que ya la ocupan. Sale de lo ya leído: ni una consulta más.
   */
  function abrirCasilla(c: { fila: number; col: number; notacion: string }) {
    if (!escribir || estado.fase !== "listo") return;
    const { matriz: m, coordenada: co } = estado.vista;
    if (!m.medible) return;
    escribir.abrir({
      coordenada: {
        disciplina: co.disciplina,
        zona: co.zona,
        objetivo: co.objetivo,
        objetivoNombre: co.objetivoNombre,
        nivel: co.nivel,
        blockId: co.blockId,
      },
      casilla: {
        ...c,
        peldanos: m.peldanosUbicados
          .filter((u) => u.casilla?.fila === c.fila && u.casilla?.col === c.col)
          .filter((u): u is typeof u & { indice: number } => typeof u.indice === "number")
          .map((u) => ({ indice: u.indice, texto: u.texto })),
      },
      semillaRejilla: workoutId,
      // La tabla vuelve a leer (la pinta el cliente) y la escalera de arriba
      // también (esa la pinta el servidor). Ver `recarga`.
      onGuardado: () => setRecarga((n) => n + 1),
    });
  }

  return (
    <div className="space-y-3">
      <Rejilla
        matriz={matriz}
        zona={coordenada.zona}
        disciplina={coordenada.disciplina}
        metrica={metrica}
        peldanos={peldanos}
        nivel={coordenada.nivel}
        semilla={workoutId}
        modo={modo}
        onEditar={abrirCasilla}
        onCrecer={setCreciendo}
      />

      {/* PEGADO A LA TABLA, y por eso va antes que «lo que no cabe»: es lo que
          explica los botones que acaban de verse (o su ausencia). El orden del
          resto —lo que no cabe → leyenda → contexto plegado— no se toca. */}
      <PorQueNoCrece matriz={matriz} zona={coordenada.zona} peldanos={peldanos} />

      <FueraDeLaRejilla matriz={matriz} />

      <DescansoSinContar matriz={matriz} zona={coordenada.zona} nivel={coordenada.nivel} />

      <Leyenda matriz={matriz} />

      <details className="group">
        <summary className="cursor-pointer text-xs text-muted-foreground pointer-coarse:py-3.5 hover:text-foreground">
          De dónde sale esta rejilla
          {matriz.avisos.length > 0
            ? ` · ${matriz.avisos.length} ${matriz.avisos.length === 1 ? "aviso" : "avisos"}`
            : ""}
        </summary>
        <div className="mt-2 space-y-3">
          <Semilla matriz={matriz} nivel={coordenada.nivel} peldanos={peldanos} />
          <Parametros matriz={matriz} />
          <Avisos avisos={matriz.avisos} />
        </div>
      </details>

      {/* CRECER LA REJILLA. La clave lleva la petición por el mismo motivo que
          la del editor lleva la casilla: React conserva el estado de un
          componente que se re-renderiza, y sin ella el cartel de la fila 3
          seguiría enseñando el plan de la fila 1. */}
      {creciendo ? (
        <CrecerRejillaDialog
          key={
            creciendo.modo === "fila"
              ? `fila:${creciendo.fila}:${recarga}`
              : `col:${creciendo.sentido}:${recarga}`
          }
          workoutId={workoutId}
          peticion={creciendo}
          onCerrar={() => setCreciendo(null)}
          onEscrito={() => {
            setRecarga((n) => n + 1);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Por qué la rejilla NO puede crecer por ahí                                  */
/* -------------------------------------------------------------------------- */

/**
 * CUANDO NO HAY BOTÓN, LA RAZÓN. Una línea, en el tono de la tabla.
 *
 * ── Por qué no un botón desactivado ─────────────────────────────────────────
 * Porque un botón que se sabe que no puede funcionar sigue siendo un botón: se
 * pulsa, no pasa nada y hay que adivinar por qué. Aquí el control desaparece y
 * su motivo se escribe, que es lo que él puede leer y contradecir.
 *
 * ── Y el tope de la celda se dice SIEMPRE que estorbe ───────────────────────
 * Medido sobre el catálogo entero el 2026-08-21 (3.419 entrenos, 475 bloques,
 * paginando porque PostgREST corta en 1.000 sin avisar): **305 de los 475
 * bloques (64,2%) ya tienen sus diez peldaños**, incluidas sus dos celdas de
 * referencia —los diez `10x2'Z4` de carrera·Z4·N1 (bloque 23) y
 * natación·Z7·N10 (bloque 214)—. En el 64% del catálogo la rejilla no puede
 * crecer HOY, y no por la doctrina de la rejilla sino por un candado de la base
 * de datos que se escribió cuando una celda era una escalera de diez peldaños y
 * no una matriz. Callarlo dejaría la pantalla pareciendo rota; decirlo lo pone
 * donde tiene que estar, que es en su mesa.
 */
function PorQueNoCrece({
  matriz,
  zona,
  peldanos,
}: {
  matriz: MatrizCeldaOk;
  zona: string;
  peldanos: number;
}) {
  const libres = plazasLibres(peldanos);
  if (libres === 0) {
    return (
      <p className="text-xs leading-snug text-muted-foreground">
        {`Esta celda ya tiene sus ${peldanos} peldaños, así que la rejilla no puede crecer: ${PROCEDENCIA_TOPE_ESPINA}.`}
      </p>
    );
  }

  const arriba = dosisDeColumnaNueva(matriz, "arriba");
  const abajo = dosisDeColumnaNueva(matriz, "abajo");
  // CADA FRASE SE SOSTIENE SOLA. Ponía «Por debajo tampoco», y al pintarse sin
  // la de arriba delante —el caso normal: hacia arriba casi siempre cabe— se
  // leía un «tampoco» sin nada a lo que referirse.
  const motivos = [
    !arriba.cabe ? `Por encima no cabe otra columna: ${arriba.motivo}.` : null,
    !abajo.cabe ? `Por debajo no cabe otra columna: ${abajo.motivo}.` : null,
  ].filter((x): x is string => x !== null);
  // Ninguna fila con casillas que escribir: se dice UNA vez, no fila a fila.
  const filasQuePueden = matriz.esqueleto.rows.filter(
    (_r, i) => casillasDeFila(matriz, zona, i + 1).casillas.length > 0,
  ).length;
  if (motivos.length === 0 && filasQuePueden > 0) return null;

  return (
    <div className="space-y-0.5">
      {motivos.map((m) => (
        <p key={m} className="text-xs leading-snug text-muted-foreground">
          {m}
        </p>
      ))}
      {filasQuePueden === 0 ? (
        <p className="text-xs leading-snug text-muted-foreground">
          Ninguna fila tiene casillas que progresar: o ya tienes un entreno en cada una, o la
          rejilla no propone forma donde están vacías.
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* De qué entreno se ha partido, y si cabe en su propia matriz                 */
/* -------------------------------------------------------------------------- */

function Semilla({
  matriz,
  nivel,
  peldanos,
}: {
  matriz: MatrizCeldaOk;
  nivel: number;
  peldanos: number;
}) {
  const s = matriz.semilla;
  const cabe = matriz.semillaEnLaMatriz;

  return (
    <div className="space-y-1">
      {/* «TU ENTRENO» SOLO SI LO ES. La columna base sale del peldaño que él
          pulsa, y ese peldaño puede haberlo propuesto la IA — en natación·Z1 lo
          son los 20. Decir «partiendo de tu entreno» encima de un texto que no
          escribió es la firma falsa más visible de esta pantalla. */}
      <p className="text-xs text-muted-foreground">
        {s.suya ? "Partiendo de tu entreno" : "Partiendo de un entreno propuesto por la IA"} · N
        {nivel} · {peldanos} {peldanos === 1 ? "peldaño" : "peldaños"} en la celda
      </p>
      <code className="block break-words font-mono text-xs leading-snug text-foreground">
        {s.texto}
      </code>
      <p className="text-xs text-muted-foreground">
        {/* TAMAÑO DE TROZO, no recuento ni decimal pelado — la misma vara que el
            eje de filas de la tabla, para que su entreno y la fila donde cae se
            lean en la misma unidad. `s.piezas` era el recuento literal (6 en un
            `2x(3x50)`) y `continuidad 0,167` el número crudo del motor. */}
        <span className="tabular-nums">{volumen(s.volumen, s.unidad)}</span> en zona · trozos de{" "}
        <span className="tabular-nums">
          ≈{volumen(Math.round(piezaEfectiva({ volume: s.volumen, continuity: s.continuidad })), s.unidad)}
        </span>
        {" · "}
        {/* CONTENCIÓN: cuántos de sus peldaños tienen FILA (no casilla — son
            cosas distintas, y confundirlas convierte un hueco normal del eje de
            volumen en un fallo del eje de filas). */}
        <span>
          {matriz.contencion.conFila} de {matriz.contencion.medibles} con fila
        </span>
        {s.volumenSegunComposicion !== undefined ? (
          <>
            {" "}
            ·{" "}
            <span className="text-amber-700 dark:text-amber-500">
              la composición lee {volumen(s.volumenSegunComposicion, s.unidad)}
            </span>
          </>
        ) : null}
      </p>
      {/* LA COMPROBACIÓN QUE NADIE HACÍA: ¿cabe su entreno en la rejilla
          construida para él? Las dos ramas se ven; no es un cartel decorativo. */}
      <p
        className={cn(
          "inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs",
          cabe
            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : "bg-amber-500/10 text-amber-700 dark:text-amber-500",
        )}
      >
        <Target className="size-3" aria-hidden />
        {cabe
          ? `De aquí parte la rejilla: fila ${cabe.fila} · columna ${cabe.col}`
          : s.suya
            ? "La rejilla no contiene tu propio entreno"
            : "La rejilla no contiene el entreno del que parte"}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Los parámetros — cada uno con de dónde sale                                 */
/* -------------------------------------------------------------------------- */

function Parametros({ matriz }: { matriz: MatrizCeldaOk }) {
  const p = matriz.parametros;
  const u = matriz.semilla.unidad;
  const items: Array<{ etiqueta: string; valor: string; procedencia: string }> = [
    // «grano» era la palabra del motor, no la de un vestuario. Lo que dice de
    // verdad es de cuánto en cuánto suben las repeticiones: en natación, el
    // largo de la piscina.
    { etiqueta: "múltiplo", valor: dosis(p.quantum.valor, u), procedencia: p.quantum.procedencia },
    {
      etiqueta: "repetición mín.",
      valor: dosis(p.minPiece.valor, u),
      procedencia: p.minPiece.procedencia,
    },
    {
      etiqueta: "repetición máx.",
      valor: dosis(p.maxPiece.valor, u),
      procedencia: p.maxPiece.procedencia,
    },
    { etiqueta: "repes máx.", valor: `<${p.maxReps.valor + 1}`, procedencia: p.maxReps.procedencia },
    { etiqueta: "escalón", valor: `+${pct(p.escalon.valor)}%`, procedencia: p.escalon.procedencia },
    { etiqueta: "filas", valor: String(p.filas.valor), procedencia: p.filas.procedencia },
    {
      // El TECHO del eje de volumen. «Sin medir» se escribe, no se deja en
      // blanco: un hueco se lee como «no tiene», y no es lo mismo.
      etiqueta: "techo del nivel",
      valor: p.techoVolumen.valor === null ? "sin medir" : volumen(p.techoVolumen.valor, u),
      procedencia: p.techoVolumen.procedencia,
    },
  ];

  /* ── DE QUIÉN SON LOS ENTRENOS DE LOS QUE SALEN ESTOS NÚMEROS ─────────────
     Esta línea decía «medidos de TUS entrenos en esta celda», siempre, y era
     falsa en 150 de las 475 rejillas del catálogo — en 122 no hay ni un peldaño
     suyo. Natación·Z1 entera es de máquina y la pantalla se la firmaba a él.

     La redacción no es nueva: «propuesto por la IA» es la que ya usa la hoja del
     catálogo (`catalog-map.tsx`) desde su decisión del 2026-08-16, cuando dijo
     de las etiquetas de procedencia que *«no haya dueños y tal; puede estar si
     lo ha propuesto el agente o lo ha hecho el entrenador, y punto»*. Ahí ya se
     comprobó que un tono de acusación se lee como un reproche. Y por eso mismo
     los «sin determinar» van con los propuestos: para revisarlos son lo mismo. */
  const proc = matriz.procedencia;
  const deQuien =
    proc.propuestos === 0
      ? "Parámetros, medidos de tus entrenos en esta celda"
      : proc.suyos === 0
        ? proc.total === 1
          ? "Parámetros, medidos del único entreno de esta celda — que lo propuso la IA, no lo escribiste tú"
          : `Parámetros, medidos de los ${proc.total} entrenos de esta celda — los propuso la IA, no los escribiste tú`
        : `Parámetros, medidos de los ${proc.total} entrenos de esta celda: ${proc.suyos} tuyos y ` +
          `${proc.propuestos} propuestos por la IA`;

  return (
    <div>
      <p className="mb-1 text-xs text-muted-foreground">{deQuien}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <li
            key={i.etiqueta}
            title={i.procedencia}
            className="cursor-help rounded border bg-background px-1.5 py-0.5 text-xs text-muted-foreground"
          >
            {i.etiqueta} <span className="font-medium tabular-nums text-foreground">{i.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La rejilla                                                                  */
/* -------------------------------------------------------------------------- */

/** Sus peldaños agrupados por casilla: `"fila:col"` → los que caen ahí. */
function peldanosPorCasilla(matriz: MatrizCeldaOk): Map<string, PeldanoEnLaMatriz[]> {
  const mapa = new Map<string, PeldanoEnLaMatriz[]>();
  for (const u of matriz.peldanosUbicados) {
    if (u.casilla === null) continue;
    const clave = `${u.casilla.fila}:${u.casilla.col}`;
    const grupo = mapa.get(clave);
    if (grupo) grupo.push(u);
    else mapa.set(clave, [u]);
  }
  return mapa;
}

function Rejilla({
  matriz,
  zona,
  disciplina,
  metrica,
  peldanos,
  nivel,
  semilla,
  modo,
  onEditar,
  onCrecer,
}: {
  matriz: MatrizCeldaOk;
  zona: string;
  /** Para qué disciplina se formatea al copiar una casilla. */
  disciplina: DisciplineCode;
  /** La métrica observada en la semilla (`PZ4` vs `Z4`). Puede no haberla. */
  metrica?: MetricaDeZona;
  /** Peldaños que tiene hoy la celda: es lo que decide si cabe alguno más. */
  peldanos: number;
  /** El nivel que se está mirando. Cada eslabón encadenado lleva el suyo. */
  nivel: number;
  /** El entreno del que parte esta rejilla: la puerta para escribir un hueco. */
  semilla: number;
  /** El modo de progresión, si está montado. */
  modo?: ModoProgresionEnRejilla;
  /** Ha pinchado una casilla para escribirla. */
  onEditar: (casilla: { fila: number; col: number; notacion: string }) => void;
  /** Ha pedido crecer: otra columna, o progresar una fila. */
  onCrecer: (peticion: PeticionDeCrecimiento) => void;
}) {
  const { esqueleto, pasos } = matriz;
  const unidad = matriz.semilla.unidad;
  const fueraDeVocabulario = new Set(
    matriz.casillasFueraDeVocabulario.map((c) => `${c.fila}:${c.col}`),
  );
  const suyas = peldanosPorCasilla(matriz);
  // Los huecos, por coordenada: cada casilla en blanco sabe por qué lo está.
  const huecos = new Map(matriz.huecos.map((h) => [`${h.fila}:${h.col}`, h]));
  /* ── LAS PIEZAS CUYA SALIDA HA ELEGIDO LA REJILLA ────────────────────────
     Cuando él escribe DOS salidas distintas para la misma pieza las mismas
     veces, no hay mayoría que contar y la app parte el empate con una regla que
     escribió un agente y que él no ha aprobado (`DESEMPATE_DE_SALIDA`). El
     número que sale es suyo —los dos lo son—, pero LA ELECCIÓN no, y sin esto
     la casilla pinta `C/1’` con la misma cara que cuando él lo escribe nueve de
     nueve veces. Aquí baja a la casilla para que lo diga donde él lo mira, no
     solo en la lista de avisos plegada. Ver `MatrizCeldaOk.empatesDeSalida`. */
  const empatesPorPieza = new Map(matriz.empatesDeSalida.map((e) => [e.pieza, e]));

  /* ── DÓNDE CRECE LA REJILLA, DECIDIDO AQUÍ MISMO ─────────────────────────
     Las tres cuentas son PURAS y salen de la matriz que ya está en pantalla
     (`lib/library/crecer-rejilla.ts`), así que la tabla sabe al instante si
     tiene algo que ofrecer — sin una consulta más y sin pintar un botón para
     descubrir después que no funciona. El servidor las vuelve a hacer antes de
     escribir: el cliente propone, nunca decide. */
  const libres = plazasLibres(peldanos);
  const arriba = libres > 0 ? dosisDeColumnaNueva(matriz, "arriba") : null;
  const abajo = libres > 0 ? dosisDeColumnaNueva(matriz, "abajo") : null;
  /** Cuántas casillas escribiría cada fila. 0 = esa fila no tiene por dónde crecer. */
  const porFila = esqueleto.rows.map((_r, i) =>
    libres > 0 ? casillasDeFila(matriz, zona, i + 1).casillas.length : 0,
  );
  const hayColumnaIzquierda = abajo?.cabe === true;
  const hayColumnaDerecha = arriba?.cabe === true || porFila.some((n) => n > 0);

  /**
   * PINCHAR UNA CASILLA EN BLANCO DENTRO DEL MODO. La respuesta depende de POR
   * QUÉ está en blanco, y la gemela de una `repetida` se busca EN SU MISMA
   * COLUMNA —que es donde `colapsarCasillasRepetidas` la puso— y solo cuenta si
   * de verdad hay un peldaño suyo guardado allí: la fila que «se queda» puede
   * ser también una simple propuesta.
   */
  function blancoDe(fila: number, col: number, propuesta: string): BlancoPinchado {
    const hueco = huecos.get(`${fila}:${col}`) ?? null;
    const mismaQue = hueco?.motivo.clase === "repetida" ? (hueco.motivo.mismaQue ?? null) : null;
    const enLaGemela = mismaQue ? (suyas.get(`${mismaQue.fila}:${col}`) ?? []) : [];
    const primeroDeLaGemela = enLaGemela[0] ?? null;
    return {
      clase: mismaQue ? "repetida" : hueco ? "geometria" : "propuesta",
      fila,
      col,
      motivo: hueco?.texto ?? null,
      mismaQue,
      gemela: primeroDeLaGemela
        ? {
            workoutId: primeroDeLaGemela.id,
            nivel,
            texto: primeroDeLaGemela.texto,
            volumen: primeroDeLaGemela.volumen,
          }
        : null,
      propuesta,
      plazasLibres: libres,
      peldanosActuales: peldanos,
      nivel,
      workoutIdSemilla: semilla,
      posicionEnLaCadena: (modo?.pasosEnCadena ?? 0) + 1,
    };
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-sm">
        {/* «REJILLA DEL NIVEL», igual que el encabezado de
            `blocks/[blockId]/page.tsx`. Este `caption` es el nombre accesible
            de la tabla y se había quedado diciendo «de la celda»: el mismo
            rótulo, para la misma cosa, con dos palabras distintas a dos líneas
            de distancia. Y «celda» es palabra SUYA para el cuadrito, no para
            el nivel. Ver `docs/biblioteca/VOCABULARIO.md`. */}
        <caption className="sr-only">
          Rejilla del nivel: cada columna es una dosis y hacia abajo el mismo volumen va más
          concentrado. Cada casilla lleva su serie y su descanso.
        </caption>
        <thead>
          <tr>
            {/* SIN COLUMNA DE ETIQUETAS (él, 2026-08-20): «quitar la columna de
                "trozos de", no me sirve y queda falta». Ver el docblock del
                módulo — la fila la identifica lo que tiene dentro, no un rótulo.

                LO QUE SÍ HAY EN LOS EXTREMOS es por dónde crece el eje, y solo
                cuando de verdad se puede crecer por ahí: la dosis de abajo va a
                la IZQUIERDA y la de arriba a la DERECHA, que es exactamente
                donde aparecería la columna. Un botón «otra columna» suelto en un
                pie no dice hacia dónde. */}
            {hayColumnaIzquierda && abajo?.cabe ? (
              <th scope="col" data-crecer="columna" className="w-px align-bottom">
                <BotonDeColumna
                  sentido="abajo"
                  volumen={volumen(abajo.volume, unidad)}
                  onClick={() => onCrecer({ modo: "columna", sentido: "abajo" })}
                />
              </th>
            ) : null}
            {pasos.map((paso, j) => (
              <th
                key={j}
                scope="col"
                className="text-left align-bottom text-xs font-normal text-muted-foreground"
              >
                {/* SU NOTACIÓN también en la cabecera. Decía `2880 s`, `3540 s`:
                    ningún entrenador piensa en segundos, eso son 48' y 59'. */}
                <span className="block font-medium tabular-nums text-foreground">
                  {volumen(paso.volume, unidad)}
                </span>
                {/* LA CABECERA DICE EL VOLUMEN Y YA (2026-08-20). Debajo iban dos
                    anotaciones —«base» en la columna de partida y «+12,5%» en las
                    demás— y él las mandó quitar: *«quita lo de la aproximación de
                    volumen, porque no tiene mucho sentido»*.

                    Y no lo tenía: el porcentaje mide una columna CONTRA SU VECINA,
                    que es una cuenta del motor al construir el eje, no algo que él
                    decida. Lo que usa para elegir columna es la cifra —450 m, 500 m—
                    y esa se queda. «base» además nombraba la dosis de partida de la
                    rejilla, otro dato de dentro del programa.

                    NO CONFUNDIR con el volumen en ámbar de una CASILLA (`825 m` bajo
                    una columna de 750): ése no es una anotación de cabecera y sí
                    lleva información —ese entreno no cae exactamente en la columna—,
                    así que sigue donde estaba (ver `Casilla`). */}
                {/* El eje se ha parado aquí porque más dosis ya es otro nivel.
                    Se dice en la columna, no solo en la lista de avisos. */}
                {paso.topeDeNivel ? <span className="block">tope del nivel</span> : null}
              </th>
            ))}
            {hayColumnaDerecha ? (
              <th scope="col" data-crecer="columna" className="w-px align-bottom">
                {arriba?.cabe ? (
                  <BotonDeColumna
                    sentido="arriba"
                    volumen={volumen(arriba.volume, unidad)}
                    onClick={() => onCrecer({ modo: "columna", sentido: "arriba" })}
                  />
                ) : null}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {esqueleto.rows.map((row, i) => (
            <tr key={i}>
              {hayColumnaIzquierda ? <td data-crecer="columna" className="w-px" /> : null}
              {row.cells.map((cell, j) => (
                /* `h-px` NO es un cuadrado de un píxel: es el truco que da al
                   `td` una altura DEFINIDA para que el `h-full` de dentro se
                   resuelva contra la altura de la fila. Sin él cada casilla
                   medía lo que midiera su contenido y una fila con un `4
                   guardados` dejaba a sus vecinas flotando a media altura —
                   que es justo lo que hacía que esto se leyera como un informe
                   y no como la tabla que él pidió. */
                <td key={j} className="h-px align-top">
                  <Casilla
                    cell={cell}
                    zona={zona}
                    unidad={unidad}
                    disciplina={disciplina}
                    metrica={metrica}
                    volumenColumna={esqueleto.volumes[j] ?? 0}
                    continuidadFila={row.targetContinuity}
                    descansoCompleto={row.rasgos.descansoCompleto}
                    descansoDerivado={row.rasgos.descansoDerivado === true}
                    tuyos={suyas.get(`${i + 1}:${j + 1}`) ?? []}
                    fueraDeVocabulario={fueraDeVocabulario.has(`${i + 1}:${j + 1}`)}
                    empatesPorPieza={empatesPorPieza}
                    hueco={huecos.get(`${i + 1}:${j + 1}`) ?? null}
                    nivel={nivel}
                    modo={modo}
                    onEditar={(notacion) => onEditar({ fila: i + 1, col: j + 1, notacion })}
                    onBlanco={(propuesta) => modo?.onBlanco(blancoDe(i + 1, j + 1, propuesta))}
                  />
                </td>
              ))}
              {hayColumnaDerecha ? (
                <td data-crecer="fila" className="w-px align-middle">
                  {/* PROGRESAR ESTA FILA — su idea de progresión: la misma forma
                      a dosis crecientes. Va al FINAL DE SU FILA porque una fila
                      no se identifica con una cifra (él, dos veces): puesto en
                      un pie habría que llamarla «fila 3», que es justo el rótulo
                      que cortó. Aquí no hace falta nombrarla: es ésta.

                      Y solo donde hay algo que escribir. La cuenta es la misma
                      que hará el servidor (`casillasDeFila`), no una parecida. */}
                  {porFila[i]! > 0 ? (
                    <button
                      type="button"
                      onClick={() => onCrecer({ modo: "fila", fila: i + 1 })}
                      title={`Escribir las ${porFila[i]} casillas vacías de esta fila a lo largo del eje de volumen.`}
                      className="group/prog cursor-pointer whitespace-nowrap rounded-sm px-1 text-left text-xs leading-snug text-muted-foreground underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      {/* LA CIFRA VA DEBAJO Y CON SU SUSTANTIVO. Suelta al lado
                          («progresar 3») se lee como si progresara HASTA 3.
                          Dice cuántas casillas de esta fila están vacías y con
                          forma, que es lo único que se va a escribir. */}
                      <span className="block underline-offset-2 group-hover/prog:underline">
                        progresar
                      </span>
                      <span className="block tabular-nums">
                        {porFila[i] === 1 ? "1 casilla" : `${porFila[i]} casillas`}
                      </span>
                    </button>
                  ) : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * EL BOTÓN DE UNA COLUMNA NUEVA. Enseña LA DOSIS, no un `+` mudo.
 *
 * Es lo que lo convierte en la cabecera de la columna que va a aparecer: al
 * lado de «225 m» pone «+ 250 m», y con eso ya se sabe qué se está pidiendo
 * antes de abrir nada. La cifra sale de `dosisVecina`, la misma aritmética con
 * la que el eje coloca las demás columnas — no una estimación para el rótulo.
 */
function BotonDeColumna({
  sentido,
  volumen: texto,
  onClick,
}: {
  sentido: "arriba" | "abajo";
  volumen: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={
        sentido === "arriba"
          ? `Otra columna por encima, a ${texto}. Se propone y decides tú.`
          : `Otra columna por debajo, a ${texto}. Se propone y decides tú.`
      }
      className={cn(
        "cursor-pointer whitespace-nowrap rounded-md border border-dashed px-1.5 py-1",
        "text-xs font-medium leading-snug text-foreground/70 underline-offset-2",
        "hover:bg-accent hover:text-foreground hover:underline",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
      )}
    >
      <span className="block tabular-nums">{sentido === "arriba" ? `+ ${texto}` : `${texto} +`}</span>
    </button>
  );
}

/**
 * EL DESCANSO DE UNA CASILLA, EN SU NOTACIÓN: `"r=30\""`, `"r≥33 m"` — o `null`
 * cuando la rejilla no tiene nada que escribir ahí.
 *
 * ── SE PINTA PORQUE ÉL LO PIDIÓ (2026-08-20) ────────────────────────────────
 * *«En estas celdas no se ve el descanso. Esto es súper importante, ponerlo.
 * Revisa por qué no está, como sí está en la escalera.»*
 *
 * Y tenía razón en la comparación: la escalera de arriba pinta su texto crudo
 * (`22x400Z3 r=15"Z1`) y la rejilla escribía `22x400Z3` a secas.
 *
 * ── QUÉ DECISIÓN REVOCA, Y POR QUÉ ERA RAZONABLE ────────────────────────────
 * El razonamiento viejo se conserva porque explica de dónde venía y sigue
 * describiendo bien el mundo en el que se tomó: `MatrixCell` era «la FORMA, sin
 * el descanso (que es doctrina)» —el esqueleto no tenía el dato— y de ahí salió
 * la frase que aún vive en `copiar-casilla.tsx`: *«la rejilla no escribe la
 * recuperación: el descanso lo pones tú en el destino»*. No era pereza: es que
 * el número NO EXISTÍA en la casilla.
 *
 * Existe desde el 2026-08-19: la fila pasó a ser densidad y `MatrixCell` ganó el
 * campo `descanso`, que sale de `RasgosDeFila.descansoRelativo × piezaEfectiva`.
 * Con el dato en la mano, callarlo pasa a ser una omisión, y él la ha cortado.
 *
 * ── EL NÚMERO ES DE LA CASILLA, NO DE LA FILA ───────────────────────────────
 * Y por eso vive aquí. Lo que se conserva a lo largo de una fila es el descanso
 * RELATIVO —eso es lo que la hace una fila—; el ABSOLUTO sube con el trozo, así
 * que en la fila de su bici·Z4·N10 son `r=1'`, `r=1'` y `r=2'` según la columna.
 * Un rótulo de fila solo podía decir el de la primera y mentir en las demás.
 *
 * ── LO QUE NO SE SABE, SE DICE; NO SE ESTIMA ────────────────────────────────
 * `descansoCompleto: false` significa que parte de la recuperación NO se ha
 * podido contar: la salida `c/` de natación es un tiempo de CICLO y el descanso
 * que esconde solo se despeja con el ritmo de la zona. Lo contado nunca sobra
 * —`hardness.ts` lo dice literal, «deja la recuperación infravalorada»—, así que
 * es un SUELO y se escribe como tal (`r≥`), nunca con un `r=` que lo haría pasar
 * por el dato entero. Y donde no hay ni suelo no se escribe un cero: se calla la
 * casilla y se dice UNA vez debajo de la tabla (ver `DescansoSinContar`).
 * Medido: sin esa contención serían **4.103 casillas repitiendo «sin medir»**
 * contra 2.520 filas que sí tienen algo que decir — el muro que él ya cortó dos
 * veces.
 *
 * ── Y LO QUE SE DEDUCE TAMPOCO SE VENDE COMO SUYO (2026-08-21) ──────────────
 * Desde que la rejilla recibe el ritmo del nivel, el descanso de una salida SÍ
 * se despeja y la cuenta se cierra: ya no es un suelo. Pero **no lo escribió
 * él**, sale del ritmo medio de la zona para ese nivel — una convención del
 * catálogo, no una medida del atleta. Escribirlo `r=` lo haría pasar por su
 * notación, que es el defecto de la casa: se escribe `r≈`.
 *
 * Tres marcas, tres cosas distintas, ninguna ambigua:
 *   · `r=`  lo escribió él, en la unidad del trabajo. Es el dato.
 *   · `r≈`  la cuenta está entera, pero se dedujo del ritmo del NIVEL.
 *   · `r≥`  falta parte de la cuenta: lo que se ve es un mínimo.
 *
 * ── Y EN NATACIÓN, LA SALIDA (2026-08-21) ──────────────────────────────────
 * Las tres marcas siguen intactas, pero en natación la que se escribe casi
 * siempre es una cuarta cosa: la SALIDA, `C/≈30"`. No es una preferencia
 * estética — es que dar la vuelta a metros un ciclo que él escribe en tiempo
 * era servir su propio descanso en una notación que él reserva para otra cosa
 * (la `R=…Z1` ENTRE bloques). Medido: 4.636 de las 4.681 casillas de nado lo
 * escribían en metros. El porqué, la cuenta y las tres condiciones están en
 * `salidasDeCasilla` y `notacionDeDescanso` (`lib/workouts/cell-matrix.ts`).
 *
 * Esta función se queda como puerta: la frase la redacta el motor, porque la
 * MISMA la usa `matriz-celda.ts` para saber si dos casillas de una columna se
 * ven iguales. Una redacción, un sitio.
 */
export function descansoDeCasilla(
  cell: Pick<
    MatrixCell,
    | "descanso"
    | "salidas"
    | "salidasSuyas"
    | "descansoSegundos"
    | "descansoMetros"
    | "entreBloques"
  >,
  /** ¿El descanso de la fila de esta casilla está contado entero? */
  descansoCompleto: boolean,
  unidad: "m" | "s",
  /** ¿Esa cuenta se cerró con el ritmo del nivel en vez de con su notación? */
  descansoDerivado = false,
  /**
   * La zona del TRABAJO de la casilla. Solo sirve para callar la zona de
   * recuperacion cuando serian la misma. Ver `notacionDeDescanso`.
   */
  zonaDeTrabajo?: string,
): string | null {
  return notacionDeDescanso(cell, { descansoCompleto, descansoDerivado }, unidad, zonaDeTrabajo);
}

/**
 * Clases del botón que abre una casilla para escribirla.
 *
 * `group` no es decorativo: la notación se subraya al pasar por encima, y ese
 * subrayado es la única señal de que la casilla se puede tocar. Sin él la tabla
 * vuelve a parecer lo que él dijo que era —«poco accesible para que, si quiero,
 * entre a la celda y edite»— y una puerta que no se ve es una puerta cerrada.
 */
const CASILLA_PINCHABLE =
  "group w-full cursor-pointer rounded-sm text-left transition-colors hover:bg-accent " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

function Casilla({
  cell,
  zona,
  unidad,
  disciplina,
  metrica,
  volumenColumna,
  continuidadFila,
  descansoCompleto,
  descansoDerivado,
  tuyos,
  fueraDeVocabulario,
  empatesPorPieza,
  hueco,
  nivel,
  modo,
  onEditar,
  onBlanco,
}: {
  cell: MatrixCell | null;
  zona: string;
  unidad: "m" | "s";
  /** Disciplina de la celda, para formatear al copiar. */
  disciplina: DisciplineCode;
  /** Métrica observada en la semilla; sin ella la zona sale pelada. */
  metrica?: MetricaDeZona;
  volumenColumna: number;
  continuidadFila: number;
  /** ¿El descanso de la fila de esta casilla está contado entero? Ver `descansoDeCasilla`. */
  descansoCompleto: boolean;
  /** ¿Esa cuenta salió del ritmo del nivel y no de su notación? Ver `descansoDeCasilla`. */
  descansoDerivado: boolean;
  /** Entrenos de esta celda que ya ocupan esta casilla. Vacío = solo propuesta. */
  tuyos: PeldanoEnLaMatriz[];
  /** Su repetición no está entre las que él escribe en esta celda. */
  fueraDeVocabulario: boolean;
  /**
   * Las piezas de esta celda cuya salida NO la decidió él sino la app, porque
   * él escribe dos las mismas veces. Ver `MatrizCeldaOk.empatesDeSalida`.
   */
  empatesPorPieza: ReadonlyMap<number, EmpateDeSalida>;
  /** Por qué está en blanco, cuando lo está. `null` en las casillas con forma. */
  hueco: HuecoUbicado | null;
  /** El nivel de esta rejilla: viaja con el eslabón cuando se encadena. */
  nivel: number;
  /** El modo de progresión, si está montado. */
  modo?: ModoProgresionEnRejilla;
  /** Abre esta casilla para escribirla, con la notación que ya tiene. */
  onEditar: (notacion: string) => void;
  /** Estando en modo, se ha pinchado una casilla sin peldaño suyo. */
  onBlanco: (propuesta: string) => void;
}) {
  const enModo = modo?.activo === true;

  if (cell === null) {
    /* ── UN HUECO ES UN HUECO, NO UN ERROR (su encargo, 2026-08-18) ─────────
       Aquí ponía «no cabe» en cursiva: la voz del sistema declarándose incapaz.
       Para él son otra cosa —«son huecos que le faltan al entrenador por
       rellenar»— así que la casilla INVITA, y debajo dice en términos de
       entreno por qué la rejilla no propuso nada: «pediría trozos de 125 m y el
       más largo de esta celda son 100 m».

       ── POR QUÉ EL MOTIVO NO VA EN ÁMBAR ────────────────────────────────────
       Iba. Su instrucción era reservar el tono de aviso «para lo que de verdad
       no se puede hacer», y un trozo por encima del tope de la celda parecía
       serlo. Medido después sobre el catálogo entero
       (`scripts/eval/_matriz-huecos-panorama.ts` (archivo 2026-10-11-scripts-versionados), 472 celdas · 10.433 casillas):
       de los **1.942 huecos, 1.921 chocan con un tope — el 98,9%**. Atar el
       ámbar a eso no reserva nada: repinta casi todos los huecos del catálogo, y
       en `ciclismo·Z8·mantenimiento·N7` son 53 frases naranjas en una sola
       pantalla. Eso es exactamente el muro de color que él cortó.

       Lo que la medición enseña es que chocar con el tope no es la excepción:
       es la FORMA de la rejilla —sus esquinas—, porque el eje de filas va
       anclado en las continuidades de sus peldaños y las de una columna no
       sirven para otra. Así que el motivo se dice en el tono de la tabla, como
       información, y el ámbar se queda sin usar aquí. */
    /* ── EN MODO, EL CLIC NO SE TRAGA ────────────────────────────────────
       Un hueco no tiene `workouts.id`, así que no se puede encadenar. Pero
       ignorarlo sería un botón que no funciona: el clic abre la respuesta que
       toque —la de geometría o la de «esto ya está en la fila N»— en
       `ProgresionBlancoDialog`. */
    return (
      <button
        type="button"
        onClick={() => (enModo ? onBlanco("") : onEditar(""))}
        className={cn(
          CASILLA_PINCHABLE,
          "flex h-full min-h-14 flex-col justify-center gap-0.5 rounded-md border border-dashed px-2 py-1.5",
        )}
        title={
          enModo
            ? hueco
              ? `${hueco.texto}. Aquí no hay peldaño que encadenar: pincha y te digo qué se puede hacer.`
              : "Aquí no hay peldaño que encadenar: pincha y te digo qué se puede hacer."
            : hueco
              ? `${hueco.texto}. Pincha para escribir aquí lo tuyo.`
              : "Pincha para escribir aquí lo tuyo."
        }
      >
        <span className="text-xs leading-snug text-foreground/70 underline-offset-2 group-hover:underline">
          {enModo ? "sin peldaño" : "+ escribe el tuyo"}
        </span>
        {hueco ? (
          <span className="block text-xs leading-snug text-muted-foreground">{hueco.texto}</span>
        ) : null}
      </button>
    );
  }

  const guardado = tuyos.length > 0;
  /** Cuántos de los que ocupan esta casilla los escribió él. Ver `PeldanoMedido.suyo`. */
  const suyosDeVerdad = tuyos.filter((t) => t.suyo).length;
  /* ── LA CASILLA SUYA SE ESCRIBE CON SUS PALABRAS (él, 2026-08-20) ─────────
     Hasta hoy la rejilla reescribía todos sus entrenos en la notación del motor.
     Medido sobre la base ese día: de sus ~3.000 peldaños con casilla, la rejilla
     no pintaba NI UNO con su texto — su `22x400Z3 r=15"Z1 +200Z3` salía como
     `22x400Z3 + 1x200Z3`, y su `6x8' PZ4, subiendo puerto` como `6x8'Z4`. Su
     texto solo asomaba en el `title` de un enlace, al posar el ratón.

     Y ahí se perdía justo lo que él acababa de reclamar: **su notación ya lleva
     la recuperación dentro**. Enseñarla no es una preferencia estética: es la
     vía natural de que el descanso se vea, sin un campo aparte que reconstruya
     lo que él ya escribió.

     TRES CASOS Y NO SE MEZCLAN:
       · casilla con UN peldaño suyo → su texto, tal cual, entero;
       · casilla con VARIOS           → los textos, uno por línea (quedan 245 así)
         — y la frase de debajo deja de decir «esta tabla no los distingue»,
         porque con sus textos delante SÍ se distinguen: lo que no los separa es
         la REJILLA;
       · casilla PROPUESTA            → nuestra reconstrucción, y se ve que lo es:
         va en trazo tenue, sin fondo y sin la palabra «guardado». */
  const suyas = tuyos.map((t) => t.texto.trim()).filter((t) => t.length > 0);
  const escribeLoSuyo = suyas.length > 0 && suyas.length === tuyos.length;
  /* EL VOLUMEN TAMBIÉN ES SUYO cuando el texto lo es. Medido: **38 peldaños del
     catálogo miden distinto que la forma que la rejilla propone en su casilla**
     (su `3x(150Z6 r=100Z1 + 3x75Z6 C/1'30)R=200Z1` son 1.125 m y la propuesta
     1.100). Pintar su texto con el volumen de la propuesta sería servir otra vez
     un dato que no es el del entreno que se está enseñando. Los apilados con
     volúmenes distintos son 5 casillas en todo el catálogo, y ahí se dicen los
     dos: no se elige uno. */
  const volumenes = escribeLoSuyo ? [...new Set(tuyos.map((t) => t.volumen))] : [cell.volume];
  const exacto = volumenes.every((v) => Math.abs(v - volumenColumna) <= 1e-9);
  // `4x50Z7` o `4x50Z7 + 4x25Z7`. La escribe `cell-matrix.ts` para que el texto
  // que se pinta sea EXACTAMENTE el que se prellena en el editor y el que citan
  // los avisos. Ver `notacionDeCasilla`.
  const notacion = notacionDeCasilla(cell, zona, unidad);
  // `r=15"Z1` (suyo) / `r≈67Z1` (deducido del ritmo del nivel) / `r≥33Z1`
  // (suelo), o nada. La zona es la de recuperación y va siempre salvo que el
  // trabajo YA sea Z1. Ver `descansoDeCasilla` y `ZONA_DE_RECUPERACION`.
  const descanso = descansoDeCasilla(cell, descansoCompleto, unidad, descansoDerivado, zona);
  /* ── ¿ESTA CASILLA LLEVA UNA SALIDA QUE ELEGIMOS NOSOTROS? ───────────────
     Solo cuenta si la casilla ESCRIBE la salida (`cell.salidas`): en una fila
     sin ciclo la tabla pieza→salida no se usa y el empate no toca nada aquí.
     Y solo en las PROPUESTAS: cuando la casilla enseña su texto, lo que se ve
     es lo que él escribió y no hay ninguna elección nuestra encima.

     Se miran las dos partes de una compuesta, no solo la primera. Un
     `1x150 + 6x50` con el empate en el 50 lleva la elección de la app en la
     segunda serie, y mirar solo la primera es exactamente el defecto que ya
     costó 831 casillas sin aviso el 2026-08-18. */
  const empatesDeEstaCasilla =
    (cell.salidas?.length ?? 0) === 0 || escribeLoSuyo
      ? []
      : [...new Set([cell.piece, ...(cell.segunda ? [cell.segunda.piece] : [])])]
          .map((p) => empatesPorPieza.get(p))
          .filter((e): e is EmpateDeSalida => e !== undefined);

  /* ── LA PROGRESIÓN SE SUMA A LA REJILLA, NO LA TAPA ──────────────────────
     El nº de orden es el DATO y el aro solo lo agrupa: nada de relleno de
     color, que es lo que él cortó el 2026-08-17 («que no haya dueños y tal»).
     Y las casillas que NO son de la progresión encendida no se apagan ni se
     atenúan: siguen legibles.

     La HUELLA va por otro canal —un punto en la esquina— y se pinta SIEMPRE,
     haya progresión encendida o no. Es lo que él pidió de verdad: saber, al
     entrar, qué celdas ha encadenado alguna vez. */
  const pasoDeLaProgresion = tuyos
    .map((t) => modo?.orden.get(t.id))
    .find((n): n is number => n !== undefined);
  const enProgresiones = Math.max(0, ...tuyos.map((t) => modo?.huella.get(t.id) ?? 0));

  return (
    <div
      className={cn(
        // SIN DUEÑOS (su decisión, 2026-08-17): «que no haya dueños y tal; puede
        // estar si lo ha propuesto el agente o lo ha hecho el entrenador, y
        // punto». Dos estados y nada más: está guardado, o lo propone la
        // rejilla. Y en tono neutro — el verde de antes decía «esto es TUYO»,
        // que es justo la distinción que él ha borrado.
        // `group/casilla`: los botones de copiar viven ocultos y aparecen al
        // posarse aquí. Sin el grupo no tendrían de qué colgarse.
        "group/casilla relative flex h-full min-h-14 flex-col gap-0.5 rounded-md border px-2 py-1.5",
        // TRES ESTADOS, A UN VISTAZO Y SIN LEYENDA (su encargo). El hueco ya se
        // distingue por el trazo discontinuo; entre las otras dos, lo que separa
        // «esto es un entreno de la celda» de «esto lo propone la rejilla» es el
        // PESO de la casilla: la suya va sobre fondo y con borde marcado, la
        // propuesta va en trazo tenue sobre el fondo de la página. No es un muro
        // de color —él lo cortó— sino la misma diferencia que hay entre lo
        // escrito y lo sugerido.
        guardado ? "border-foreground/30 bg-muted/50" : "border-border/60 bg-background",
        // EL ARO, y solo el aro: un trazo alrededor de la casilla que está en la
        // progresión encendida. Ni relleno, ni tinte, ni apagar a las vecinas.
        pasoDeLaProgresion !== undefined && "ring-2 ring-foreground/60 ring-offset-1",
      )}
    >
      {/* ── EL Nº DE ORDEN, ARRIBA A LA DERECHA ──────────────────────────────
          Dentro de un círculo y NUNCA con la palabra «peldaño»: en la misma
          rejilla conviven dos numeraciones que se llaman igual —el rótulo
          «peldaño N» que la casilla ya lleva (el `variation_index` del nivel) y
          el paso de la progresión— y escribir la palabra las confundiría. Está
          preguntado. */}
      {pasoDeLaProgresion !== undefined ? (
        <span
          className="absolute -right-1.5 -top-1.5 z-10 inline-flex size-4 items-center justify-center rounded-full border border-foreground/70 bg-background text-[10px] font-semibold leading-none tabular-nums text-foreground"
          title={`Paso ${pasoDeLaProgresion} de la progresión`}
        >
          {pasoDeLaProgresion}
        </span>
      ) : null}

      {/* ── LA HUELLA PERMANENTE: UN PUNTO EN LA ESQUINA ─────────────────────
          Se pinta SIEMPRE, haya progresión encendida o no. Es el cuarto canal
          —la esquina— y no pelea con los tres estados que ya tiene la casilla
          (relleno, color de borde, trazo). Y NO significa «usada»: significa
          «está en alguna progresión tuya». */}
      {enProgresiones > 0 && pasoDeLaProgresion === undefined ? (
        <span
          className="absolute right-1 top-1 size-1.5 rounded-full bg-foreground/60"
          title={
            enProgresiones === 1 ? "en 1 progresión tuya" : `en ${enProgresiones} progresiones tuyas`
          }
        />
      ) : null}

      {/* SE ABRE CON LO QUE SE VE. Si la casilla enseña su entreno, pinchar tiene
          que traer SU texto y no nuestra reconstrucción: abrir su
          `22x400Z3 r=15"Z1 +200Z3` y encontrarse un `22x400Z3 + 1x200Z3` sería
          ofrecerle cambiar su entreno por el nuestro sin decirlo. Con VARIOS
          dentro no hay un «lo que se ve» único —son N textos y un solo editor—,
          así que ahí se mantiene la propuesta, que es lo que significa escribir
          algo nuevo en esa casilla. */}
      {/* ── EN MODO, EL MISMO CLIC HACE OTRA COSA ───────────────────────────
          No se añade un gesto nuevo: cambia lo que hace el que ya hay. Con UN
          peldaño dentro, pinchar lo encadena (y volver a pinchar lo quita, que
          es el deshacer que se espera de un modo en el que se pincha). Con
          VARIOS no se elige por él —dos entrenos suyos que la rejilla no separa
          son dos cosas distintas— y se encadena desde los enlaces de abajo, uno
          por peldaño. Sin ninguno, se abre la respuesta del blanco. */}
      <button
        type="button"
        onClick={() => {
          if (!enModo) {
            onEditar(suyas.length === 1 ? suyas[0]! : notacion);
            return;
          }
          if (tuyos.length === 1) {
            const t = tuyos[0]!;
            modo?.onEncadenar({
              workoutId: t.id,
              nivel,
              texto: t.texto,
              volumen: t.volumen,
            });
            return;
          }
          if (tuyos.length === 0) onBlanco(notacion);
        }}
        title={
          enModo && tuyos.length > 1
            ? (suyosDeVerdad === tuyos.length
                ? "Esta casilla tiene varios entrenos tuyos"
                : "Esta casilla tiene varios entrenos guardados") +
              ": encadena el que quieras desde los botones de abajo."
            : undefined
        }
        // iPad: el botón de la casilla llega a 44 de alto de verdad y absorbe
        // el hueco que sobra en la casilla (`flex-1`), de modo que TODA la
        // casilla, y no solo la franja del texto, abre el editor.
        className={cn(CASILLA_PINCHABLE, "pointer-coarse:min-h-11 pointer-coarse:flex-1")}
      >
        {/* LO QUE ESCRIBIÓ ÉL, o —si la casilla es una propuesta— la notación del
            motor con su descanso. Ver el bloque de arriba y `descansoDeCasilla`.

            EL DESCANSO DE LA PROPUESTA VA FUERA DEL `<code>` a propósito, no por
            estética. Ese `<code>` es EXACTAMENTE el texto que se prellena en el
            editor y el que citan los avisos de `matriz-celda.ts` (lo escribe
            `notacionDeCasilla`, una sola vez para los tres). Meterle dentro el
            descanso obligaría a que las tres cosas cambiaran a la vez o a tener
            dos redacciones de la misma notación, que es la divergencia
            silenciosa que este módulo ya pagó con las dos tolerancias de
            volumen. Se lee como una línea; se escribe desde una sola fuente. */}
        {escribeLoSuyo ? (
          suyas.map((texto, k) => (
            <code
              key={k}
              className="block break-words font-mono text-xs font-medium leading-snug text-foreground underline-offset-2 group-hover:underline"
            >
              {texto}
            </code>
          ))
        ) : (
          <span className="block leading-snug">
            <code className="font-mono text-xs font-medium text-foreground underline-offset-2 group-hover:underline">
              {notacion}
            </code>
            {descanso ? (
              /* EL ESPACIO ES UN CARÁCTER DE VERDAD, no un `margin`. Con un
                 margen la línea se ve igual pero el texto seleccionado sale
                 `10x2'Z4r=2'` —y eso es lo que copia el navegador y lo que lee un
                 lector de pantalla—. Con el espacio escrito, lo que se ve, lo que
                 se copia y lo que se dice en voz alta son la misma frase. */
              <>
                {" "}
                <span className="font-mono text-xs font-medium tabular-nums text-foreground">
                  {descanso}
                </span>
              </>
            ) : null}
          </span>
        )}
        {/* EL VOLUMEN, a secas. La aritmética que llevaba detrás (`+1,7% de
            1380 m`) justificaba la banda de ±3% del motor y no cambiaba nada de
            lo que él hace; que no cuadre al milímetro se dice con el color, sin
            gastar una línea. Es el de SU entreno cuando la casilla es suya. */}
        <span
          className={cn(
            "block text-xs leading-snug tabular-nums",
            exacto ? "text-muted-foreground" : "text-amber-700 dark:text-amber-500",
          )}
          title={exacto ? undefined : `La columna pide ${volumen(volumenColumna, unidad)}.`}
        >
          {volumenes.map((v) => volumen(v, unidad)).join(" · ")}
        </span>
        {/* YA ESTÁ GUARDADO. Hasta hoy solo la semilla podía decirlo, y solo en
            la columna base: de una escalera de diez, la rejilla marcaba uno. */}
        {/* ── «GUARDADO» SÍ; «TUYOS» SOLO SI LO SON (2026-08-29) ─────────────
            Que la casilla esté ocupada es cierto la escriba quien la escriba, así
            que «guardado» se queda. Lo que no se puede decir es «N entrenos
            TUYOS» de peldaños que propuso la IA: en el catálogo son 395 de
            máquina y 22 sin determinar, y la casilla se los firmaba a él.

            Tres estados, no dos, porque una casilla apilada puede mezclar: la
            rejilla no separa dos entrenos con el mismo volumen, trozo, descanso y
            bloques aunque uno lo escribiera él y el otro la IA. */}
        {guardado ? (
          <span className="block text-xs font-medium leading-snug text-foreground">
            {tuyos.length === 1
              ? tuyos[0]!.suyo
                ? "guardado"
                : "guardado · propuesto por la IA"
              : suyosDeVerdad === tuyos.length
                ? `${tuyos.length} entrenos tuyos`
                : suyosDeVerdad === 0
                  ? `${tuyos.length} entrenos propuestos por la IA`
                  : `${tuyos.length} entrenos: ${suyosDeVerdad} tuyos y ${tuyos.length - suyosDeVerdad} propuestos por la IA`}
          </span>
        ) : null}
        {/* ── VARIOS ENTRENOS EN UNA CASILLA: SE DICE, NO SE PRESUME ──────────
            Ponía «4 guardados», que se lee como un mérito de la rejilla. Es lo
            contrario, y él lo vio en pantalla: «al intentar agrupar las filas se
            unen entrenos en celdas y esto no es viable, porque si es real no
            puede haber más de un entreno por celda».

            La causa era del MODELO y ya se ha atacado: el 2026-08-19 el descanso
            entró en el eje de filas y el apilamiento cayó de 558 casillas (23,7%)
            a 245 (8,2%), y los entrenos apilados de 1.435 a 526 — medido sobre
            las 472 celdas del catálogo. Su carrera·Z4·N1, que era UNA casilla
            con diez entrenos dentro, hoy son once filas con su descanso cada una.

            Y EL 2026-08-27 entró un cuarto eje —cuántos bloques—, que se llevó
            otra mitad: de 418 casillas apiladas a 213, y de 907 peldaños metidos
            en ellas a 447, medido sobre las 472 celdas del catálogo. Ninguno se
            quedó sin casilla al hacerlo (3.252 → 3.254 con la suya).

            ── LA FRASE MENTÍA, Y ÉL LO VIO ─────────────────────────────────────
            Decía «mismo volumen, mismo trozo y el mismo descanso», y el descanso
            NO era el mismo: sus tres peldaños de carrera·Z7·N10 traían 1.980,
            1.800 y 1.440 segundos de recuperación. Lo que coincidía era el
            descanso POR REPETICIÓN —`r=2’` en los tres—; lo que cambiaba era
            cuántas veces se corta el trabajo, que es justo lo que la rejilla no
            miraba. La frase negaba una diferencia real, que es peor que no
            enseñarla.

            LO QUE QUEDA sí coincide en los cuatro ejes, y por eso la frase los
            nombra los cuatro. Y ahí «el mismo» incluye «ninguno escrito», que es
            el caso mayoritario: su celda de puerto (ciclismo·Z4·activar·N10)
            tiene cinco peldaños —`6x10'`, `4x15'`, `3x20'`, `2x30'`, `60'`— sin
            una sola recuperación escrita, y sin descanso diez repeticiones
            seguidas se miden como un único tramo continuo, así que los cinco caen
            en la casilla de 60' seguidos.

            Aquí no se arbitra ni se esconde: se dice lo único cierto en todos los
            casos —que los cuatro ejes no los separan— y los peldaños siguen
            enlazados debajo para que él vea cuáles son. */}
        {tuyos.length > 1 ? (
          <span className="block text-xs leading-snug text-muted-foreground">
            la rejilla los mide igual: mismo volumen, mismo trozo, mismo descanso entre
            repeticiones y los mismos bloques
          </span>
        ) : null}
        {/* VARIACIÓN, NO FALLO. Se informa y no se rechaza: es su doctrina. La
            marca va sola — enumerar aquí su vocabulario repetía diez valores en
            cada casilla y tapaba la rejilla.

            Y SOLO EN LAS PROPUESTAS. La marca habla de la repetición que
            PROPONDRÍA la rejilla; si la casilla enseña su entreno, esa forma no
            está en pantalla y la marca acusaría a su texto de algo que no dice.
            Se veía en su celda de puerto: la casilla de `6x8' PZ4, subiendo
            puerto` salía con «✎ repetición nueva» porque el `1x48'` que la
            rejilla habría propuesto ahí no está en su vocabulario. */}
        {fueraDeVocabulario && !escribeLoSuyo ? (
          <span className="block text-xs leading-snug text-muted-foreground">
            ✎ repetición nueva
          </span>
        ) : null}
        {/* ── ESTA SALIDA LA ELEGIMOS NOSOTROS, Y SE DICE AQUÍ ───────────────
            La casilla de arriba pinta `C/1’` sin `≈`, que es la marca de «este
            número es SUYO». Y lo es: él escribe `C/1’`. Lo que NO es suyo es
            que sea ése y no `C/1’15`, que escribe las mismas veces — ahí no
            hubo mayoría que contar y partió la app, con una regla que escribió
            un agente y que él no ha aprobado.

            Sin esta línea, una elección nuestra viaja por la pantalla con la
            cara de un dato suyo. Es la misma avería que las marcas `r=`/`r≈`/
            `r≥` vinieron a cerrar, un escalón más abajo.

            NO SE CAMBIA EL NÚMERO. Cambiar la regla por mi cuenta sería el
            mismo pecado con el otro valor; lo que se hace es enseñarlo y
            preguntar. La frase entera —con sus dos salidas y de cuántas veces
            sale cada una— va en el `title` y en la lista de avisos, que es
            donde cabe; aquí queda lo que se lee de un vistazo. */}
        {empatesDeEstaCasilla.length > 0 ? (
          <span
            className="block cursor-help text-xs leading-snug text-amber-700 dark:text-amber-500"
            title={empatesDeEstaCasilla
              .map(
                (e) =>
                  `Los ${notacionDeVolumen(e.pieza, unidad)}: escribes ` +
                  `${e.empatadas.map((s) => `C/${notacionDeDosis(s, "s")}`).join(" y ")} ` +
                  `las mismas veces (${e.veces} y ${e.veces}, de ${e.apariciones}). ` +
                  `La rejilla ha puesto C/${notacionDeDosis(e.elegida, "s")} por ser la más corta: ` +
                  `es una elección de la app, no tuya, y está pendiente de que digas cuál va.`,
              )
              .join(" ")}
          >
            ⚖ salida elegida por la app
          </span>
        ) : null}
      </button>
      {/* El pie de la casilla (enlaces a peldaño + copiar). En escritorio el
          envoltorio no existe (`contents`); en iPad es UNA fila para que los
          enlaces y los botones de 44 px no sumen dos alturas. */}
      <div className="contents pointer-coarse:flex pointer-coarse:flex-wrap pointer-coarse:items-center pointer-coarse:gap-x-2">
      {/* ── VARIOS ENTRENOS TUYOS: SE ENCADENA EL QUE ÉL DIGA ────────────────
          La rejilla no los separa (mismo volumen, mismo trozo, mismo descanso
          entre repeticiones y los mismos bloques), pero son entrenos distintos y
          elegir uno por él escondería el otro —el mismo criterio con el que la
          casilla ya se niega a arbitrar. Quedan 213 casillas así en todo el
          catálogo (2026-08-27, sobre las 472 celdas medibles). */}
      {enModo && tuyos.length > 1 ? (
        <span className="flex flex-wrap gap-1">
          {tuyos.map((t) => {
            const paso = modo?.orden.get(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  modo?.onEncadenar({
                    workoutId: t.id,
                    nivel,
                    texto: t.texto,
                    volumen: t.volumen,
                  })
                }
                title={t.texto}
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-1 py-0.5 text-[11px] leading-none transition-colors pointer-coarse:min-h-11 pointer-coarse:px-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  paso !== undefined
                    ? "border-foreground/60 bg-foreground text-background"
                    : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {paso !== undefined ? `${paso} ·` : "+"}{" "}
                {t.indice !== null && t.indice !== undefined ? `peldaño ${t.indice}` : `entreno ${t.id}`}
              </button>
            );
          })}
        </span>
      ) : null}

      {/* Los enlaces al peldaño van FUERA del botón: un `<a>` dentro de un
          `<button>` no es HTML válido y el navegador lo desmonta a su manera. */}
      {guardado && !(enModo && tuyos.length > 1) ? (
        <span className="flex flex-wrap gap-x-1.5 gap-y-0.5">
          {tuyos.map((t) =>
            // ENLACE al peldaño de la escalera, que está en esta misma pantalla
            // (`block-ladder-view.tsx` pinta `id="peldano-N"`). Sin índice no se
            // inventa uno: los `variation_index` pueden tener huecos y un ancla
            // deducida de la posición apuntaría al peldaño equivocado callando.
            t.indice !== null && t.indice !== undefined ? (
              <a
                key={t.id}
                href={`#peldano-${t.indice}`}
                title={t.texto}
                className="text-xs leading-snug text-muted-foreground underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-1 hover:text-foreground"
              >
                peldaño {t.indice}
              </a>
            ) : (
              <span
                key={t.id}
                title={t.texto}
                className="text-xs leading-snug text-muted-foreground"
              >
                entreno {t.id} (sin nº de peldaño)
              </span>
            ),
          )}
        </span>
      ) : null}
      {/* LLEVÁRSELA. Hasta hoy de esta rejilla no salía nada: para pasar un
          `6x8'PZ4` a TrainingPeaks había que teclearlo a mano mirando la
          pantalla. Copiar NO publica en ningún sitio, y el aviso de que la
          casilla no lleva descanso va DENTRO del propio control, antes de los
          botones: se avisa y se deja copiar, que la decisión es suya.

          EN TODAS LAS CASILLAS, también en las de dos tamaños. Estuvo escondido
          en ellas mientras `casilla-a-estructura.ts` solo sabía leer
          `reps × pieza`: de un `4x50 + 4x25` copiaba 200 m de los 300, callando.
          Ahora las convierte enteras y además SUMA lo que copia antes de darlo
          por bueno, así que la condición para pintar el botón es la única que
          tiene sentido — que el conversor sepa hacerlo. Si no supiera, el propio
          `CopiarCasilla` lo dice en su sitio, con la cifra. */}
      <CopiarCasilla
        className="mt-0.5"
        casilla={cell}
        zona={zona}
        unidad={unidad}
        disciplina={disciplina}
        metrica={metrica}
        // LOS RASGOS DE LA FILA, para que lo COPIADO lleve el descanso con la
        // MISMA marca que lo pintado. Sin ellos el conversor no puede saber si
        // la cuenta está entera ni si salió del ritmo, y marca lo más flojo —
        // correcto en la duda, pero peor información de la que hay aquí mismo.
        rasgos={{ descansoCompleto, descansoDerivado }}
      />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Los entrenos suyos que la rejilla NO puede representar                      */
/* -------------------------------------------------------------------------- */

/**
 * UNA LÍNEA, y solo cuando la hay. Que un entreno suyo no quepa sigue siendo lo
 * más interesante que puede decir esta pantalla —habla de la REJILLA, no del
 * entreno—, pero decirlo no requiere un muro ámbar.
 *
 * ── Qué había aquí, y por qué se ha ido (2026-08-18) ────────────────────────
 * Un bloque naranja con un párrafo POR ENTRENO: su texto, su porcentaje de
 * diferencia y la explicación de qué columna haría falta. En su celda de
 * carrera eso eran cuatro párrafos ámbar debajo de la tabla. Su petición,
 * literal: «eliminar los avisos esos naranjas».
 *
 * La regla de la casa es quitar la CAUSA, no el mensaje, y eso es lo que se ha
 * hecho: el eje de volumen ahora baja a sus dosis más cortas y los huecos se
 * rellenan con series de dos tamaños, así que en la mayoría de celdas esta
 * línea ya no aparece. Lo que quede se dice en una frase, sin cifras ni
 * justificaciones y en el tono de la tabla; el detalle de cada uno —que sigue
 * calculándose entero— vive en «De dónde sale esta rejilla», que está a un
 * clic y no empuja la rejilla hacia abajo.
 */
function FueraDeLaRejilla({ matriz }: { matriz: MatrizCeldaOk }) {
  const fuera = matriz.peldanosUbicados.filter((u) => u.casilla === null);
  const total = matriz.peldanosUbicados.length;
  if (fuera.length === 0 || total === 0) return null;

  return (
    // La frase va de una pieza y no troceada por `{}`: partida en varios nodos
    // de texto, ni una búsqueda del navegador ni un test la encuentran.
    // EL SUJETO ES LA REJILLA, no sus entrenos. «3 de tus 10 entrenos no caben»
    // suena a que sus entrenos están mal; lo que pasa es lo contrario, y el
    // propio docblock de arriba ya lo decía («habla de la REJILLA, no del
    // entreno»). La frase ahora lo dice también.
    <p className="text-xs leading-snug text-muted-foreground">
      {`La rejilla todavía no tiene casilla para ${fuera.length} de tus ${total} entrenos de esta celda.`}
    </p>
  );
}

/**
 * DE DÓNDE SALE EL DESCANSO DE ESTA CELDA, DICHO UNA VEZ Y DEBAJO DE LA TABLA.
 *
 * Dos cosas distintas, y las dos se dicen aquí porque las dos son sobre la celda
 * entera y no sobre una casilla:
 *
 *   · **Deducido** (`descansoDerivado`, marca `r≈`). Él no lo escribió: la
 *     salida `c/` es un tiempo de CICLO y el descanso es lo que sobra tras nadar
 *     la repetición. Se despeja con el ritmo medio de la zona para el NIVEL de
 *     la celda. La cuenta está entera, pero el número no es suyo ni de su
 *     atleta: es del nivel, que es una convención del catálogo. Decir de dónde
 *     sale no es adorno — hacerlo pasar por su notación es el defecto que esta
 *     casa ya ha pagado.
 *   · **Incompleto** (`descansoCompleto: false`, marca `r≥`). Parte de la
 *     recuperación está en una unidad que no es la del trabajo y no hay ritmo
 *     con el que pasarla. Sin comprobar no es «bien», es sin comprobar.
 *
 * ── Por qué aquí y no en cada casilla ───────────────────────────────────────
 * Medido sobre el catálogo (472 celdas · 3.884 filas): **4.103 casillas** dirían
 * «sin medir» si se escribiera casilla a casilla, contra 2.520 filas que sí
 * tienen un descanso que enseñar. Sería el muro que él ya cortó dos veces —los
 * avisos naranjas y la leyenda de colores—, y además diciendo lo mismo en todas:
 * la cuenta se rompe por CÓMO está escrita la celda entera, no por una casilla.
 * Así que va una línea, en el tono de la tabla, y las casillas se quedan con lo
 * que sí saben.
 */
function DescansoSinContar({
  matriz,
  zona,
  nivel,
}: {
  matriz: MatrizCeldaOk;
  zona: string;
  nivel: number;
}) {
  const filas = matriz.esqueleto.rows;
  const unidadDeLaCelda = matriz.semilla.unidad;
  // Una marca solo se explica si de verdad está pintada en la tabla: explicar
  // una que no se ve es justificar el sistema, no ayudar a leerlo. Y lo que
  // está pintado se pregunta a la MISMA función que lo pinta, no a los campos
  // sueltos: desde el 2026-08-29 una casilla puede llevar `descansoSegundos` y
  // aun así escribirlo con `r=` —cuando el número es suyo, en la otra unidad—,
  // así que mirar el campo ya no dice qué marca se ve.
  const notacion = (r: (typeof filas)[number], c: MatrixCell) =>
    descansoDeCasilla(
      c,
      r.rasgos.descansoCompleto,
      unidadDeLaCelda,
      r.rasgos.descansoDerivado ?? false,
      zona,
    );
  const conDescanso = (r: (typeof filas)[number]) =>
    r.cells.some((c) => c !== null && notacion(r, c) !== null);
  const hayDeducido = filas.some((r) => r.rasgos.descansoDerivado === true && conDescanso(r));
  // LO QUE FALTA, SOLO SI SE VE QUE FALTA. Que la cuenta esté incompleta no
  // basta: desde que la recuperación que él escribe en la otra unidad SÍ se
  // escribe, hay celdas con la cuenta incompleta y TODAS sus casillas con su
  // descanso puesto. Ahí esta línea diría «donde no pone descanso es que no hay
  // nada contado» sin que falte ninguno — explicaría un hueco que no existe.
  const hayIncompleto = filas.some(
    (r) => !r.rasgos.descansoCompleto && r.cells.some((c) => c !== null && notacion(r, c) === null),
  );
  // Y el `r≥` se explica solo si alguna casilla lo escribe de verdad.
  const haySuelo = filas.some((r) =>
    r.cells.some((c) => c !== null && notacion(r, c)?.startsWith("r≥") === true),
  );
  if (!hayDeducido && !hayIncompleto) return null;
  // QUÉ MARCA SE EXPLICA: la que de verdad se ve. En natación la casilla escribe
  // la SALIDA (`C/≈1'`) y no un `r≈`, y explicar una marca que no está pintada
  // es justificar el sistema en vez de ayudar a leerlo.
  const haySalidas = filas.some((r) => r.cells.some((c) => (c?.salidas?.length ?? 0) > 0));
  const marcaDeducida = haySalidas ? "C/≈" : "r≈";

  const unidad = matriz.semilla.unidad;
  const otraUnidad = unidad === "m" ? "en tiempo (la salida «c/»)" : "en metros";
  const estaUnidad = unidad === "m" ? "metros" : "tiempo";

  return (
    <p className="text-xs leading-snug text-muted-foreground">
      {(hayDeducido
        ? `Lo que pone «${marcaDeducida}» no lo escribiste tú: la salida «c/» es el tiempo de ciclo, y el ` +
          `descanso es lo que sobra tras nadar la repetición al ritmo medio de ${zona} para N${nivel}. Es el ` +
          `ritmo del NIVEL, no el de tu atleta.`
        : ``) +
        (hayDeducido && hayIncompleto ? " " : "") +
        // Cuando NO hay nada deducido, esta frase sale palabra por palabra como
        // estaba: es una línea que él ya ha leído en pantalla y no hay motivo
        // para reescribírsela. Lo único que cambia es la entradilla, para que
        // encadene con la de arriba cuando las dos aparecen.
        (hayIncompleto
          ? `${hayDeducido ? "Y además, " : "Aquí "}el descanso no se puede contar entero: parte está escrita ` +
            `${otraUnidad} y sin el ritmo de ${zona} no se pasa a ${estaUnidad}.` +
            (haySuelo ? " Lo que pone «r≥» es un mínimo." : "") +
            " Donde no pone descanso es que no hay nada contado: la rejilla no lo estima."
          : ``)}
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* La leyenda — qué significa cada cosa                                        */
/* -------------------------------------------------------------------------- */

/**
 * Qué significa cada marca. Solo las que hay en pantalla, y solo las que él no
 * puede deducir de la propia marca: «guardado», «no cabe» o los botones de
 * TrainingPeaks se explican solos, y explicar los ejes de la rejilla a quien
 * escribió la doctrina es justificar el sistema, no ayudarle a decidir.
 */
function Leyenda({ matriz }: { matriz: MatrizCeldaOk }) {
  const hayTope = matriz.pasos.some((p) => p.topeDeNivel);
  const hayNueva = matriz.casillasFueraDeVocabulario.length > 0;
  const hayCompuesta = matriz.esqueleto.rows.some((r) =>
    r.cells.some((c) => c !== null && esCompuesta(c)),
  );

  const entradas: Array<{ marca: React.ReactNode; texto: string }> = [
    {
      // LA PUERTA, LA PRIMERA. De nada sirve que se pueda escribir si no se ve
      // que se puede: «la veo poco accesible para que, si quiero, entre a la
      // celda y edite».
      marca: <span className="font-medium text-foreground">pincha una casilla</span>,
      texto: "se abre para escribirla, tenga algo dentro o no.",
    },
  ];

  if (hayCompuesta) {
    // Una sola línea y solo cuando hay compuestas. Dice lo único que él no puede
    // deducir mirando la casilla: por qué está ahí. Lo de «todavía no se copian»
    // se ha ido con la causa — se copian enteras, las dos series.
    entradas.push({
      marca: <span className="font-medium text-foreground">4x50 + 4x25</span>,
      texto: "dos tamaños en la misma serie: ahí no cabía ninguna con repeticiones iguales.",
    });
  }

  if (hayNueva) {
    entradas.push({
      marca: <span className="font-medium text-foreground">✎ repetición nueva</span>,
      texto: "esa repetición no está entre las que usas en esta celda.",
    });
  }

  if (hayTope) {
    entradas.push({
      marca: <span className="font-medium text-foreground">tope del nivel</span>,
      texto: "más volumen ya es el nivel siguiente.",
    });
  }

  /* ── EL EMPATE, EXPLICADO UNA VEZ ─────────────────────────────────────────
     Solo cuando lo hay, como el resto. Y dice lo único que la marca de la
     casilla no puede decir en tres palabras: que el número es suyo, que la
     ELECCIÓN no, y que sigue siendo suya la última palabra. Hoy pasa en una
     celda del catálogo (natación · Z6 · desarrollo_habilidad · N6). */
  if (matriz.empatesDeSalida.length > 0) {
    entradas.push({
      marca: <span className="font-medium text-foreground">⚖ salida elegida por la app</span>,
      texto:
        "ahí escribes dos salidas distintas las mismas veces y la rejilla se ha quedado con una. " +
        "El número es tuyo; la elección entre las dos, no. Dinos cuál va.",
    });
  }

  /* ── AQUÍ IBA «⚠ sin descanso», Y SE VA CON LA DECISIÓN QUE LO SOSTENÍA ────
     La entrada glosaba `AVISO_SIN_DESCANSO_ENTERO`: «la rejilla no escribe la
     recuperación: el descanso lo pones tú en el destino». Eso era verdad
     mientras la casilla no tuviera el dato, y él lo ha revocado el 2026-08-20:
     *«en estas celdas no se ve el descanso; esto es súper importante, ponerlo»*.
     Desde hoy la casilla SÍ lo escribe (ver `descansoDeCasilla`), así que
     repetir aquí la frase contraria sería contradecir en la leyenda lo que la
     tabla enseña dos centímetros más arriba.

     Y EL ARREGLO DE FONDO YA ESTÁ HECHO (2026-08-22): `casilla-a-estructura.ts`
     lee `descanso`, `descansoSegundos` y `salidas`, así que lo que se COPIA sí
     lleva la recuperación. El ⚠ de `CopiarCasilla` solo sale ya cuando la
     casilla de verdad no trae ninguna, y al lado va la marca (`C/≈`, `r≈`,
     `r≥`) cuando el número que se copia no es suyo. */

  return (
    <dl className="grid gap-x-3 gap-y-1 text-xs leading-snug text-muted-foreground sm:grid-cols-[auto_1fr]">
      {entradas.map((e, i) => (
        <React.Fragment key={i}>
          <dt className="whitespace-nowrap sm:text-right">{e.marca}</dt>
          <dd>{e.texto}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos                                                                      */
/* -------------------------------------------------------------------------- */

function Avisos({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null;
  return (
    <details className="rounded border bg-background px-2 py-1.5">
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground pointer-coarse:py-3.5">
        {avisos.length} {avisos.length === 1 ? "aviso" : "avisos"} de la rejilla
      </summary>
      <ul className="mt-1.5 space-y-1">
        {avisos.map((a) => (
          <li key={a} className="flex gap-1.5 text-xs leading-snug text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-2.5 shrink-0" aria-hidden />
            <span>{a}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
