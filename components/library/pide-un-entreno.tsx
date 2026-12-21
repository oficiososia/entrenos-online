"use client";

/**
 * «PIDE UN ENTRENO» — una línea donde escribe lo que quiere («2 h bici series
 * Z4») y una tabla con lo que hay en su biblioteca que encaja («tuyo»,
 * «máquina», «bajado a N7»). ENCIMA de la tabla, SIEMPRE, «Proponer uno nuevo»
 * (16-oct: «¿cómo hago aquí un nuevo entreno?»; debajo no se veía con la lista
 * larga, en la fila de las fichas sí): una propuesta de la IA por pulsación
 * que no repite nada de la tabla ni lo ya propuesto; cada una entra ARRIBA
 * como fila «IA · nueva». Cada fila se despliega entera (`EntrenoEntero`); lo
 * propuesto, además, con su escalera y cómo le queda a cada nivel. Propuesta:
 * `docs/specs/pide-un-entreno/propuesta.md`.
 *
 * Componente SUELTO: lo monta quien lo necesite.
 *   · el pop-up «Nueva sesión» del atleta y el del grupo
 *     (components/periodization/panel-del-hueco.tsx,
 *     components/grupos/plan-del-grupo/panel-hueco-grupo.tsx), ENCIMA de las
 *     baldosas de deporte: con lo elegido (`disciplina`, `zona`, `objetivo`),
 *     `paraQuien` (el nivel del atleta, o los niveles del grupo con N10 de
 *     referencia), `bloque` de la semana y `onPoner`, que pone la sesión en su
 *     hueco como el «Poner» del pop-up; `para` y `fecha` (el día del hueco)
 *     dicen al servidor de quién leer la piscina y, en natación, la técnica
 *     que rige, y la propuesta enseña una línea «Técnica: …» si la hubo;
 *   · la biblioteca (`PideUnEntrenoEnLaBiblioteca`, en la cabecera del
 *     catálogo, app/(app)/library/page.tsx): sin `onPoner`, solo busca y
 *     guarda.
 * Cómo le queda a cada nivel lo pinta LA tabla del pop-up (`TablaDeNiveles`,
 * selector-del-hueco.tsx), no una propia.
 * Lo propuesto se CORRIGE en su sitio antes de guardarlo (16-oct: «que se
 * pueda editar, no solo ver»): la principal y cada paso de la escalera se
 * tocan y son la caja del panel «Escribir un entreno», leída por SU lector
 * (`leerEntreno`): se ve y se guarda en la notación en que la biblioteca
 * escribe sus peldaños. Cada tecla vuelve a medir con lo mismo que lo de la IA
 * (`remedirPropuesta`,
 * `lib/library/pedido/editar-propuesta.ts`): la zona y su ✓, el TOTAL, «lo que
 * se copia» y, con una pausa, cómo le queda a cada nivel (la misma cadena, en
 * el servidor). Lo que falla sale en rojo junto a su paso y NO impide guardar.
 * Lo que propone la IA solo se escribe al pulsar «Guardar en la biblioteca»:
 * lo que hay en la pantalla, suyo (aprobado lo intacto, escrito por él lo
 * corregido), con los otros niveles. «Deshacer» vuelve a lo de la IA (y, si
 * estaba guardado, lo quita). Sin textos que expliquen; todo lo que se toca
 * mide 44 px o más (iPad).
 * «Lo que se copia» es un CUADRO con la sesión entera, una parte por línea
 * (17-oct: «poder editar TODO en ese mismo cuadro»; `SesionEditable`, partido
 * por `lib/library/pedido/sesion-editable.ts`): lo de antes y lo de después de
 * la principal son el MARCO que «Poner» entrega (solo si difiere del
 * calculado); cambiar la línea de la principal en una propuesta es corregirla,
 * en un peldaño ya guardado no se puede (rojo), y sin ella no se pone (rojo).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Loader2, Search, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntrenoEntero } from "@/components/periodization/entreno-entero";
import { TablaDeNiveles, type FilaDeNivel, type ModoDelHueco } from "@/components/periodization/selector-del-hueco";
import { nivelesDeLaTabla, type NivelConNombres } from "@/lib/periodization/selector-del-hueco";
import { NIVEL_DE_REFERENCIA } from "@/lib/library/catalog-scaffold";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";
import {
  buscarEntreno,
  deshacerGuardarPropuesta,
  guardarPropuestaEnLaBiblioteca,
  leerPedidoConIA,
  nivelesDelTextoCorregido,
  proponerConIA,
  proponerFuerza,
  type BusquedaEnPantalla,
  type PropuestaGuardadaEnPantalla,
} from "@/app/(app)/library/pedido-actions";
import type { PropuestaDeFuerza } from "@/lib/library/pedido/fuerza";
import { generarDiezNiveles } from "@/app/(app)/library/generar-diez-niveles-actions";
import { Textarea } from "@/components/ui/textarea";
import {
  leerPaso,
  nivelesSinDerivar,
  pasoEditado,
  remedirPropuesta,
  violacionSinDerivar,
  type LecturaDelPaso,
  type PapelDelPaso,
} from "@/lib/library/pedido/editar-propuesta";
import { ejemploDePedido, leerPedido, METROS_PARA_PREGUNTAR, textoDeMetros, type CampoDelPedido } from "@/lib/library/pedido/leer-pedido";
import {
  editarLaSesion,
  leerLaSesion,
  partirPorLaPrincipal,
  sesionEnPantalla,
  sinElContexto,
  textoDeLaSesion,
  type EdicionDeLaSesion,
  type SesionPartida,
} from "@/lib/library/pedido/sesion-editable";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";
import type { FilaDelPedido } from "@/lib/library/pedido/buscar";
import type { PropuestaParaEnsenar } from "@/lib/library/pedido/pedir";
import type { PatronDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { cn } from "@/lib/utils";

/* ========================================================================== */
/* API de montaje                                                               */
/* ========================================================================== */

/** Lo que se le entrega a quien lo monta al pulsar «Poner». */
export interface EntrenoElegido {
  /** El peldaño de su biblioteca (siempre escrito: una bajada o una propuesta se guardan antes). */
  workout_id: number;
  /** La principal, en su notación. */
  texto: string;
  /** La sesión entera, una parte por línea (marco + principal + resto). */
  lineas: string[];
  nivel: number;
  /** La duración pedida (s), para `planned_duration_s`; `null` si no la dijo. */
  duracion_s: number | null;
  /**
   * El MARCO que él editó en «lo que se copia» (lo de antes y lo de después de
   * la principal), solo si difiere del calculado; `null` = el calculado. Se
   * guarda en la fila (o en el hueco del grupo) y la principal sigue siendo la
   * de cada nivel.
   */
  marco: MarcoEditado | null;
  origen: FilaDelPedido["origen"];
}

/** Lo que «Guardar» lleva a la ventana «Meter un entreno». */
export interface LlevadoALaVentana {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
  texto: string;
  /** Lo dejó como lo propuso la IA o lo corrigió (entonces es suyo, escrito). */
  corregido: boolean;
}

export interface PideUnEntrenoProps {
  /** Lo que va al final de la fila del campo, en la misma línea («Filtros» del mapa). */
  accesorio?: React.ReactNode;
  /** El deporte, si quien lo monta ya lo sabe (el pop-up de una sesión de bici). */
  disciplina?: DisciplineCode | null;
  /** El nivel con el que se busca; sin atleta, 10. Con `paraQuien`, lo decide él. */
  nivel?: number | null;
  /**
   * Para quién, por deporte (el del pedido): un atleta (su nivel) o el grupo
   * (sus niveles con nombres; se busca y se pone en N10). Decide el nivel de
   * la búsqueda y las filas de la tabla de niveles.
   */
  paraQuien?: ((disciplina: DisciplineCode) => ModoDelHueco) | null;
  /** La zona, si quien lo monta ya la sabe (el pop-up con la zona elegida). */
  zona?: string | null;
  /** El objetivo de la celda donde guardar lo propuesto, si se sabe. */
  objetivo?: string | null;
  /**
   * Para quién (el atleta, el grupo o el plan del atleta): el servidor lee su
   * piscina guardada (25 o 50) para la natación; la dicha en el pedido manda.
   */
  para?: { tipo: "atleta" | "grupo" | "plan"; id: string } | null;
  /** El día del hueco (YYYY-MM-DD): en natación, el mesociclo cuya técnica rige. */
  fecha?: string | null;
  /** La semana del bloque: en la 1, la IA propone también la escalera. */
  bloque?: { semana: number; semanas: number; patron: PatronDeDescarga | null } | null;
  /** «Poner». Sin él (la biblioteca) no hay botón. */
  onPoner?: (e: EntrenoElegido) => void | Promise<void>;
  /** Se ha guardado (o deshecho) algo en la biblioteca: quien lo monta relee. */
  onGuardado?: () => void;
  /**
   * En la biblioteca (20-dic: «una sola regla de guardado»): «Guardar» no
   * escribe aquí, lleva lo propuesto a la ventana «Meter un entreno», que lo
   * guarda como todo lo demás (nivel lleno: él elige cuál sustituir; nada de
   * segundo bloque solo; bajar a otros niveles, si él quiere). Solo un paso:
   * una escalera de la semana 1 sigue guardándose aquí.
   */
  alGuardarEnLaVentana?: (e: LlevadoALaVentana) => void;
  /** Texto con el que arranca el campo (se renueva mientras él no lo toque). */
  textoInicial?: string;
  className?: string;
}

/* ========================================================================== */
/* Formato                                                                      */
/* ========================================================================== */

function tiempo(s: number | null | undefined): string {
  if (s == null || !(s > 0)) return "—";
  const m = Math.round(s / 60);
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h > 0 ? (r > 0 ? `${h}h${String(r).padStart(2, "0")}` : `${h} h`) : `${m}’`;
}

function medida(v: number | null, unidad: "s" | "m"): string {
  if (v == null) return "—";
  return unidad === "m" ? `${Math.round(v)} m` : tiempo(v);
}

/**
 * Lo que suma de verdad la sesión entera, si quien la midió lo trae (`total`,
 * con el resto redondeado); si no, `null` y se enseña lo pedido.
 */
function totalDe(x: object): number | null {
  const t = (x as { total?: number | null }).total;
  return typeof t === "number" && t > 0 ? t : null;
}

const OBJETIVO_CORTO = new Map(SCAFFOLD_OBJECTIVES.map((o) => [o.code, o.short]));

function origenDe(f: FilaDelPedido): string {
  if (f.origen === "tuyo") return `Tuyo · N${f.nivel}${f.variation_index ? ` #${f.variation_index}` : ""}`;
  if (f.origen === "maquina") return `Máquina · N${f.nivel}`;
  if (f.origen === "bajado") return `Bajado a N${f.nivel}`;
  return "IA · nueva";
}

const BOTONES_DE_LO_QUE_FALTA: Record<CampoDelPedido, Array<[string, string]>> = {
  disciplina: [
    ["Nado", "nado"],
    ["Bici", "bici"],
    ["Carrera", "carrera"],
  ],
  zona: ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"].map((z) => [z, z] as [string, string]),
  duracion: [
    ["1 h", "1h"],
    ["1h30", "1h30"],
    ["2 h", "2h"],
    ["3 h", "3h"],
  ],
  // En el agua se pide en metros (17-oct): nunca tiempo convertido.
  metros: METROS_PARA_PREGUNTAR.map((m) => [textoDeMetros(m), `${m}m`] as [string, string]),
};

/* ========================================================================== */
/* El componente                                                                */
/* ========================================================================== */

type Estado =
  | { fase: "quieto" }
  | { fase: "buscando" }
  | { fase: "lista"; busqueda: BusquedaEnPantalla }
  | { fase: "error"; mensaje: string; busqueda?: BusquedaEnPantalla };

/** Una propuesta de la IA en la pantalla (la última, arriba). */
interface PropuestaEnLaTabla {
  id: number;
  propuesta: PropuestaParaEnsenar;
}

export function PideUnEntreno({
  disciplina = null,
  nivel: nivelFijo = null,
  paraQuien = null,
  zona = null,
  objetivo = null,
  bloque = null,
  para = null,
  fecha = null,
  onPoner,
  onGuardado,
  alGuardarEnLaVentana,
  textoInicial = "",
  className,
  accesorio = null,
}: PideUnEntrenoProps) {
  const [texto, setTexto] = React.useState(textoInicial);
  // El texto inicial puede llegar DESPUÉS (el panel del hueco lo lee de la
  // mini semana mientras ya está abierto): solo lo sustituye si él aún no ha
  // tocado el campo, es decir, si sigue siendo el inicial anterior.
  const inicialAnterior = React.useRef(textoInicial);
  React.useEffect(() => {
    const anterior = inicialAnterior.current;
    inicialAnterior.current = textoInicial;
    if (anterior !== textoInicial) setTexto((t) => (t === anterior ? textoInicial : t));
  }, [textoInicial]);
  const [estado, setEstado] = React.useState<Estado>({ fase: "quieto" });
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const [leyendo, setLeyendo] = React.useState(false);
  const pedido = React.useMemo(() => leerPedido(texto, { disciplina, zona }), [texto, disciplina, zona]);
  const modo = pedido.disciplina && paraQuien ? paraQuien(pedido.disciplina) : null;
  const nivel = modo ? (modo.tipo === "atleta" ? modo.nivel : NIVEL_DE_REFERENCIA) : nivelFijo;
  // Las filas de la tabla de niveles: las del atleta o las del grupo; sin
  // nadie (la biblioteca), las diez.
  const nivelesDeLaFicha: NivelConNombres[] | null = modo
    ? modo.tipo === "atleta"
      ? modo.nivel != null
        ? [{ nivel: modo.nivel, nombres: [] }]
        : []
      : modo.niveles
    : nivelFijo != null
      ? [{ nivel: nivelFijo, nombres: [] }]
      : null;
  // Lo que propuso la IA para la búsqueda en pantalla, la última primero; se
  // vacía con cada búsqueda. Sus principales van a `excluir`.
  const [propuestas, setPropuestas] = React.useState<PropuestaEnLaTabla[]>([]);
  const [proponiendo, setProponiendo] = React.useState(false);
  const [errorDeLaIA, setErrorDeLaIA] = React.useState<string | null>(null);
  const [avisosDeLaPropuesta, setAvisosDeLaPropuesta] = React.useState<string[]>([]);
  const siguienteId = React.useRef(1);
  // «gimnasio», «fuerza», «core»…: la sesión sale del código (sin biblioteca ni IA).
  const [sesionDeFuerza, setSesionDeFuerza] = React.useState<PropuestaDeFuerza | null>(null);
  const entrada = { texto, nivel, disciplina, zona: zona && /^Z[1-8]$/.test(zona) ? zona : null, objetivo, bloque, para, fecha };

  const completar = (palabra: string) => setTexto((t) => `${t.trim()} ${palabra}`.trim());

  async function buscar(e?: React.FormEvent) {
    e?.preventDefault();
    if (!texto.trim()) return;
    if (pedido.fuerza) return pedirFuerza();
    setSesionDeFuerza(null);
    setEstado({ fase: "buscando" });
    setAbierta(null);
    setPropuestas([]);
    setErrorDeLaIA(null);
    setAvisosDeLaPropuesta([]);
    const r = await buscarEntreno(entrada);
    setEstado(r.ok ? { fase: "lista", busqueda: r.data } : { fase: "error", mensaje: r.error });
  }

  async function pedirFuerza() {
    setEstado({ fase: "buscando" });
    setAbierta(null);
    setPropuestas([]);
    setErrorDeLaIA(null);
    const r = await proponerFuerza(entrada);
    if (r.ok) {
      setSesionDeFuerza(r.data);
      setEstado({ fase: "quieto" });
    } else {
      setSesionDeFuerza(null);
      setEstado({ fase: "error", mensaje: r.error });
    }
  }

  /**
   * «Proponer uno nuevo»: UNA llamada por pulsación; no repite la tabla ni lo
   * ya propuesto. Sin búsqueda en pantalla, busca antes (la propuesta se
   * enseña en la tabla de esa búsqueda y no debe repetir lo que ya tiene).
   */
  async function proponerUnoNuevo(enPantalla: BusquedaEnPantalla | undefined) {
    if (proponiendo) return;
    setProponiendo(true);
    setErrorDeLaIA(null);
    let busqueda = enPantalla;
    if (!busqueda) {
      setEstado({ fase: "buscando" });
      setAbierta(null);
      const b = await buscarEntreno(entrada);
      if (!b.ok) {
        setProponiendo(false);
        return setEstado({ fase: "error", mensaje: b.error });
      }
      setEstado({ fase: "lista", busqueda: b.data });
      busqueda = b.data;
    }
    const r = await proponerConIA({
      ...entrada,
      texto: busqueda.pedido.texto,
      excluir: propuestas.map((p) => p.propuesta.principal),
    });
    setProponiendo(false);
    if (!r.ok) return setErrorDeLaIA(r.error);
    const d = r.data;
    if (d.tipo === "fallo") setErrorDeLaIA(d.error || "La IA no ha propuesto nada.");
    if (d.porLesion?.length) setAvisosDeLaPropuesta(d.porLesion);
    if (d.propuesta) {
      const id = siguienteId.current++;
      setPropuestas((ps) => [{ id, propuesta: d.propuesta! }, ...ps]);
      setAbierta(`ia-${id}`);
    }
  }

  async function leerConLaIA() {
    if (!pedido.disciplina) return;
    setLeyendo(true);
    const r = await leerPedidoConIA({ texto, disciplina: pedido.disciplina });
    setLeyendo(false);
    if (r.ok) setTexto((t) => `${t.trim()}, ${r.data.notacion}`);
    else setEstado({ fase: "error", mensaje: r.error });
  }

  const busqueda = "busqueda" in estado ? estado.busqueda : undefined;
  const filas = busqueda?.filas ?? [];
  // Lo que su lesión dice de lo pedido y de lo propuesto (avisos: él decide).
  const avisosPorLesion = [...new Set([...(busqueda?.porLesion ?? []), ...avisosDeLaPropuesta])];
  const sePuedeBuscar = texto.trim().length > 0 && !pedido.falta.includes("disciplina") && !pedido.falta.includes("zona");
  // Visible sin haber buscado: con deporte y zona en el texto ya se puede pedir.
  // En el agua, además, con los metros (o el trabajo dicho): sin ellos se preguntan.
  const sePuedeProponer =
    !pedido.fuerza &&
    !pedido.falta.includes("metros") &&
    (busqueda != null ? busqueda.pedido.disciplina != null && busqueda.pedido.zona != null : sePuedeBuscar);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <form onSubmit={buscar} className="flex items-center gap-2" data-ayuda="hueco-pide">
        <Input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={ejemploDePedido(disciplina)}
          aria-label="Pide un entreno"
          className="min-h-11 flex-1 text-base"
        />
        {/* Sin nada que buscar, el botón es gris de verdad (secundario) en vez
            de un teal a medio apagar que parecía roto; con texto, teal. */}
        <Button
          type="submit"
          variant={sePuedeBuscar ? "default" : "secondary"}
          className="min-h-11 min-w-11 disabled:opacity-100 disabled:text-muted-foreground"
          disabled={!sePuedeBuscar || estado.fase === "buscando"}
          aria-label="Buscar"
        >
          {estado.fase === "buscando" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
        </Button>
        {accesorio}
      </form>

      {(texto.trim() && (pedido.falta.length > 0 || pedido.sinLeer)) || sePuedeProponer ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {sePuedeProponer ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={proponiendo || estado.fase === "buscando"}
              aria-busy={proponiendo}
              onClick={() => proponerUnoNuevo(busqueda)}
            >
              {proponiendo ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              Proponer uno nuevo
            </Button>
          ) : null}
          {texto.trim() && pedido.falta.flatMap((campo) =>
            BOTONES_DE_LO_QUE_FALTA[campo].map(([etiqueta, palabra]) => (
              <Button key={`${campo}-${palabra}`} type="button" variant="outline" size="sm" className="min-h-11 min-w-11" onClick={() => completar(palabra)}>
                {etiqueta}
              </Button>
            )),
          )}
          {texto.trim() && pedido.sinLeer ? (
            <>
              <span className="rounded bg-amber-500/15 px-2 py-1 font-mono text-xs text-amber-700 dark:text-amber-300">{pedido.sinLeer}</span>
              {pedido.disciplina ? (
                <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={leerConLaIA} disabled={leyendo}>
                  {leyendo ? <Loader2 className="size-4 animate-spin" /> : null}
                  Que lo lea la IA
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {estado.fase === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {estado.mensaje}
        </p>
      ) : null}

      {errorDeLaIA ? (
        <p role="alert" className="text-sm text-destructive">
          {errorDeLaIA}
        </p>
      ) : null}

      {avisosPorLesion.length > 0 ? (
        <ul aria-label="Por lesión" className="flex flex-col gap-1">
          {avisosPorLesion.map((a) => (
            <li key={a} className="rounded bg-rose-500/10 px-2 py-1 text-xs text-rose-900 dark:text-rose-100" data-por-lesion>
              {a}
            </li>
          ))}
        </ul>
      ) : null}

      {pedido.fuerza && sesionDeFuerza ? (
        <table className="w-full table-fixed border-collapse text-sm" aria-label="Sesión de fuerza">
          <thead>
            <tr className="border-b border-border text-left text-[11px] text-muted-foreground">
              <th className="w-[46%] py-1 font-medium">Fuerza</th>
              <th className="py-1 font-medium">Origen</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border/60 align-top">
              <td className="py-2 pr-2 font-mono text-xs leading-relaxed">
                {sesionDeFuerza.titulo}
                <span className="block font-sans text-muted-foreground">{sesionDeFuerza.descripcion}</span>
                {sesionDeFuerza.lineas.map((l, i) => (
                  <span key={i} className="block">
                    {l}
                  </span>
                ))}
              </td>
              <td className="py-2 pr-2 text-xs">
                Código
                <span className="block text-muted-foreground">{sesionDeFuerza.etiqueta}{sesionDeFuerza.sinBloque && sesionDeFuerza.tipo === "sesion" ? " · sin bloque" : ""}</span>
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}

      {busqueda ? (
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] text-muted-foreground">
              <th className="w-[46%] py-1 font-medium">Entreno</th>
              <th className="py-1 font-medium">Origen</th>
              <th className="py-1 font-medium">Total</th>
              <th className="py-1 font-medium">{busqueda.pedido.zona ?? "Zona"}</th>
            </tr>
          </thead>
          <tbody>
            {propuestas.map(({ id, propuesta }) => (
              <FilaPropuesta
                key={`ia-${id}`}
                propuesta={propuesta}
                busqueda={busqueda}
                abierta={abierta === `ia-${id}`}
                onAbrir={() => setAbierta(abierta === `ia-${id}` ? null : `ia-${id}`)}
                onPoner={onPoner}
                onGuardado={onGuardado}
                alGuardarEnLaVentana={alGuardarEnLaVentana}
                niveles={nivelesDeLaFicha}
              />
            ))}
            {filas.map((f) => (
              <FilaEncontrada
                key={f.clave}
                fila={f}
                pedidoS={busqueda.pedido.duracionS}
                abierta={abierta === f.clave}
                onAbrir={() => setAbierta(abierta === f.clave ? null : f.clave)}
                onPoner={onPoner}
              />
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/* ========================================================================== */
/* «Lo que se copia», editable                                                  */
/* ========================================================================== */

/** Lo que el cuadro dice en rojo. */
const NO_SE_PONE_SIN_PRINCIPAL = "Sin la principal no se puede poner";
const PRINCIPAL_GUARDADA = "La principal de un peldaño guardado no se cambia aquí";

/**
 * La sesión entera en un cuadro, una parte por línea. Quien la monta lleva la
 * edición (`EdicionDeLaSesion`) y decide qué pasa al cambiar la principal; el
 * cuadro solo enseña, avisa en rojo y conserva el cursor.
 */
function SesionEditable({
  texto,
  onCambiar,
  avisos,
  bloqueado,
}: {
  texto: string;
  onCambiar: (t: string) => void;
  /** Lo que se dice en rojo junto al cuadro (la línea de la principal). */
  avisos: string[];
  bloqueado: boolean;
}) {
  const caja = React.useRef<HTMLTextAreaElement>(null);
  const cursor = React.useRef<number | null>(null);
  // Si el marco calculado cambia mientras escribe (otra principal, otro
  // resto), el texto no es el tecleado: el cursor se queda donde estaba.
  React.useLayoutEffect(() => {
    const t = caja.current;
    if (!t || cursor.current == null || document.activeElement !== t) return;
    const c = Math.min(cursor.current, t.value.length);
    if (t.selectionStart !== c) t.setSelectionRange(c, c);
  }, [texto]);
  return (
    <div className="flex flex-col gap-0.5">
      <span aria-hidden className="text-xs font-medium text-muted-foreground">
        Lo que se copia
      </span>
      <Textarea
        ref={caja}
        value={texto}
        onChange={(e) => {
          cursor.current = e.target.selectionStart;
          onCambiar(e.target.value);
        }}
        readOnly={bloqueado}
        rows={Math.max(2, texto.split("\n").length)}
        aria-label="Lo que se copia"
        aria-invalid={avisos.length > 0 || undefined}
        spellCheck={false}
        className="min-h-11 font-mono text-xs leading-relaxed md:text-xs pointer-coarse:text-sm"
      />
      {avisos.map((a) => (
        <span key={a} role="alert" className="px-1 text-xs text-destructive">
          ✕ {a}
        </span>
      ))}
    </div>
  );
}

/* ========================================================================== */
/* Una fila encontrada                                                          */
/* ========================================================================== */

function FilaEncontrada({
  fila,
  pedidoS,
  abierta,
  onAbrir,
  onPoner,
}: {
  fila: FilaDelPedido;
  pedidoS: number | null;
  abierta: boolean;
  onAbrir: () => void;
  onPoner?: (e: EntrenoElegido) => void | Promise<void>;
}) {
  const [poniendo, setPoniendo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // «Lo que se copia», editable: el marco calculado y lo que él lleva tocado.
  // La principal es un peldaño ya guardado: aquí no se cambia.
  const calculada = React.useMemo<SesionPartida>(() => {
    const p = partirPorLaPrincipal(fila.lineas, fila.texto);
    return p.principal != null ? p : { antes: [], principal: fila.texto, despues: [] };
  }, [fila.lineas, fila.texto]);
  const [edicion, setEdicion] = React.useState<EdicionDeLaSesion | null>(null);
  const enPantalla = sesionEnPantalla(calculada, edicion);
  // Con la técnica en el calentamiento, «Poner» guarda el marco aunque no lo toque.
  const sesion = leerLaSesion(enPantalla, calculada, { guardarElMarco: fila.tecnica_en_el_calentamiento === true });
  const avisos = [
    ...(sesion.sinPrincipal ? [NO_SE_PONE_SIN_PRINCIPAL] : []),
    ...(sesion.principalCambiada ? [`${PRINCIPAL_GUARDADA}: «${calculada.principal}»`] : []),
  ];

  async function poner() {
    if (!onPoner || avisos.length > 0) return;
    setPoniendo(true);
    setError(null);
    let id = fila.workout_id;
    // Una bajada se escribe antes (la cadena de siempre, de máquina).
    if (id == null && fila.semilla_id != null) {
      const r = await generarDiezNiveles(fila.semilla_id);
      if (!r.ok) {
        setPoniendo(false);
        return setError(r.error);
      }
      const n = r.data.niveles.find((x) => x.nivel === fila.nivel);
      id = n?.escrito?.workout_id ?? n?.ocupante?.workout_id ?? null;
    }
    if (id == null) {
      setPoniendo(false);
      return setError("No se ha podido escribir en su nivel.");
    }
    await onPoner({
      workout_id: id,
      texto: fila.texto,
      lineas: edicion ? textoDeLaSesion(enPantalla).split("\n").filter((l) => l.trim()) : fila.lineas,
      nivel: fila.nivel,
      duracion_s: pedidoS,
      marco: sesion.marco,
      origen: fila.origen,
    });
    setPoniendo(false);
  }

  return (
    <>
      <tr className={cn("cursor-pointer border-b border-border/60 align-top", abierta && "bg-muted/40")} onClick={onAbrir}>
        <td className="py-2 pr-2">
          <span className="flex min-h-11 items-start gap-1">
            {abierta ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />}
            <span className="font-mono text-xs leading-relaxed">{fila.texto}</span>
          </span>
        </td>
        <td className="py-2 pr-2 text-xs">
          {origenDe(fila)}
          <span className="block text-muted-foreground">{OBJETIVO_CORTO.get(fila.objetivo) ?? fila.objetivo}</span>
        </td>
        <td className="py-2 pr-2 font-mono text-xs tabular-nums">
          {fila.sin_total
            ? "sin total"
            : fila.resto != null
              ? `${medida(totalDe(fila) ?? pedidoS, fila.unidad)} · resto ${medida(fila.resto, fila.unidad)}`
              : medida(fila.principal, fila.unidad)}
        </td>
        <td className={cn("py-2 font-mono text-xs tabular-nums", fila.en_banda === false && "text-amber-700 dark:text-amber-300")}>
          {medida(fila.volumen, fila.unidad)}
        </td>
      </tr>
      {abierta ? (
        <tr className="border-b border-border/60">
          <td colSpan={4} className="pb-3">
            <div className="flex flex-col gap-2">
              {onPoner ? (
                <SesionEditable
                  texto={textoDeLaSesion(enPantalla)}
                  onCambiar={(t) => setEdicion(editarLaSesion(calculada, edicion, t))}
                  avisos={avisos}
                  bloqueado={poniendo}
                />
              ) : (
                <EntrenoEntero
                  workoutId={fila.workout_id}
                  descripcion={fila.workout_id != null ? fila.texto : fila.lineas.join("\n")}
                  duracionS={fila.unidad === "s" ? fila.principal : null}
                  volumenM={fila.unidad === "m" ? fila.principal : null}
                  tss={null}
                  duracionPedidaS={fila.unidad === "s" ? pedidoS : null}
                />
              )}
              {onPoner ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className="min-h-11" onClick={poner} disabled={poniendo || avisos.length > 0} data-ayuda="hueco-poner">
                    {poniendo ? <Loader2 className="size-4 animate-spin" /> : null}
                    Poner
                  </Button>
                  {edicion ? (
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => setEdicion(null)} disabled={poniendo}>
                      Deshacer
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

/* ========================================================================== */
/* La propuesta de la IA                                                        */
/* ========================================================================== */

/** El nombre de cada paso en la escalera (y de su campo al corregirlo). */
function nombreDelPaso(papel: PapelDelPaso, i: number, base: number, conEscalera: boolean): string {
  if (!conEscalera) return "Principal";
  return papel === "descarga" ? "Descarga" : papel === "base" ? "Semana 1" : `+${i - base}`;
}

/**
 * Un texto suyo que se corrige en su sitio: se toca y es la caja del panel
 * «Escribir un entreno» (su texto, y debajo lo que entiende el lector de la
 * biblioteca, `leerEntreno`, con el ámbar del panel); Intro, Esc o tocar fuera
 * lo cierra.
 */
function TextoCorregible({
  texto,
  lectura,
  nombre,
  editando,
  onEditar,
  onCerrar,
  onCambiar,
  bloqueado,
}: {
  texto: string;
  lectura: LecturaDelPaso;
  nombre: string;
  editando: boolean;
  onEditar: () => void;
  onCerrar: () => void;
  onCambiar: (t: string) => void;
  bloqueado: boolean;
}) {
  const caja = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    const t = caja.current;
    if (!editando || !t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }, [editando]);

  // Lo que el lector no entiende, con las palabras del panel; y si se queda con
  // una parte, lo que se guardaría.
  const lectorDice = lectura.ambar ? (
    <span className="block px-1 text-amber-700 dark:text-amber-500" data-ambar>
      {lectura.atascoEn ? (
        <>
          No entiendo «<span className="font-mono">{lectura.atascoEn}</span>»
        </>
      ) : (
        "Solo se ha podido leer una parte"
      )}
    </span>
  ) : lectura.recortado && texto.trim() ? (
    <span className="block px-1 text-muted-foreground">
      Se guarda «<span className="font-mono">{lectura.leido}</span>»
    </span>
  ) : null;

  if (bloqueado) return <span className="block py-1 font-mono">{lectura.leido || texto}</span>;
  if (!editando) {
    return (
      <>
        <button
          type="button"
          onClick={onEditar}
          aria-label={`${nombre}: ${texto || "vacío"}`}
          className="block min-h-11 w-full rounded px-1 text-left font-mono underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 hover:bg-muted/60"
        >
          {texto || "—"}
        </button>
        {lectorDice}
      </>
    );
  }
  return (
    <>
      <Textarea
        ref={caja}
        value={texto}
        onChange={(e) => onCambiar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
            e.preventDefault();
            onCerrar();
          }
        }}
        onBlur={onCerrar}
        rows={2}
        aria-label={nombre}
        className={cn("min-h-11 font-mono text-sm leading-relaxed", lectura.ambar && texto.trim() && "border-amber-500 ring-1 ring-amber-500")}
      />
      {lectorDice}
    </>
  );
}

function FilaPropuesta({
  propuesta,
  busqueda,
  abierta,
  onAbrir,
  onPoner,
  onGuardado,
  alGuardarEnLaVentana,
  niveles,
}: {
  propuesta: PropuestaParaEnsenar;
  busqueda: BusquedaEnPantalla;
  abierta: boolean;
  onAbrir: () => void;
  onPoner?: (e: EntrenoElegido) => void | Promise<void>;
  onGuardado?: () => void;
  alGuardarEnLaVentana?: (e: LlevadoALaVentana) => void;
  /** Las filas de la tabla (atleta o grupo); `null` = las diez. */
  niveles: NivelConNombres[] | null;
}) {
  const [guardado, setGuardado] = React.useState<PropuestaGuardadaEnPantalla | null>(null);
  const [trabajando, setTrabajando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Lo que él corrige: un texto por paso, en el orden de la escalera.
  // Lo que él corrige: un texto por paso, en el orden de la escalera, en la
  // notación en que la biblioteca lo escribe (lo de la IA, leído por su lector).
  const deLaIA = React.useMemo(
    () => propuesta.pasos.map((p) => leerPaso(p.texto, busqueda.pedido.disciplina).leido),
    [propuesta.pasos, busqueda.pedido.disciplina],
  );
  const [textos, setTextos] = React.useState<string[]>(deLaIA);
  const [editando, setEditando] = React.useState<number | null>(null);
  const pedido = busqueda.pedido;
  const conEscalera = propuesta.pasos.length > 1;

  // Cada tecla, LA MISMA medida y verificación que lo de la IA.
  const r = React.useMemo(
    () =>
      remedirPropuesta({
        pedido,
        nivel: propuesta.nivel,
        contexto: propuesta.contexto,
        zonaDelResto: propuesta.zonaDelResto ?? null,
        // Lo de la IA como lo lee la biblioteca: un recorte del lector no es una corrección suya.
        originales: propuesta.pasos.map((p, i) => ({ papel: p.papel, texto: deLaIA[i] ?? p.texto })),
        textos,
      }),
    [pedido, propuesta, textos, deLaIA],
  );
  const base = r.base;

  // «Lo que se copia», editable: el marco calculado de SU principal y lo que él
  // lleva tocado. Cambiar la línea de la principal, antes de guardar, es
  // corregirla (lo mismo que en la escalera); guardada, ya no se cambia aquí.
  const [edicion, setEdicion] = React.useState<EdicionDeLaSesion | null>(null);
  const principalFija = guardado != null || trabajando;
  const contextoDeLaLinea = r.marco ? (propuesta.contexto ?? pedido.contexto ?? null) : null;
  const lineaEditada = edicion?.partida.principal ?? null;
  // Si la principal se corrigió en la escalera, manda esa.
  const principalAlDia = principalFija || lineaEditada == null || sinElContexto(lineaEditada, contextoDeLaLinea) === textos[base];
  const enPantalla = sesionEnPantalla(r.partes, edicion, principalAlDia);
  // Con la técnica en el calentamiento, «Poner» guarda el marco aunque no lo toque.
  const sesion = leerLaSesion(enPantalla, r.partes, { guardarElMarco: r.marco?.tecnica != null });
  const avisosDeLaSesion = [
    ...(sesion.sinPrincipal ? [NO_SE_PONE_SIN_PRINCIPAL] : []),
    ...(principalFija && sesion.principalCambiada ? [`${PRINCIPAL_GUARDADA}: «${r.partes.principal}»`] : []),
  ];

  function editarLoQueSeCopia(t: string) {
    const e = editarLaSesion(r.partes, edicion, t, principalAlDia);
    setEdicion(e);
    const linea = e.partida.principal;
    if (principalFija || linea == null || !linea.trim()) return;
    const texto = sinElContexto(linea, contextoDeLaLinea);
    if (texto !== textos[base]) corregir(base, texto);
  }

  // Cómo le queda a cada nivel: la de la IA, o —si corrigió la principal— la
  // misma cadena con su texto (en el servidor, sin escribir).
  const principalOriginal = deLaIA[base] ?? propuesta.principal;
  const principalCorregida = pasoEditado(principalOriginal, r.principal) && r.principal.length > 0;
  const [nivelesCorregidos, setNivelesCorregidos] = React.useState<{ texto: string; niveles: PropuestaParaEnsenar["niveles"] } | null>(null);
  React.useEffect(() => {
    if (!principalCorregida || !pedido.disciplina || !pedido.zona) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const x = await nivelesDelTextoCorregido({
        disciplina: pedido.disciplina!,
        zona: pedido.zona!,
        objetivo: propuesta.objetivo,
        nivel: propuesta.nivel,
        texto: r.principal,
      });
      if (vivo && x.ok) setNivelesCorregidos({ texto: r.principal, niveles: x.data });
    }, 400);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [principalCorregida, r.principal, pedido.disciplina, pedido.zona, propuesta.objetivo, propuesta.nivel]);
  const nivelesAlDia = !principalCorregida || nivelesCorregidos?.texto === r.principal;
  const nivelesEnsenados = principalCorregida ? (nivelesCorregidos?.niveles ?? propuesta.niveles) : propuesta.niveles;
  // Lo que la cadena no baja (corregida o no): en rojo en la tabla y en lo que falla.
  const sinDerivar = nivelesAlDia ? nivelesSinDerivar(nivelesEnsenados, propuesta.nivel) : [];
  const lineaSinDerivar = r.editada ? violacionSinDerivar(sinDerivar) : null;

  // Sin tocar, lo que dijo la verificación de la IA (incluye «ya lo tienes» y
  // «sin derivar»); tocado, lo de ahora.
  const ok = r.editada ? r.ok && lineaSinDerivar == null : propuesta.ok;
  const sueltas = r.editada
    ? [...r.violacionesDeLaEscalera, ...(lineaSinDerivar ? [lineaSinDerivar] : [])]
    : propuesta.violaciones.filter((v) => !r.violaciones.includes(v) || r.violacionesDeLaEscalera.includes(v));

  function corregir(i: number, t: string) {
    setTextos((ts) => ts.map((x, k) => (k === i ? t : x)));
  }

  function volverALaDeLaIA() {
    setTextos(deLaIA);
    setEdicion(null);
    setEditando(null);
    setNivelesCorregidos(null);
  }

  async function guardar() {
    if (!pedido.disciplina || !pedido.zona) return;
    if (alGuardarEnLaVentana && r.pasos.length === 1) {
      const texto = r.pasos[0]!.lectura.leido;
      alGuardarEnLaVentana({
        disciplina: pedido.disciplina,
        zona: pedido.zona,
        objetivo: propuesta.objetivo,
        nivel: propuesta.nivel,
        texto,
        corregido: texto.trim() !== (deLaIA[0] ?? "").trim(),
      });
      return;
    }
    setEditando(null);
    setTrabajando(true);
    setError(null);
    const x = await guardarPropuestaEnLaBiblioteca({
      disciplina: pedido.disciplina,
      zona: pedido.zona,
      objetivo: propuesta.objetivo,
      nivel: propuesta.nivel,
      // Lo que hay en la pantalla, como lo lee la biblioteca; lo que difiera de
      // la IA se guarda como suyo escrito.
      pasos: r.pasos.map((p) => p.lectura.leido),
      originales: deLaIA,
      contexto: propuesta.contexto,
      base,
    });
    setTrabajando(false);
    if (!x.ok) return setError(x.error);
    setGuardado(x.data);
    // Guardada, la principal del cuadro es la que guardó la biblioteca (leída por su lector).
    setEdicion((e) => (e && e.partida.principal != null ? { ...e, partida: { ...e.partida, principal: r.partes.principal } } : e));
    onGuardado?.();
  }

  /** «Deshacer»: vuelve a lo que propuso la IA; si estaba guardado, lo quita antes. */
  async function deshacer() {
    if (guardado) {
      setTrabajando(true);
      const x = await deshacerGuardarPropuesta(guardado.deshacer);
      setTrabajando(false);
      if (!x.ok) return setError(x.error);
      setGuardado(null);
      onGuardado?.();
    }
    setError(null);
    volverALaDeLaIA();
  }

  async function poner() {
    if (!onPoner || !guardado || avisosDeLaSesion.length > 0) return;
    setTrabajando(true);
    await onPoner({
      workout_id: guardado.base_id,
      texto: r.principal,
      lineas: sesion.marco ? [...sesion.marco.antes, r.partes.principal, ...sesion.marco.despues] : r.lineas,
      nivel: propuesta.nivel,
      duracion_s: pedido.duracionS,
      marco: sesion.marco,
      origen: "propuesto",
    });
    setTrabajando(false);
  }

  const textoEn = new Map(nivelesEnsenados.map((n) => [n.nivel, n.texto] as const));
  textoEn.set(propuesta.nivel, principalCorregida ? r.principal : (textoEn.get(propuesta.nivel) ?? propuesta.principal));
  const filasDeNiveles: FilaDeNivel[] = (
    niveles ? nivelesDeLaTabla(niveles) : [...textoEn.keys()].sort((a, b) => b - a).map((nivel) => ({ nivel, nombres: [] }))
  ).map(({ nivel, nombres }) => {
    const t = textoEn.get(nivel) ?? null;
    // Lo de N10 es suyo al guardarlo; los otros niveles, de máquina (§8.2).
    return { nivel, nombres, texto: t, maquina: t != null && nivel !== propuesta.nivel, sinDerivar: sinDerivar.includes(nivel) };
  });
  const unidad = r.medida.unidad ?? (pedido.disciplina === "natacion" ? "m" : "s");

  return (
    <>
      <tr className={cn("cursor-pointer border-b border-border/60 align-top", abierta && "bg-muted/40")} onClick={onAbrir}>
        <td className="py-2 pr-2">
          <span className="flex min-h-11 items-start gap-1">
            {abierta ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />}
            <span className="font-mono text-xs leading-relaxed">
              {r.principal || "—"}
              {propuesta.contexto ? <span className="block font-sans text-muted-foreground">{propuesta.contexto}</span> : null}
            </span>
          </span>
        </td>
        <td className="py-2 pr-2 text-xs">
          {r.editada ? "IA · corregida" : "IA · nueva"}
          <span className="block text-muted-foreground">{OBJETIVO_CORTO.get(propuesta.objetivo) ?? propuesta.objetivo}</span>
        </td>
        <td className="py-2 pr-2 font-mono text-xs tabular-nums">
          {/* Con marco, la sesión entera (lo que suma «lo que se copia»): también
              en el agua, donde lo pedido son metros y no `duracionS` (17-oct). */}
          {r.marco
            ? `${medida((r.editada ? null : totalDe(propuesta)) ?? r.total ?? r.marco.pedido, r.marco.unidad)} · resto ${medida(r.marco.resto, r.marco.unidad)}`
            : pedido.duracionS != null
              ? tiempo(pedido.duracionS)
              : medida(r.medida.total, unidad)}
        </td>
        <td className={cn("py-2 font-mono text-xs tabular-nums", !ok && "text-destructive")}>
          {medida(r.medida.volumen, unidad)} {ok ? "✓" : "✕"}
        </td>
      </tr>
      {abierta ? (
        <tr className="border-b border-border/60">
          <td colSpan={4} className="pb-3">
            <div className="flex flex-col gap-2">
              {propuesta.tecnica ? <p className="text-xs text-muted-foreground">{propuesta.tecnica}</p> : null}
              <SesionEditable texto={textoDeLaSesion(enPantalla)} onCambiar={editarLoQueSeCopia} avisos={avisosDeLaSesion} bloqueado={trabajando} />

              <table className="w-full border-collapse text-xs" aria-label={conEscalera ? "Escalera del bloque" : "Principal"}>
                <tbody>
                  {r.pasos.map((p, i) => {
                    const nombre = nombreDelPaso(p.papel, i, base, conEscalera);
                    return (
                      <tr key={i} className="border-b border-border/40 align-top">
                        <td className="w-20 py-1 pt-3 text-muted-foreground">{nombre}</td>
                        <td className="py-1">
                          <TextoCorregible
                            texto={p.texto}
                            lectura={p.lectura}
                            nombre={nombre}
                            editando={editando === i}
                            onEditar={() => setEditando(i)}
                            onCerrar={() => setEditando((e) => (e === i ? null : e))}
                            onCambiar={(t) => corregir(i, t)}
                            bloqueado={guardado != null || trabajando}
                          />
                          {p.violaciones.length > 0 ? (
                            <span className="block px-1 text-destructive" role="note" aria-label={`Lo que falla en ${nombre}`}>
                              ✕ {p.violaciones.join(" · ")}
                            </span>
                          ) : null}
                        </td>
                        <td className="w-14 py-1 pt-3 text-right font-mono tabular-nums text-muted-foreground">{medida(p.volumen, p.unidad ?? unidad)}</td>
                        <td className="w-28 py-1 pt-3 text-right text-muted-foreground">{p.etiqueta ?? ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className={cn(!nivelesAlDia && "opacity-50")} aria-busy={!nivelesAlDia}>
                <TablaDeNiveles filas={filasDeNiveles} etiqueta="Cómo le queda a cada nivel" />
              </div>

              {sueltas.length > 0 ? (
                <ul className="flex flex-col gap-0.5 text-xs text-destructive" aria-label="Lo que falla">
                  {sueltas.map((v, i) => (
                    <li key={i}>✕ {v}</li>
                  ))}
                </ul>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {guardado ? (
                  onPoner ? (
                    <Button type="button" className="min-h-11" onClick={poner} disabled={trabajando || avisosDeLaSesion.length > 0} data-ayuda="hueco-poner">
                      Poner
                    </Button>
                  ) : null
                ) : (
                  <Button
                    type="button"
                    className="min-h-11"
                    onClick={guardar}
                    // Lo corregido manda su palabra: lo que falla se enseña, no impide guardar.
                    disabled={(!r.editada && !propuesta.ok) || r.conVacio || sesion.sinPrincipal || trabajando}
                  >
                    {trabajando ? <Loader2 className="size-4 animate-spin" /> : null}
                    Guardar en la biblioteca
                  </Button>
                )}
                {guardado || r.editada || edicion ? (
                  <Button type="button" variant="outline" className="min-h-11" onClick={deshacer} disabled={trabajando}>
                    Deshacer
                  </Button>
                ) : null}
              </div>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

/* ========================================================================== */
/* En la biblioteca                                                             */
/* ========================================================================== */

/**
 * «Pide un entreno» en la cabecera del catálogo: sin «Poner» (no hay hueco) y,
 * al guardar o deshacer, relee la página para que el mapa lo cuente.
 */
export function PideUnEntrenoEnLaBiblioteca({
  disciplina,
  className,
  alGuardarEnLaVentana,
  accesorio,
}: {
  disciplina: string | null;
  className?: string;
  accesorio?: React.ReactNode;
  alGuardarEnLaVentana?: (e: LlevadoALaVentana) => void;
}) {
  const router = useRouter();
  const ventana = useEscribirEntreno();
  const d: DisciplineCode | null =
    disciplina === "natacion" || disciplina === "ciclismo" || disciplina === "carrera" ? disciplina : null;
  // Por defecto, lo guardado va a la ventana: la misma regla que todo lo demás.
  const llevar =
    alGuardarEnLaVentana ??
    (ventana
      ? (e: LlevadoALaVentana) =>
          ventana.abrir({
            coordenada: { disciplina: e.disciplina, zona: e.zona, objetivo: e.objetivo, nivel: e.nivel },
            texto: e.texto,
            // Aprobada tal cual es `coach_approved` (como antes); tocada, suya escrita.
            origen: e.corregido ? "escrito" : "propuesta",
            nota: "Lo ha propuesto la IA: revísalo antes de guardarlo.",
            onGuardado: () => router.refresh(),
          })
      : undefined);
  return (
    <PideUnEntreno
      key={d ?? "-"}
      disciplina={d}
      onGuardado={() => router.refresh()}
      alGuardarEnLaVentana={llevar}
      className={className}
      accesorio={accesorio}
    />
  );
}
