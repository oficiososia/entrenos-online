"use client";

/**
 * LA MATRIZ DE UNA CELDA, EN PANTALLA. Se mira Y SE ESCRIBE.
 *
 * Filas hacia el esfuerzo más CONTINUO a volumen fijo; columnas subiendo la
 * DOSIS. Cada casilla —llena o hueca— abre `EditorCasilla`, que guarda con
 * `upsertCatalogCell`: la MISMA acción que usa la hoja, para que no haya una
 * segunda ruta de escritura. El panel no guarda por su cuenta ni premarca.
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
import { AVISO_SIN_DESCANSO_ENTERO, CopiarCasilla } from "@/components/library/copiar-casilla";
import { EditorCasilla, type CasillaParaEditar } from "@/components/library/editor-casilla";
import type { MetricaDeZona } from "@/lib/library/casilla-a-estructura";
import type { HuecoUbicado, MatrizCeldaOk, PeldanoEnLaMatriz } from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import {
  esCompuesta,
  notacionDeCasilla,
  notacionDeDosis,
  notacionDeVolumen,
  piezaEfectiva,
  type MatrixCell,
} from "@/lib/workouts/cell-matrix";
import { cn } from "@/lib/utils";

/** `0.028` → `"2,8"`. En castellano la coma decimal no es opcional. */
function pct(x: number, decimales = 1): string {
  return (x * 100).toFixed(decimales).replace(".", ",");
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

export function CellMatrixPanel({ workoutId }: { workoutId: number }) {
  const router = useRouter();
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
  /** La casilla abierta para escribir. `null` = no hay ninguna. */
  const [editando, setEditando] = React.useState<CasillaParaEditar | null>(null);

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
  // Lo que hay HOY escrito como entreno de esta celda en este nivel: el
  // peldaño 1, que es exactamente lo que `upsertCatalogCell` sustituye. Sale
  // de lo ya leído — ni una consulta más — y se enseña dentro del editor para
  // que se vea qué se cambia antes de cambiarlo.
  const textoActual =
    matriz.peldanosUbicados.find((u) => u.indice === 1)?.texto?.trim() || null;

  return (
    <div className="space-y-3">
      <Rejilla
        matriz={matriz}
        zona={coordenada.zona}
        disciplina={coordenada.disciplina}
        metrica={metrica}
        onEditar={setEditando}
      />

      <FueraDeLaRejilla matriz={matriz} />

      <Leyenda matriz={matriz} />

      <details className="group">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          De dónde sale esta rejilla
          {matriz.avisos.length > 0 ? ` · ${matriz.avisos.length} aviso(s)` : ""}
        </summary>
        <div className="mt-2 space-y-3">
          <Semilla matriz={matriz} nivel={coordenada.nivel} peldanos={peldanos} />
          <Parametros matriz={matriz} />
          <Avisos avisos={matriz.avisos} />
        </div>
      </details>

      {/* LA CLAVE NO ES DECORATIVA. React conserva el estado de un componente
          que se re-renderiza: sin atarla a la casilla abierta Y a la recarga, el
          campo seguiría enseñando el texto de la casilla anterior después de
          guardar. Mismo problema y misma cura que el selector de calentamiento
          de la ficha del bloque. */}
      {editando ? (
        <EditorCasilla
          key={`${editando.fila}:${editando.col}:${recarga}`}
          abierto
          onCerrar={() => setEditando(null)}
          coordenada={coordenada}
          casilla={editando}
          textoActual={textoActual}
          onGuardado={() => {
            // La tabla vuelve a leer (la pinta el cliente) y la escalera de
            // arriba también (esa la pinta el servidor). Ver `recarga`.
            setRecarga((n) => n + 1);
            router.refresh();
          }}
        />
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
      <p className="text-xs text-muted-foreground">
        Partiendo de tu entreno · N{nivel} · {peldanos} peldaños en la celda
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
          : "La rejilla no contiene tu propio entreno"}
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

  return (
    <div>
      <p className="mb-1 text-xs text-muted-foreground">
        Parámetros, medidos de tus entrenos en esta celda
      </p>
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
  onEditar,
}: {
  matriz: MatrizCeldaOk;
  zona: string;
  /** Para qué disciplina se formatea al copiar una casilla. */
  disciplina: DisciplineCode;
  /** La métrica observada en la semilla (`PZ4` vs `Z4`). Puede no haberla. */
  metrica?: MetricaDeZona;
  /** Ha pinchado una casilla para escribirla. */
  onEditar: (casilla: CasillaParaEditar) => void;
}) {
  const { esqueleto, pasos } = matriz;
  const unidad = matriz.semilla.unidad;
  /**
   * La dosis de la PRIMERA columna. Es la vara con la que se nombra el eje de
   * filas: la de la izquierda, que es la que queda pegada a la etiqueta. No es
   * necesariamente la columna base — desde que el eje también baja, la dosis de
   * partida puede tener columnas a su izquierda.
   */
  const volumenIzquierda = esqueleto.volumes[0] ?? matriz.semilla.volumen;
  const fueraDeVocabulario = new Set(
    matriz.casillasFueraDeVocabulario.map((c) => `${c.fila}:${c.col}`),
  );
  const suyas = peldanosPorCasilla(matriz);
  // Los huecos, por coordenada: cada casilla en blanco sabe por qué lo está.
  const huecos = new Map(matriz.huecos.map((h) => [`${h.fila}:${h.col}`, h]));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">
          Rejilla de la celda: las filas parten el volumen, las columnas lo suben.
        </caption>
        <thead>
          <tr>
            {/* EL EJE DE FILAS, NOMBRADO ARRIBA Y UNA SOLA VEZ. Con la cabecera
                puesta, cada fila solo tiene que decir su tamaño (`≈50 m`) y no
                hace falta explicar nada dentro de la casilla. */}
            <th
              scope="col"
              className="w-20 text-left align-bottom text-xs font-normal text-muted-foreground"
            >
              trozos de
            </th>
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
          </tr>
        </thead>
        <tbody>
          {esqueleto.rows.map((row, i) => (
            <tr key={i}>
              {/* EL TAMAÑO DEL TROZO, NO CUÁNTOS. Ver `etiquetaDeFila`. */}
              <th
                scope="row"
                className="text-left align-top text-xs font-medium tabular-nums text-muted-foreground"
                title={
                  `Tamaño de trozo en la primera columna (${volumen(volumenIzquierda, unidad)}); ` +
                  `hacia la derecha sube con la dosis. Continuidad de la fila: ` +
                  `≈${row.targetContinuity.toFixed(2).replace(".", ",")}`
                }
              >
                {etiquetaDeFila(row, volumenIzquierda, unidad)}
              </th>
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
                    tuyos={suyas.get(`${i + 1}:${j + 1}`) ?? []}
                    fueraDeVocabulario={fueraDeVocabulario.has(`${i + 1}:${j + 1}`)}
                    hueco={huecos.get(`${i + 1}:${j + 1}`) ?? null}
                    onEditar={(notacion) => onEditar({ fila: i + 1, col: j + 1, notacion })}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Cómo se llama una fila: por el TAMAÑO de sus trozos (`≈50 m`, `≈1'30"`), o
 * `seguido` cuando no parte nada.
 *
 * ── Por qué ya no cuenta trozos (su corrección del 2026-08-18) ──────────────
 * «no quiero que ponga el número de trozos: ¿cómo lo va a medir en series mixtas
 * de más de una cosa?». Tenía dos razones, y la segunda ni siquiera hacía falta
 * que hubiera compuestas:
 *
 *   1. En una serie mixta el recuento no significa nada. `5x50 + 2x25` son siete
 *      trozos literales y 6,55 EFECTIVOS, y la fila donde cae es la de 6,55.
 *   2. **El recuento tampoco era constante a lo largo de la fila**, que era
 *      justo lo que la etiqueta prometía («las repeticiones se mantienen»).
 *      Medido en su Z7·N2: la fila ≈0,083 son `12x25 · 14x25 · 15x25 · 16x25 ·
 *      18x25` y la etiqueta decía «12 trozos» — falsa en cuatro de cinco
 *      columnas. Lo que se conserva ahí es la PIEZA: 25 m en las cinco.
 *
 * ── De dónde sale el número, y por qué de ahí ───────────────────────────────
 * De la casilla de la PRIMERA COLUMNA, que es la que el entrenador tiene justo
 * al lado al leer la etiqueta: `piezaEfectiva` = volumen × continuidad. Con
 * `6x50` da 50 clavados; con `4x50 + 4x25`, 41,7.
 *
 * Medirlas TODAS en la misma columna es lo que hace que el eje no se pueda
 * repetir ni desordenar: dentro de una columna el volumen es fijo, así que la
 * pieza efectiva es proporcional a la continuidad de cada casilla, y las
 * continuidades de dos filas distintas nunca coinciden (si coincidieran serían
 * la misma casilla). Tomarlo de «la primera casilla no nula» de cada fila
 * mezclaba columnas y podía sacar dos filas con la misma etiqueta o al revés.
 *
 * Cuando esa columna está vacía en esa fila se usa el NOMINAL de la fila
 * (`continuidad objetivo × volumen de la primera columna`), que es la misma
 * magnitud sin realizar. Mejor eso que dejar la fila sin nombre.
 *
 * Redondeado a la unidad entera, NO al grano de la piscina: con un grano de 25 m
 * dos filas contiguas de su Z7·N2 (≈42 m y ≈50 m) colapsarían las dos en «50 m»
 * y el eje enseñaría la misma etiqueta dos veces. Un `≈42 m` dice algo
 * verdadero —esta fila es más fina que la de los 50 limpios—; un «50 m»
 * repetido, no.
 */
export function etiquetaDeFila(
  row: {
    targetContinuity: number;
    cells: ReadonlyArray<Pick<MatrixCell, "volume" | "continuity"> | null>;
  },
  volumenIzquierda: number,
  unidad: "m" | "s",
): string {
  const primera = row.cells[0];
  const trozo = primera ? piezaEfectiva(primera) : row.targetContinuity * volumenIzquierda;
  if (!(trozo > 0)) return "—";
  // El volumen entero de una tirada. «≈300 m» ahí repetiría la cabecera de la
  // columna y perdería lo único que importa de esa fila.
  if (trozo >= volumenIzquierda - 1e-9) return "seguido";
  return `≈${notacionDeVolumen(Math.round(trozo), unidad)}`;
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
  tuyos,
  fueraDeVocabulario,
  hueco,
  onEditar,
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
  /** Entrenos de esta celda que ya ocupan esta casilla. Vacío = solo propuesta. */
  tuyos: PeldanoEnLaMatriz[];
  /** Su repetición no está entre las que él escribe en esta celda. */
  fueraDeVocabulario: boolean;
  /** Por qué está en blanco, cuando lo está. `null` en las casillas con forma. */
  hueco: HuecoUbicado | null;
  /** Abre esta casilla para escribirla, con la notación que ya tiene. */
  onEditar: (notacion: string) => void;
}) {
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
       (`scripts/eval/_matriz-huecos-panorama.ts`, 472 celdas · 10.433 casillas):
       de los **1.942 huecos, 1.921 chocan con un tope — el 98,9%**. Atar el
       ámbar a eso no reserva nada: repinta casi todos los huecos del catálogo, y
       en `ciclismo·Z8·mantenimiento·N7` son 53 frases naranjas en una sola
       pantalla. Eso es exactamente el muro de color que él cortó.

       Lo que la medición enseña es que chocar con el tope no es la excepción:
       es la FORMA de la rejilla —sus esquinas—, porque el eje de filas va
       anclado en las continuidades de sus peldaños y las de una columna no
       sirven para otra. Así que el motivo se dice en el tono de la tabla, como
       información, y el ámbar se queda sin usar aquí. */
    return (
      <button
        type="button"
        onClick={() => onEditar("")}
        className={cn(
          CASILLA_PINCHABLE,
          "flex h-full min-h-14 flex-col justify-center gap-0.5 rounded-md border border-dashed px-2 py-1.5",
        )}
        title={
          hueco
            ? `${hueco.texto}. Pincha para escribir aquí lo tuyo.`
            : "Pincha para escribir aquí lo tuyo."
        }
      >
        <span className="text-xs leading-snug text-foreground/70 underline-offset-2 group-hover:underline">
          + escribe el tuyo
        </span>
        {hueco ? (
          <span className="block text-xs leading-snug text-muted-foreground">{hueco.texto}</span>
        ) : null}
      </button>
    );
  }

  const desvio = cell.volumeDeviation;
  const exacto = desvio <= 1e-9;
  const guardado = tuyos.length > 0;
  // `4x50Z7` o `4x50Z7 + 4x25Z7`. La escribe `cell-matrix.ts` para que el texto
  // que se pinta sea EXACTAMENTE el que se prellena en el editor y el que citan
  // los avisos. Ver `notacionDeCasilla`.
  const notacion = notacionDeCasilla(cell, zona, unidad);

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
        "group/casilla flex h-full min-h-14 flex-col gap-0.5 rounded-md border px-2 py-1.5",
        // TRES ESTADOS, A UN VISTAZO Y SIN LEYENDA (su encargo). El hueco ya se
        // distingue por el trazo discontinuo; entre las otras dos, lo que separa
        // «esto es un entreno de la celda» de «esto lo propone la rejilla» es el
        // PESO de la casilla: la suya va sobre fondo y con borde marcado, la
        // propuesta va en trazo tenue sobre el fondo de la página. No es un muro
        // de color —él lo cortó— sino la misma diferencia que hay entre lo
        // escrito y lo sugerido.
        guardado ? "border-foreground/30 bg-muted/50" : "border-border/60 bg-background",
      )}
    >
      <button type="button" onClick={() => onEditar(notacion)} className={CASILLA_PINCHABLE}>
        {/* Su notación: `8x200Z4` en metros, `16x1'PZ4` en tiempo. Ver `dosis`. */}
        <code className="block font-mono text-xs font-medium leading-snug text-foreground underline-offset-2 group-hover:underline">
          {notacion}
        </code>
        {/* EL VOLUMEN DE LA CASILLA, a secas. La aritmética que llevaba detrás
            (`+1,7% de 1380 m`) justificaba la banda de ±3% del motor y no
            cambiaba nada de lo que él hace; que no cuadre al milímetro se dice
            con el color, sin gastar una línea. */}
        <span
          className={cn(
            "block text-xs leading-snug tabular-nums",
            exacto ? "text-muted-foreground" : "text-amber-700 dark:text-amber-500",
          )}
          title={exacto ? undefined : `La columna pide ${volumen(volumenColumna, unidad)}.`}
        >
          {volumen(cell.volume, unidad)}
        </span>
        {/* YA ESTÁ GUARDADO. Hasta hoy solo la semilla podía decirlo, y solo en
            la columna base: de una escalera de diez, la rejilla marcaba uno. */}
        {guardado ? (
          <span className="block text-xs font-medium leading-snug text-foreground">
            {tuyos.length === 1 ? "guardado" : `${tuyos.length} entrenos tuyos`}
          </span>
        ) : null}
        {/* ── VARIOS ENTRENOS EN UNA CASILLA: SE DICE, NO SE PRESUME ──────────
            Ponía «4 guardados», que se lee como un mérito de la rejilla. Es lo
            contrario, y él lo vio en pantalla: «al intentar agrupar las filas se
            unen entrenos en celdas y esto no es viable, porque si es real no
            puede haber más de un entreno por celda».

            Medido sobre el catálogo: 558 de 2.353 casillas (23,7%) llevan más de
            un entreno suyo, y 1.435 entrenos están apilados. No es un caso raro.

            La causa es del MODELO, no del pintado: los dos ejes de la rejilla son
            volumen y tamaño de trozo, y `MatrixCell` declara que la casilla es
            «la FORMA, sin el descanso (que es doctrina)». Una familia entera de
            sus progresiones cambia SOLO el descanso —su carrera·Z4·N1 son diez
            peldaños de `10x2'Z4` con la recuperación bajando de 2' a 30"—, así
            que los diez miden lo mismo en los dos ejes y caen en la misma
            casilla.

            Aquí no se arbitra ni se esconde: se dice lo único que es cierto en
            todos los casos —que estos dos ejes no los separan— y los peldaños
            siguen enlazados debajo para que él vea cuáles son. Si el descanso
            debe ser un eje es doctrina suya, y no se decide desde un componente. */}
        {tuyos.length > 1 ? (
          <span className="block text-xs leading-snug text-muted-foreground">
            esta tabla no los distingue: mismo volumen y mismo trozo
          </span>
        ) : null}
        {/* VARIACIÓN, NO FALLO. Se informa y no se rechaza: es su doctrina. La
            marca va sola — enumerar aquí su vocabulario repetía diez valores en
            cada casilla y tapaba la rejilla. */}
        {fueraDeVocabulario ? (
          <span className="block text-xs leading-snug text-muted-foreground">
            ✎ repetición nueva
          </span>
        ) : null}
      </button>
      {/* Los enlaces al peldaño van FUERA del botón: un `<a>` dentro de un
          `<button>` no es HTML válido y el navegador lo desmonta a su manera. */}
      {guardado ? (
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
                className="text-xs leading-snug text-muted-foreground underline underline-offset-2 hover:text-foreground"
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
      />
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
  const haySinDescanso = matriz.esqueleto.rows.some((r) =>
    r.cells.some((c) => c !== null && c.reps > 1),
  );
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

  if (haySinDescanso) {
    entradas.push({
      marca: (
        <span className="font-medium text-amber-700 dark:text-amber-500">⚠ sin descanso</span>
      ),
      texto: AVISO_SIN_DESCANSO_ENTERO,
    });
  }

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
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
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
