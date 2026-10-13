"use client";

/**
 * REPARTIR CALENTAMIENTOS — la pantalla.
 *
 * ── LA REGLA DURA: GUARDAR ES SIEMPRE UN CLIC SUYO ──────────────────────────
 * Todo lo que hay aquí antes del botón es MIRAR. La propuesta llega hecha desde
 * el servidor y no ha escrito nada; cambiar una fila o marcar una casilla
 * tampoco. La única escritura sale de «Guardar», y antes de que ocurra hay un
 * cartel que dice a cuántos bloques afecta y cuántos son del catálogo
 * compartido. Asociar 300 bloques no se deshace con un clic.
 *
 * ── EL IDIOMA ───────────────────────────────────────────────────────────────
 * Se le habla de TÚ, sin jerga y sin nombres de fichero. Cada frase de esta
 * pantalla existe porque cambia lo que va a hacer; si no, no está escrita.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Flame, Loader2, Snowflake } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDuration, formatVolume } from "@/lib/format";
import { AVISO_ENCAJE_LABELS, type AvisoEncaje } from "@/lib/library/warmup-picker";
import type {
  DisciplinaReparto,
  FilaDelReparto,
  TipoDePieza,
} from "@/lib/library/reparto-calentamientos";
import { aplicarReparto } from "@/app/(app)/library/reparto-actions";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

/* ========================================================================== */
/* Vocabulario de pantalla                                                    */
/* ========================================================================== */

const NOMBRE_DISCIPLINA: Record<DisciplinaReparto, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
};

const DISCIPLINAS: DisciplinaReparto[] = ["natacion", "ciclismo", "carrera"];

/** Cómo se llama la pieza en las frases. Singular y plural, con su artículo. */
const PIEZA_TEXTO: Record<
  TipoDePieza,
  { pelado: string; el: string; sin: string; plural: string }
> = {
  warmup: {
    /** Sin artículo: «no tienen calentamiento», no «no tienen un calentamiento». */
    pelado: "calentamiento",
    el: "el calentamiento",
    sin: "Sin calentamiento",
    plural: "calentamientos",
  },
  cooldown: {
    pelado: "vuelta a la calma",
    el: "la vuelta a la calma",
    sin: "Sin vuelta a la calma",
    plural: "vueltas a la calma",
  },
};

const SIN_PIEZA = "__ninguna__";

/**
 * ¿Esta fila es un HUECO —le falta pieza y hay algo que hacer con ella?
 *
 * Un hueco, un entreno completo y un bloque sin banda medible se ven igual en la
 * base (`default_warmup_session_id IS NULL`) y son tres cosas distintas. Antes
 * de que existiera la marca de entreno completo, este panel contaba a las dos
 * primeras como «bloques que no tienen calentamiento» y les proponía uno; un
 * bloque que el entrenador había declarado sesión entera volvía a salir en la
 * lista de pendientes cada vez que entraba aquí.
 *
 * El tercero entra el 2026-08-30 con la misma regla: tampoco es un pendiente
 * —no hay nada que ponerle mientras esté vacío— así que sale de esta cuenta y
 * tiene la suya. Ver `SinPropuesta` en `lib/library/reparto-calentamientos.ts`.
 */
function esHueco(f: FilaDelReparto): boolean {
  return (
    f.piezaActual == null &&
    f.sinPropuesta !== "entreno_completo" &&
    f.sinPropuesta !== "sin_banda_medible"
  );
}

/**
 * Cómo están repartidos HOY los bloques que ya tienen pieza. «Comparten la
 * misma» es el diagnóstico entero en tres palabras: es lo que pasa en los 340
 * bloques de bici y carrera.
 */
function repartoDeHoy(piezasDistintas: number): string {
  if (piezasDistintas <= 1) return "comparten la misma";
  return `se reparten ${piezasDistintas} piezas`;
}

function tamano(valor: number | null, measure: "meters" | "seconds"): string {
  if (valor == null) return "";
  return measure === "meters" ? formatVolume(valor) : formatDuration(valor);
}

/**
 * Por qué le toca esa pieza, en tres palabras.
 *
 * La regla del reparto —«cuando le pegan varias, te doy una distinta a cada
 * bloque»— se explica UNA vez encima de la tabla, no en cada fila: repetida 162
 * veces deja de leerse y tapa las dos filas donde de verdad hay algo que
 * decidir. Aquí solo queda el número, que sí cambia de fila a fila.
 */
function porQue(fila: FilaDelReparto): string {
  if (fila.motivo === "unica_que_encaja") return "La única que le pega";
  if (fila.motivo === "la_menos_mala") return "Ninguna le pega del todo; ésta es la que menos se aleja";
  return `Le pegan ${fila.nEncajanLimpias}`;
}

/* ========================================================================== */
/* Panel                                                                      */
/* ========================================================================== */

export interface RepartoPanelProps {
  kind: TipoDePieza;
  filas: FilaDelReparto[];
  /** Lo que no se pudo leer. Nunca se enseña un fallo como «no hay nada». */
  fallosDeLectura: string[];
}

export function RepartoPanel({ kind, filas, fallosDeLectura }: RepartoPanelProps) {
  const router = useRouter();
  const texto = PIEZA_TEXTO[kind];

  const [disciplina, setDisciplina] = React.useState<DisciplinaReparto>(() => {
    const conHueco = DISCIPLINAS.find((d) =>
      filas.some((f) => f.disciplineCode === d && esHueco(f)),
    );
    return conHueco ?? "natacion";
  });

  /**
   * Pieza elegida por fila. Arranca con la propuesta y él la puede cambiar.
   *
   * SIN PROPUESTA ARRANCA CON LO QUE YA TIENE, no con «Sin calentamiento».
   * «No te propongo ninguna» no es «quítasela»: arrancando en `null` la columna
   * «Le pongo» decía *Sin calentamiento* delante de un bloque que sí tiene una,
   * y marcar esa fila —cosa que él puede hacer a mano— la habría BORRADO. Son
   * los 20 bloques de natación·Z5 que arrastran una pieza de 1.200 m y a los que
   * el reparto se calla por no poder medirles la banda.
   */
  const [elegida, setElegida] = React.useState<Record<number, string | null>>(() =>
    Object.fromEntries(
      filas.map((f) => [f.blockId, f.propuesta?.id ?? f.piezaActual?.id ?? null]),
    ),
  );

  /**
   * Marcadas. Arrancan marcadas SOLO las que hoy no tienen nada: rellenar un
   * hueco es lo que él ha venido a hacer, y cambiar lo que ya está puesto es
   * una decisión más grande que no se toma por él.
   */
  const [marcadas, setMarcadas] = React.useState<Record<number, boolean>>(() =>
    Object.fromEntries(
      filas.map((f) => [f.blockId, esHueco(f) && f.propuesta != null]),
    ),
  );

  const [confirmando, setConfirmando] = React.useState(false);
  const [guardando, setGuardando] = React.useState(false);

  const deLaDisciplina = React.useMemo(
    () =>
      filas
        .filter((f) => f.disciplineCode === disciplina)
        .slice()
        // Primero el hueco: es lo que se ha venido a resolver.
        .sort((a, b) => Number(!esHueco(a)) - Number(!esHueco(b))),
    [filas, disciplina],
  );

  /** Las que se van a escribir de verdad: marcadas y con un cambio real. */
  const aEscribir = React.useMemo(
    () =>
      filas.filter((f) => {
        if (!marcadas[f.blockId]) return false;
        const id = elegida[f.blockId] ?? null;
        return id !== (f.piezaActual?.id ?? null);
      }),
    [filas, marcadas, elegida],
  );

  const canonicosAEscribir = aEscribir.filter((f) => f.esCanonico).length;
  const piezasDistintas = new Set(aEscribir.map((f) => elegida[f.blockId])).size;

  /**
   * Desglose por disciplina de lo que se va a escribir.
   *
   * Hace falta porque las marcas NO se pierden al cambiar de disciplina (y no
   * deben perderse: se marca natación, se revisa carrera y se guarda todo de
   * una vez). Pero entonces la barra decía «70 bloques» estando en carrera con
   * cero filas de carrera marcadas — un número correcto que se lee como una
   * mentira. Con el desglose, el número y lo que se ve en pantalla vuelven a
   * cuadrar.
   */
  const porDisciplina = DISCIPLINAS.map((d) => ({
    d,
    n: aEscribir.filter((f) => f.disciplineCode === d).length,
  })).filter((x) => x.n > 0);

  const huecosDeLaDisciplina = deLaDisciplina.filter(esHueco).length;
  const completosDeLaDisciplina = deLaDisciplina.filter(
    (f) => f.sinPropuesta === "entreno_completo",
  ).length;
  /* LOS QUE NO SE PUEDEN MEDIR, EN SU PROPIA CUENTA — ni con los huecos ni con
     los que ya tienen pieza. Que 20 de ellos arrastren una asignación vieja no
     los convierte en «repartidos»: el reparto no opina sobre ellos, y meterlos
     en el «los otros N se reparten M piezas» diría que sí. */
  const sinBandaDeLaDisciplina = deLaDisciplina.filter(
    (f) => f.sinPropuesta === "sin_banda_medible",
  );
  /** De esos, los que YA arrastran una pieza. No se les quita: solo se dice. */
  const sinBandaConPieza = sinBandaDeLaDisciplina.filter(
    (f) => f.piezaActual != null,
  ).length;
  const conPiezaDeLaDisciplina =
    deLaDisciplina.length -
    huecosDeLaDisciplina -
    completosDeLaDisciplina -
    sinBandaDeLaDisciplina.length;
  /** Cuántas piezas distintas hay puestas HOY en esta disciplina. 1 = el problema. */
  const piezasPuestasHoy = new Set(
    deLaDisciplina
      .filter((f) => f.sinPropuesta !== "sin_banda_medible")
      .map((f) => f.piezaActual?.id)
      .filter(Boolean) as string[],
  ).size;

  function marcarTodas(valor: boolean, soloHuecos: boolean) {
    setMarcadas((prev) => {
      const next = { ...prev };
      for (const f of deLaDisciplina) {
        if (f.propuesta == null) continue;
        if (soloHuecos && f.piezaActual != null) continue;
        next[f.blockId] = valor;
      }
      return next;
    });
  }

  async function guardar() {
    setGuardando(true);
    try {
      const res = await aplicarReparto({
        kind,
        asignaciones: aEscribir.map((f) => ({
          blockId: f.blockId,
          sessionId: elegida[f.blockId] ?? null,
        })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const { aplicados, fallos } = res.data;
      if (fallos.length === 0) {
        toast.success(
          `Listo: ${aplicados} ${aplicados === 1 ? "bloque" : "bloques"} con ${texto.el}.`,
        );
      } else {
        toast.warning(
          `${aplicados} guardados. ${fallos.length} no: ${fallos[0]!.error}`,
        );
      }
      setConfirmando(false);
      router.refresh();
    } catch (err) {
      toast.error(mensajeParaElCoach(err, "No se ha podido guardar el reparto"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-4">
      {fallosDeLectura.length > 0 ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <p className="font-medium">Falta información por leer, así que lo de abajo está incompleto:</p>
          <ul className="mt-1 list-disc pl-5">
            {fallosDeLectura.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* ── Los dos tipos de pieza ── */}
      <div className="flex flex-wrap items-center gap-2">
        <TipoLink kind="warmup" activo={kind === "warmup"} />
        <TipoLink kind="cooldown" activo={kind === "cooldown"} />
        <div className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        {DISCIPLINAS.map((d) => {
          const n = filas.filter(
            (f) => f.disciplineCode === d && esHueco(f),
          ).length;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setDisciplina(d)}
              aria-current={disciplina === d ? "true" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors duration-100 pointer-coarse:min-h-11 pointer-coarse:px-4",
                disciplina === d
                  ? "bg-primary/10 font-medium text-primary"
                  : "border text-muted-foreground hover:text-foreground",
              )}
            >
              {NOMBRE_DISCIPLINA[d]}
              {n > 0 ? (
                <span className="tabular-nums text-xs">{n} sin poner</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ── Lo que hay en esta disciplina ── */}
      <p className="text-sm text-muted-foreground">
        {huecosDeLaDisciplina > 0 ? (
          <>
            <span className="font-medium text-foreground tabular-nums">
              {huecosDeLaDisciplina}
            </span>{" "}
            {huecosDeLaDisciplina === 1 ? "bloque no tiene" : "bloques no tienen"}{" "}
            {texto.pelado}
            {conPiezaDeLaDisciplina > 0 ? (
              <>
                , y los otros{" "}
                <span className="tabular-nums text-foreground">
                  {conPiezaDeLaDisciplina}
                </span>{" "}
                {repartoDeHoy(piezasPuestasHoy)}. Esos te los dejo sin marcar.
              </>
            ) : (
              "."
            )}
          </>
        ) : conPiezaDeLaDisciplina > 0 ? (
          <>
            Los <span className="tabular-nums text-foreground">{conPiezaDeLaDisciplina}</span>{" "}
            {repartoDeHoy(piezasPuestasHoy)}. Marca los que quieras cambiar.
          </>
        ) : null}
      </p>

      {/* Se dicen APARTE de los huecos porque no son un pendiente: son una
          decisión ya tomada. Sumarlos al «no tienen calentamiento» es lo que
          convertía su doctrina en un recuento de trabajo por hacer. */}
      {completosDeLaDisciplina > 0 ? (
        <p className="text-sm text-muted-foreground">
          Otros{" "}
          <span className="tabular-nums text-foreground">
            {completosDeLaDisciplina}
          </span>{" "}
          {completosDeLaDisciplina === 1 ? "es" : "son"}{" "}
          <strong className="font-medium text-foreground">el entreno completo</strong>:
          no llevan {texto.pelado} y no te propongo ninguno.
        </p>
      ) : null}

      {/* Y la tercera cuenta, en su propia frase y diciendo POR QUÉ. Sin el
          porqué, «no te propongo nada» se lee como una avería; con él se lee
          como lo que es: falta el dato del que sale la banda. */}
      {sinBandaDeLaDisciplina.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          En otros{" "}
          <span className="tabular-nums text-foreground">
            {sinBandaDeLaDisciplina.length}
          </span>{" "}
          <strong className="font-medium text-foreground">
            no puedo medir la banda
          </strong>
          : no tienen peldaños de los que sacar el tamaño del principal, así que no
          te propongo {texto.pelado}
          {sinBandaConPieza > 0 ? (
            <>
              . A{" "}
              <span className="tabular-nums text-foreground">{sinBandaConPieza}</span>{" "}
              de ellos ya les cuelga una de antes: no se la quito, la dejo como está.
            </>
          ) : (
            "."
          )}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => marcarTodas(true, true)}>
          Marcar los que no tienen
        </Button>
        <Button variant="outline" size="sm" onClick={() => marcarTodas(true, false)}>
          Marcar todos
        </Button>
        <Button variant="ghost" size="sm" onClick={() => marcarTodas(false, false)}>
          Desmarcar
        </Button>
      </div>

      {/* La regla del reparto, dicha UNA vez. En cada fila solo va el número. */}
      <p className="text-sm text-muted-foreground">
        Cuando a un bloque le pegan varias piezas te doy una distinta a cada uno,
        para que no repitas siempre la misma. Cambia la que quieras en su lista.
        {kind === "cooldown" ? (
          <>
            {" "}
            {/* No es un descargo: es lo que le hace mirar la columna de la
                derecha. El tamaño del calentamiento sí está medido sobre sus 82
                piezas; el de la vuelta a la calma no lo ha fijado nadie, y
                aplicarle el del calentamiento marcaría 142 de 162 bloques como
                «se queda corta» — un aviso que sale siempre no avisa de nada. */}
            De la vuelta a la calma no tienes un tamaño fijado, así que aquí no
            miro si es grande o pequeña: eso lo juzgas tú.
          </>
        ) : null}
      </p>

      {/* ── La tabla ── */}
      <div className="min-h-0 flex-1 overflow-auto rounded-md border">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-muted/60 backdrop-blur">
            <tr className="text-left">
              <th className="w-10 px-3 py-2" scope="col">
                <span className="sr-only">Marcar</span>
              </th>
              <th className="px-3 py-2 font-medium" scope="col">
                Bloque
              </th>
              <th className="px-3 py-2 font-medium" scope="col">
                Tiene ahora
              </th>
              <th className="px-3 py-2 font-medium" scope="col">
                Le pongo
              </th>
            </tr>
          </thead>
          <tbody>
            {deLaDisciplina.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                  No hay bloques de {NOMBRE_DISCIPLINA[disciplina].toLowerCase()} en tu
                  catálogo.
                </td>
              </tr>
            ) : null}
            {deLaDisciplina.map((f) => (
              <FilaReparto
                key={f.blockId}
                fila={f}
                kind={kind}
                marcada={marcadas[f.blockId] ?? false}
                elegidaId={elegida[f.blockId] ?? null}
                onMarcar={(v) => setMarcadas((p) => ({ ...p, [f.blockId]: v }))}
                onElegir={(id) => setElegida((p) => ({ ...p, [f.blockId]: id }))}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* ── La barra de guardar. Dice el número ANTES de tocar nada ──
          El hueco de la derecha no es decorativo: el botón flotante del
          copiloto vive fijo en esa esquina (library-workspace.tsx) y se comía
          el «Guardar» — visto en pantalla. */}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t bg-background px-1 py-3 pr-40 lg:pr-48">
        <p className="min-w-0 flex-1 text-sm">
          {aEscribir.length === 0 ? (
            <span className="text-muted-foreground">
              No has marcado ningún bloque que cambie.
            </span>
          ) : (
            <>
              Vas a ponerle {texto.el} a{" "}
              <span className="font-medium tabular-nums text-foreground">
                {aEscribir.length}
              </span>{" "}
              {aEscribir.length === 1 ? "bloque" : "bloques"}
              {/* El desglose sale cuando hace falta y solo cuando hace falta:
                  con varias disciplinas en juego, y cuando lo marcado NO es la
                  disciplina que se está mirando (si no, la barra dice «70
                  bloques» con la tabla entera sin marcar y parece un error).
                  Estando en la misma y solo en esa, «70 bloques (70 de
                  natación)» es la misma frase dos veces. */}
              {porDisciplina.length > 1 || porDisciplina[0]?.d !== disciplina ? (
                <>
                  {" ("}
                  {porDisciplina
                    .map((x) => `${x.n} de ${NOMBRE_DISCIPLINA[x.d].toLowerCase()}`)
                    .join(", ")}
                  {")"}
                </>
              ) : null}
              , con{" "}
              <span className="tabular-nums text-foreground">{piezasDistintas}</span>{" "}
              {piezasDistintas === 1 ? "pieza distinta" : "piezas distintas"}.
            </>
          )}
        </p>
        <Button
          type="button"
          disabled={aEscribir.length === 0 || guardando}
          onClick={() => setConfirmando(true)}
        >
          {guardando ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          Guardar
        </Button>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {aEscribir.length === 1
                ? `Poner ${texto.el} a 1 bloque`
                : `Poner ${texto.el} a ${aEscribir.length} bloques`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {porDisciplina.length > 1
                ? `${porDisciplina
                    .map((x) => `${x.n} de ${NOMBRE_DISCIPLINA[x.d].toLowerCase()}`)
                    .join(", ")}. `
                : ""}
              {piezasDistintas === 1
                ? "Todos reciben la misma pieza."
                : `Se reparten ${piezasDistintas} piezas distintas.`}{" "}
              {canonicosAEscribir > 0 ? (
                <>
                  {canonicosAEscribir}{" "}
                  {canonicosAEscribir === 1
                    ? "es del catálogo compartido"
                    : "son del catálogo compartido"}
                  : cambia lo que verás en todos los planes que los usen.{" "}
                </>
              ) : null}
              Para deshacerlo tendrías que ir bloque a bloque.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={guardando}
              onClick={(e) => {
                e.preventDefault();
                void guardar();
              }}
            >
              {guardando ? "Guardando…" : "Sí, ponerlo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ========================================================================== */
/* Una fila                                                                   */
/* ========================================================================== */

function FilaReparto({
  fila,
  kind,
  marcada,
  elegidaId,
  onMarcar,
  onElegir,
}: {
  fila: FilaDelReparto;
  kind: TipoDePieza;
  marcada: boolean;
  elegidaId: string | null;
  onMarcar: (v: boolean) => void;
  onElegir: (id: string | null) => void;
}) {
  const texto = PIEZA_TEXTO[kind];
  const candidata = fila.candidatas.find((c) => c.id === elegidaId) ?? null;
  const avisos = candidata?.avisos ?? [];
  const sinCandidatas = fila.candidatas.length === 0;

  return (
    <tr className="border-t align-top hover:bg-muted/20">
      <td className="px-3 py-2">
        <Checkbox
          className="size-4 accent-primary"
          checked={marcada}
          disabled={sinCandidatas}
          onChange={(e) => onMarcar(e.target.checked)}
          aria-label={`Marcar ${fila.nombre ?? `bloque ${fila.blockId}`}`}
        />
      </td>

      <td className="px-3 py-2">
        <Link
          href={`/library/blocks/${fila.blockId}`}
          className="font-medium text-foreground underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:underline"
        >
          {fila.nombre ?? `Bloque ${fila.blockId}`}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {fila.nivelN != null ? <span className="tabular-nums">N{fila.nivelN}</span> : null}
          {fila.zona ? <span>{fila.zona}</span> : null}
          {fila.mainAmount != null ? (
            <span className="tabular-nums">{tamano(fila.mainAmount, fila.measure)}</span>
          ) : null}
          {fila.esCanonico ? <span>Catálogo compartido</span> : null}
        </div>
      </td>

      <td className="px-3 py-2 text-muted-foreground">
        {fila.piezaActual ? (
          <span>{fila.piezaActual.nombre || "Una pieza que ya no está en la lista"}</span>
        ) : (
          <span className="italic">Nada</span>
        )}
      </td>

      <td className="px-3 py-2">
        {sinCandidatas ? (
          <p className="text-muted-foreground">
            No tienes {texto.plural} de esta disciplina.{" "}
            <Link href="/library/new" className="underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
              Crea uno
            </Link>
            .
          </p>
        ) : (
          <>
            <Select
              value={elegidaId ?? SIN_PIEZA}
              onValueChange={(v) => onElegir(v === SIN_PIEZA ? null : (v ?? null))}
            >
              <SelectTrigger className="min-w-0 max-w-md [&>span]:truncate">
                <SelectValue placeholder={texto.sin}>
                  {candidata ? (
                    candidata.nombre
                  ) : (
                    <span className="italic text-muted-foreground">{texto.sin}</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_PIEZA}>
                  <span className="italic text-muted-foreground">{texto.sin}</span>
                </SelectItem>
                {fila.candidatas.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nombre}
                    {c.cantidad != null ? (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {tamano(c.cantidad, fila.measure)}
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fila.propuesta != null && elegidaId === fila.propuesta.id ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {porQue(fila)}
                {/* Sin esto, la fila enseña «2.800 m» junto a un bloque que va a
                    recibir bastante menos: el ajuste recorta la pieza al tamaño
                    de ESTE peldaño. Solo sale cuando el número cambia. */}
                {fila.sirve != null ? (
                  <>
                    {" · se sirve como "}
                    <span className="tabular-nums text-foreground">
                      {tamano(fila.sirve, fila.measure)}
                    </span>
                  </>
                ) : null}
              </p>
            ) : null}
            {fila.propuesta == null && fila.sinPropuesta === "ninguna_con_tamano" ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Ninguna de tus {texto.plural} dice cuánto mide, así que no te propongo
                ninguna: elígela tú.
              </p>
            ) : null}
            {/* La fila sigue saliendo, pero sin propuesta: has dicho que este
                bloque es la sesión entera y el reparto no se la vuelve a
                colgar. Esconderla daría un recuento que no cuadra con lo que
                se ve, que es lo que este panel evita desde el principio. */}
            {fila.sinPropuesta === "entreno_completo" ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Has marcado este bloque como <strong>el entreno completo</strong>: no
                lleva {texto.pelado} y el reparto no le propone ninguno.
              </p>
            ) : null}
            {/* La razón ya está a la vista en la ficha del bloque —«Este bloque
                no tiene peldaños aún.»—: aquí se CONECTA con la consecuencia en
                vez de inventar otra explicación. Sin banda todas las piezas
                encajarían, así que callar es lo seguro: mejor sin medir que mal
                medido. */}
            {fila.sinPropuesta === "sin_banda_medible" ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Este bloque no tiene peldaños aún, así que{" "}
                <strong>no se puede medir su banda</strong> y no te propongo{" "}
                {texto.pelado}
                {fila.piezaActual != null
                  ? ". La que tiene puesta se queda: no te la quito."
                  : ". Escríbele peldaños y vuelve, o elígela tú de la lista."}
              </p>
            ) : null}
            {avisos.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {avisos.map((a) => (
                  <li
                    key={a}
                    className="flex items-start gap-1 text-xs text-muted-foreground"
                  >
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                    <span>{AVISO_ENCAJE_LABELS[a as AvisoEncaje]}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </td>
    </tr>
  );
}

/* ========================================================================== */
/* Los dos tipos                                                              */
/* ========================================================================== */

function TipoLink({ kind, activo }: { kind: TipoDePieza; activo: boolean }) {
  const Icon = kind === "warmup" ? Flame : Snowflake;
  return (
    <Link
      href={`/library/reparto?tipo=${kind === "warmup" ? "calentamiento" : "vuelta"}`}
      aria-current={activo ? "page" : undefined}
      className={cn(
        "flex items-center gap-1.5 border-b-2 px-1 pb-1.5 pt-1 text-sm font-medium transition-colors duration-100 pointer-coarse:min-h-11 pointer-coarse:px-2 pointer-coarse:py-0",
        activo
          ? "border-primary text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {kind === "warmup" ? "Calentamiento" : "Vuelta a la calma"}
    </Link>
  );
}
