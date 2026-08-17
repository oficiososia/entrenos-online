"use client";

/**
 * LA MATRIZ DE UNA CELDA, EN PANTALLA. Se mira Y SE ESCRIBE.
 *
 * Filas hacia el esfuerzo más CONTINUO a volumen fijo; columnas subiendo la
 * DOSIS. Es la doctrina de la celda-matriz puesta donde él puede mirarla, que
 * hasta hoy solo existía en `scripts/eval/`.
 *
 * ── SE PUEDE RELLENAR (2026-08-17) ──────────────────────────────────────────
 * Su diagnóstico, literal: «está muy hecho todo para que lo vea la IA o los
 * agentes y poco para el ojo humano… la veo poco accesible para que, si quiero,
 * entre a la celda y edite». Hasta hoy esta tabla enseñaba trece formas
 * posibles y no dejaba escribir NINGUNA. Ahora cada casilla —llena o hueca— es
 * un botón que abre `EditorCasilla`, y desde ahí se guarda en el catálogo con
 * `upsertCatalogCell`, la MISMA acción que usa la hoja. No hay una segunda ruta
 * de escritura.
 *
 * ── Lo que este panel sigue sin hacer ───────────────────────────────────────
 * No guarda por su cuenta: abrir, mirar y medir no tocan nada, y escribir es
 * siempre un clic suyo. No premarca. No propone texto de entreno (eso lo pone
 * el generador, y es otra fase).
 *
 * ── LA ESCALERA ESTÁ DENTRO DE LA REJILLA (su corrección, 2026-08-16) ───────
 * «No pueden convivir la rejilla de celda y la progresión… la escalera ya está
 * dentro de la rejilla; la escalera es la interpretación de la nueva rejilla».
 * Para que eso sea verdad la tabla tiene que poder marcar TODA su escalera, no
 * solo el entreno del que nació (`semillaEnLaMatriz`, y encima únicamente en la
 * columna base). De eso se encarga `matriz.peldanosUbicados`, y aquí se pinta:
 * cada casilla suya marcada y enlazada al peldaño de la escalera, y los que NO
 * caben LISTADOS debajo de la tabla —visibles, no escondidos en un aviso—,
 * porque un entreno suyo que la rejilla no puede representar es información de
 * primera.
 *
 * ── LA VOZ ES DE TÚ ─────────────────────────────────────────────────────────
 * Quien mira esta pantalla ES el entrenador, así que la pantalla le habla a él:
 * «tu entreno», «aquí tú escribes». Los COMENTARIOS siguen en tercera persona
 * («él escribe», «su doctrina») porque los lee quien programa, y ahí sí es un
 * tercero. Ojo al falso amigo: «su atleta» se queda en tercera, que es de quien
 * habla el entrenador.
 *
 * El contrato visual está copiado de `import-tp-grid.tsx`, que es la única
 * rejilla 2D que ya funcionaba en esta app: casillas en estados distintos, los
 * huecos EN BLANCO con su motivo, y nada aprobado por defecto. Se copia el
 * contrato, no el componente — sus ejes son otros (nivel × peldaño).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Target } from "lucide-react";

import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";
import { AVISO_SIN_DESCANSO_ENTERO, CopiarCasilla } from "@/components/library/copiar-casilla";
import { EditorCasilla, type CasillaParaEditar } from "@/components/library/editor-casilla";
import type { MetricaDeZona } from "@/lib/library/casilla-a-estructura";
import type { MatrizCeldaOk, PeldanoEnLaMatriz } from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import { notacionDeDosis, notacionDeVolumen } from "@/lib/workouts/cell-matrix";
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
        <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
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
      <p className="text-[11px] text-muted-foreground">
        <span className="tabular-nums">{volumen(s.volumen, s.unidad)}</span> en zona · {s.piezas}{" "}
        trozos · continuidad{" "}
        <span className="tabular-nums">{s.continuidad.toFixed(3).replace(".", ",")}</span>
        {" · "}
        {/* CONTENCIÓN: cuántos de sus peldaños tienen fila en este eje. Es la
            pregunta del eje de continuidad, y hasta el 2026-08-16 la respuesta
            en su celda de carrera·Z3·N5 era 6 de 10. Convive con la de CASILLA
            (arriba, junto a la tabla): tener fila y tener casilla son cosas
            distintas, y confundirlas convierte un hueco normal del eje de
            volumen en un fallo del eje de filas. */}
        <span title="Entrenos tuyos de esta celda cuya FORMA tiene fila en la rejilla, tengan casilla o no.">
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
          "inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px]",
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
      <p className="mb-1 text-[11px] text-muted-foreground">
        Parámetros — medidos de tus entrenos en esta celda, no elegidos aquí (pasa el ratón para ver
        de dónde sale cada uno)
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <li
            key={i.etiqueta}
            title={i.procedencia}
            className="cursor-help rounded border bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground"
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
  const fueraDeVocabulario = new Set(
    matriz.casillasFueraDeVocabulario.map((c) => `${c.fila}:${c.col}`),
  );
  const suyas = peldanosPorCasilla(matriz);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">
          Rejilla de la celda: cada fila parte el volumen en más o menos trozos y cada columna
          sube el volumen. Pincha una casilla para escribirla en tu biblioteca.
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="w-20 text-left align-bottom text-[11px] font-normal text-muted-foreground"
            >
              cómo se parte
            </th>
            {pasos.map((paso, j) => (
              <th
                key={j}
                scope="col"
                className="text-left align-bottom text-[11px] font-normal text-muted-foreground"
              >
                {/* SU NOTACIÓN también en la cabecera. Decía `2880 s`, `3540 s`:
                    ningún entrenador piensa en segundos, eso son 48' y 59'. */}
                <span className="block font-medium tabular-nums text-foreground">
                  {volumen(paso.volume, unidad)}
                </span>
                {paso.nominal === 0 ? (
                  <span className="block">base</span>
                ) : (
                  <span className="block tabular-nums">
                    +{pct(paso.real)}%{" "}
                    {Math.abs(paso.real - paso.nominal) > 1e-9
                      ? `(pedía +${pct(paso.nominal)}%)`
                      : null}
                  </span>
                )}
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
              {/* EN TROZOS, NO EN DECIMALES. Decía `≈0,42`, y eso no es un
                  idioma que hable nadie: es la continuidad de la fila tal cual
                  la calcula el motor. Un entrenador piensa «esta fila lo parte
                  en siete». El número sigue estando, en el `title`, para quien
                  quiera contrastarlo. Las repeticiones son constantes a lo largo
                  de una fila —es la definición del eje—, así que tomar las de su
                  primera casilla no inventa nada. */}
              <th
                scope="row"
                className="text-left align-top text-[11px] font-medium tabular-nums text-muted-foreground"
                title={`Continuidad de la fila: ≈${row.targetContinuity.toFixed(2).replace(".", ",")}`}
              >
                {etiquetaDeFila(row)}
              </th>
              {row.cells.map((cell, j) => (
                <td key={j} className="align-top">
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
                    vocabulario={matriz.vocabulario}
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
 * Cómo se llama una fila cuando la mira una persona: `7 trozos`, o `seguido`
 * cuando no parte nada.
 *
 * Las repeticiones se mantienen a lo largo de una fila —sube el volumen y sube
 * la pieza, que es la definición del eje—, así que las de su primera casilla
 * valen para toda la fila. Si la fila entera está vacía no se inventa nada: se
 * escribe el único número que hay.
 */
function etiquetaDeFila(row: {
  targetContinuity: number;
  cells: ReadonlyArray<{ reps: number } | null>;
}): string {
  const primera = row.cells.find((c) => c !== null);
  if (!primera) return `≈${row.targetContinuity.toFixed(2).replace(".", ",")}`;
  return primera.reps === 1 ? "seguido" : `${primera.reps} trozos`;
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
  vocabulario,
  onEditar,
}: {
  cell: { reps: number; piece: number; volume: number; volumeDeviation: number } | null;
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
  vocabulario: number[];
  /** Abre esta casilla para escribirla, con la notación que ya tiene. */
  onEditar: (notacion: string) => void;
}) {
  if (cell === null) {
    // HUECO: en blanco y con el motivo, nunca rellenado con la casilla de al
    // lado. Rellenar es lo que producía `2x775` cuatro veces seguidas. Pero SÍ
    // se puede escribir: que la rejilla no sepa proponer una forma ahí no
    // significa que él no tenga una.
    return (
      <button
        type="button"
        onClick={() => onEditar("")}
        className={cn(
          CASILLA_PINCHABLE,
          "flex min-h-14 flex-col justify-center rounded-md border border-dashed px-2 py-1.5",
        )}
        title={`Con esa forma (≈${continuidadFila.toFixed(2)}) no hay manera de repartir ${volumen(volumenColumna, unidad)}. Pincha para escribir aquí lo tuyo.`}
      >
        <span className="text-[11px] italic leading-snug text-muted-foreground underline-offset-2 group-hover:underline">
          no cabe
        </span>
      </button>
    );
  }

  const desvio = cell.volumeDeviation;
  const exacto = desvio <= 1e-9;
  const guardado = tuyos.length > 0;
  const notacion = `${cell.reps}x${dosis(cell.piece, unidad)}${zona}`;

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
        "group/casilla flex min-h-14 flex-col gap-0.5 rounded-md border px-2 py-1.5",
        guardado ? "border-foreground/30 bg-muted/50" : "bg-background",
      )}
    >
      <button type="button" onClick={() => onEditar(notacion)} className={CASILLA_PINCHABLE}>
        {/* Su notación: `8x200Z4` en metros, `16x1'PZ4` en tiempo. Ver `dosis`. */}
        <code className="block font-mono text-[11px] font-medium leading-snug text-foreground underline-offset-2 group-hover:underline">
          {notacion}
        </code>
        {/* LA DESVIACIÓN DE VOLUMEN, SIEMPRE. La banda de ±3% es lo que hace que
            la rejilla tenga filas recorribles; ocultarla sería mentir sobre la
            invariante de la columna. */}
        {exacto ? (
          <span className="block text-[10px] leading-snug tabular-nums text-muted-foreground">
            {volumen(cell.volume, unidad)} · exacto
          </span>
        ) : (
          <span className="block text-[10px] leading-snug tabular-nums text-amber-700 dark:text-amber-500">
            {volumen(cell.volume, unidad)} · {cell.volume > volumenColumna ? "+" : "−"}
            {pct(desvio)}% de {volumen(volumenColumna, unidad)}
          </span>
        )}
        {/* YA ESTÁ GUARDADO. Hasta hoy solo la semilla podía decirlo, y solo en
            la columna base: de una escalera de diez, la rejilla marcaba uno. */}
        {guardado ? (
          <span className="block text-[10px] font-medium leading-snug text-foreground">
            {tuyos.length === 1 ? "guardado" : `${tuyos.length} guardados`}
          </span>
        ) : null}
        {/* VARIACIÓN, NO FALLO. Se informa y no se rechaza: es su doctrina, y ya
            se intentó lo contrario una vez. El texto viejo («pieza que no
            escribe aquí») sonaba a reproche y encima solo se entendía pasando el
            ratón.
            LA ETIQUETA VA CORTA, y la explicación entera está en la leyenda de
            debajo. Se probó a enumerar aquí su vocabulario («aquí tú usas 8',
            10', 12'…») y visto en pantalla el bloque 21 lo repetía IDÉNTICO en
            trece casillas: diez valores por casilla tapaban la rejilla, que es
            lo único que él viene a mirar. */}
        {fueraDeVocabulario ? (
          <span
            className="block text-[10px] leading-snug text-muted-foreground"
            title={
              vocabulario.length > 0
                ? `Aquí tú usas repeticiones de ${vocabulario.map((v) => dosis(v, unidad)).join(", ")}. La de ${dosis(cell.piece, unidad)} es NUEVA: la rejilla propone formas que no has escrito, que es lo que se busca. Información, no reproche.`
                : undefined
            }
          >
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
                className="text-[10px] leading-snug text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                peldaño {t.indice}
              </a>
            ) : (
              <span
                key={t.id}
                title={t.texto}
                className="text-[10px] leading-snug text-muted-foreground"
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
          botones: se avisa y se deja copiar, que la decisión es suya. */}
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
 * VISIBLE, no plegado. Un entreno suyo sin casilla es lo más interesante que
 * puede decir esta pantalla: significa que la rejilla construida para su celda
 * no llega a un entreno que él ya escribió, y eso es información sobre la
 * REJILLA, no un defecto del entreno.
 */
function FueraDeLaRejilla({ matriz }: { matriz: MatrizCeldaOk }) {
  const fuera = matriz.peldanosUbicados.filter((u) => u.casilla === null);
  const total = matriz.peldanosUbicados.length;
  if (fuera.length === 0 || total === 0) return null;

  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2">
      {/* La frase va de una pieza y no troceada por `{}`: partida en tres nodos
          de texto, ni una búsqueda del navegador ni un test la encuentran. */}
      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-500">
        {`${fuera.length} de tus ${total} entrenos de esta celda no caben en ninguna casilla`}
      </p>
      <ul className="mt-1 space-y-1">
        {fuera.map((u) => (
          <li key={u.id} className="text-[10px] leading-snug text-muted-foreground">
            <code className="font-mono text-foreground">{u.texto}</code>
            <span className="block">{u.motivo}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[10px] leading-snug text-muted-foreground">
        No es un fallo de tus entrenos: es que la rejilla, con estos parámetros, no llega hasta
        ellos.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La leyenda — qué significa cada cosa                                        */
/* -------------------------------------------------------------------------- */

/**
 * «Añade qué significa cada cosa» (él, 2026-08-17, viendo la rejilla). Va
 * DEBAJO de la tabla y siempre visible: hasta hoy el significado de `✎` y de la
 * desviación solo existía en un `title`, o sea que había que descubrirlo pasando
 * el ratón por encima. Eso no es una explicación, es un huevo de pascua.
 *
 * Solo se explican las marcas que de verdad hay en pantalla: una leyenda que
 * habla del «tope del nivel» cuando ninguna columna se ha parado enseña una
 * marca que no existe.
 */
function Leyenda({ matriz }: { matriz: MatrizCeldaOk }) {
  const u = matriz.semilla.unidad;
  const hayHueco = matriz.esqueleto.rows.some((r) => r.cells.some((c) => c === null));
  const hayDesvio = matriz.esqueleto.rows.some((r) =>
    r.cells.some((c) => c !== null && c.volumeDeviation > 1e-9),
  );
  const hayTope = matriz.pasos.some((p) => p.topeDeNivel);
  const hayNueva = matriz.casillasFueraDeVocabulario.length > 0;
  const hayTuyas = matriz.peldanosUbicados.some((p) => p.casilla !== null);
  const suVocabulario = matriz.vocabulario.map((v) => dosis(v, u)).join(", ");
  // Solo se explica lo que de verdad hay en pantalla: sin ninguna casilla no hay
  // nada que copiar, y sin ninguna de varias repeticiones no falta ningún
  // descanso. Las dos condiciones pueden ser falsas.
  const hayCopia = matriz.esqueleto.rows.some((r) => r.cells.some((c) => c !== null));
  const haySinDescanso = matriz.esqueleto.rows.some((r) =>
    r.cells.some((c) => c !== null && c.reps > 1),
  );

  const entradas: Array<{ marca: React.ReactNode; texto: string }> = [
    {
      // LA PUERTA, LA PRIMERA. De nada sirve que se pueda escribir si no se ve
      // que se puede: «la veo poco accesible para que, si quiero, entre a la
      // celda y edite».
      marca: <span className="font-medium text-foreground">pincha una casilla</span>,
      texto:
        "se abre para escribirla, tenga algo dentro o no. Antes de guardar se te dice a cuántos " +
        "niveles baja y cuántos entrenos del calendario salen de ahí. Nada se escribe hasta que " +
        "pulsas Guardar.",
    },
    {
      marca: <span className="font-medium text-foreground">cada fila</span>,
      texto:
        "todas las casillas de una fila llevan el mismo volumen; lo que cambia es en cuántos trozos " +
        "se parte. De arriba abajo se va de muchas repeticiones cortas a un esfuerzo seguido.",
    },
    {
      marca: <span className="font-medium text-foreground">cada columna</span>,
      texto:
        "un escalón de volumen. Debajo del total se lee cuánto sube de verdad respecto a la columna " +
        "anterior, y cuánto se había pedido.",
    },
  ];

  if (hayTuyas) {
    // Solo se promete el enlace si de verdad lo hay. Cuando quien pide la matriz
    // no pasa el `variation_index` de cada peldaño, la casilla enseña el número
    // del entreno y no enlaza: anunciar un enlace que no está es peor que no
    // anunciarlo.
    const hayEnlace = matriz.peldanosUbicados.some(
      (p) => p.casilla !== null && p.indice !== null && p.indice !== undefined,
    );
    entradas.push({
      // SIN DUEÑOS: no dice quién lo escribió. «Puede estar si lo ha propuesto
      // el agente o lo ha hecho el entrenador, y punto» (él, 2026-08-17).
      marca: <span className="rounded bg-muted px-1 font-medium text-foreground">guardado</span>,
      texto:
        "esa casilla ya está en tu biblioteca: es uno de los entrenos de esta celda. " +
        (hayEnlace
          ? "El número con almohadilla lleva a su peldaño."
          : "Debajo va el número del entreno."),
    });
  }

  if (hayNueva) {
    entradas.push({
      marca: <span className="font-medium text-foreground">✎ repetición nueva</span>,
      texto:
        `la ${u === "s" ? "duración" : "distancia"} de cada repetición de esa casilla no está entre ` +
        `las que usas en esta celda` +
        (suVocabulario ? ` (aquí usas ${suVocabulario})` : "") +
        `. Es una forma NUEVA, y proponer formas nuevas es para lo que está la rejilla: no es un ` +
        `reproche ni un error.`,
    });
  }

  if (hayDesvio) {
    entradas.push({
      marca: (
        <span className="font-medium text-amber-700 dark:text-amber-500">
          +1,7% de {volumen(matriz.esqueleto.volumes[0] ?? 0, u)}
        </span>
      ),
      texto:
        "el volumen real de esa casilla no cuadra exactamente con el de su columna, y se dice cuánto " +
        "se pasa o se queda corta. Se admite hasta un ±3%; sin ese margen casi ninguna fila se podría " +
        "recorrer de punta a punta.",
    });
  }

  if (hayHueco) {
    entradas.push({
      marca: <span className="italic text-muted-foreground">no cabe</span>,
      texto:
        "con esa forma no hay manera de repartir el volumen de esa columna en repeticiones iguales. " +
        "Se deja en blanco a propósito, en vez de rellenarlo con la casilla de al lado. Aun así se " +
        "pincha y se escribe: que la rejilla no sepa proponer ahí no quiere decir que tú no tengas " +
        "un entreno.",
    });
  }

  if (hayTope) {
    entradas.push({
      marca: <span className="font-medium text-foreground">tope del nivel</span>,
      texto:
        "el eje de volumen se para ahí. Más dosis con esta misma celda ya es la celda del nivel " +
        "siguiente: lo que toca es subir de nivel, no estirar la columna.",
    });
  }

  if (hayCopia) {
    entradas.push({
      marca: <span className="font-medium text-foreground">TrainingPeaks · intervals.icu</span>,
      texto:
        "cada casilla se copia a tu portapapeles en el formato de cada destino, para que la pegues " +
        "allí. No guarda nada en el catálogo ni publica nada en ningún sitio: para guardarla, " +
        "pincha la casilla.",
    });
  }

  if (haySinDescanso) {
    // LA FRASE VIVE UNA SOLA VEZ, y aquí. En la casilla va solo la marca con SU
    // cifra (`sale como 48' seguidos en Z4`): repetir el párrafo entero en cada
    // casilla es exactamente lo que ya tapó la rejilla una vez.
    entradas.push({
      marca: (
        <span className="font-medium text-amber-700 dark:text-amber-500">⚠ sin descanso</span>
      ),
      texto: AVISO_SIN_DESCANSO_ENTERO,
    });
  }

  return (
    <dl className="grid gap-x-3 gap-y-1 text-[10px] leading-snug text-muted-foreground sm:grid-cols-[auto_1fr]">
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
      <summary className="cursor-pointer text-[11px] font-medium text-muted-foreground">
        {avisos.length} {avisos.length === 1 ? "aviso" : "avisos"} de la rejilla
      </summary>
      <ul className="mt-1.5 space-y-1">
        {avisos.map((a) => (
          <li key={a} className="flex gap-1.5 text-[10px] leading-snug text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-2.5 shrink-0" aria-hidden />
            <span>{a}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
