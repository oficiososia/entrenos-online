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
 *     hueco como el «Poner» del pop-up;
 *   · la biblioteca (`PideUnEntrenoEnLaBiblioteca`, en la cabecera del
 *     catálogo, app/(app)/library/page.tsx): sin `onPoner`, solo busca y
 *     guarda.
 * Cómo le queda a cada nivel lo pinta LA tabla del pop-up (`TablaDeNiveles`,
 * selector-del-hueco.tsx), no una propia.
 * Lo que propone la IA solo se escribe al pulsar «Guardar en la biblioteca»
 * (suyo, con los otros niveles) y tiene «Deshacer». Sin textos que expliquen;
 * todo lo que se toca mide 44 px o más (iPad).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Loader2, Search, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntrenoEntero } from "@/components/periodization/entreno-entero";
import { TablaDeNiveles, type FilaDeNivel, type ModoDelHueco } from "@/components/periodization/selector-del-hueco";
import { nivelesDeLaTabla, NIVEL_DE_REFERENCIA, type NivelConNombres } from "@/lib/periodization/selector-del-hueco";
import {
  buscarEntreno,
  deshacerGuardarPropuesta,
  guardarPropuestaEnLaBiblioteca,
  leerPedidoConIA,
  proponerConIA,
  type BusquedaEnPantalla,
  type PropuestaGuardadaEnPantalla,
} from "@/app/(app)/library/pedido-actions";
import { generarDiezNiveles } from "@/app/(app)/library/generar-diez-niveles-actions";
import { leerPedido, type CampoDelPedido } from "@/lib/library/pedido/leer-pedido";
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
  origen: FilaDelPedido["origen"];
}

export interface PideUnEntrenoProps {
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
  /** La semana del bloque: en la 1, la IA propone también la escalera. */
  bloque?: { semana: number; semanas: number; patron: PatronDeDescarga | null } | null;
  /** «Poner». Sin él (la biblioteca) no hay botón. */
  onPoner?: (e: EntrenoElegido) => void | Promise<void>;
  /** Se ha guardado (o deshecho) algo en la biblioteca: quien lo monta relee. */
  onGuardado?: () => void;
  /** Texto inicial. */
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
  onPoner,
  onGuardado,
  textoInicial = "",
  className,
}: PideUnEntrenoProps) {
  const [texto, setTexto] = React.useState(textoInicial);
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
  const siguienteId = React.useRef(1);
  const entrada = { texto, nivel, disciplina, zona: zona && /^Z[1-8]$/.test(zona) ? zona : null, objetivo, bloque };

  const completar = (palabra: string) => setTexto((t) => `${t.trim()} ${palabra}`.trim());

  async function buscar(e?: React.FormEvent) {
    e?.preventDefault();
    if (!texto.trim()) return;
    setEstado({ fase: "buscando" });
    setAbierta(null);
    setPropuestas([]);
    setErrorDeLaIA(null);
    const r = await buscarEntreno(entrada);
    setEstado(r.ok ? { fase: "lista", busqueda: r.data } : { fase: "error", mensaje: r.error });
  }

  /** «Proponer uno nuevo»: UNA llamada por pulsación; no repite la tabla ni lo ya propuesto. */
  async function proponerUnoNuevo(busqueda: BusquedaEnPantalla) {
    if (proponiendo) return;
    setProponiendo(true);
    setErrorDeLaIA(null);
    const r = await proponerConIA({
      ...entrada,
      texto: busqueda.pedido.texto,
      excluir: propuestas.map((p) => p.propuesta.principal),
    });
    setProponiendo(false);
    if (!r.ok) return setErrorDeLaIA(r.error);
    const d = r.data;
    if (d.tipo === "fallo") setErrorDeLaIA(d.error || "La IA no ha propuesto nada.");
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
  const sePuedeProponer = busqueda != null && busqueda.pedido.disciplina != null && busqueda.pedido.zona != null;
  const sePuedeBuscar = texto.trim().length > 0 && !pedido.falta.includes("disciplina") && !pedido.falta.includes("zona");

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <form onSubmit={buscar} className="flex items-center gap-2">
        <Input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="2 h bici series Z4"
          aria-label="Pide un entreno"
          className="min-h-11 flex-1 text-base"
        />
        <Button type="submit" className="min-h-11 min-w-11" disabled={!sePuedeBuscar || estado.fase === "buscando"} aria-label="Buscar">
          {estado.fase === "buscando" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
        </Button>
      </form>

      {(texto.trim() && (pedido.falta.length > 0 || pedido.sinLeer)) || sePuedeProponer ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {sePuedeProponer ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={proponiendo}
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

      {busqueda ? (
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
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

  async function poner() {
    if (!onPoner) return;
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
    await onPoner({ workout_id: id, texto: fila.texto, lineas: fila.lineas, nivel: fila.nivel, duracion_s: pedidoS, origen: fila.origen });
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
          {fila.sin_total ? "sin total" : pedidoS != null ? `${tiempo(pedidoS)} · resto ${medida(fila.resto, fila.unidad)}` : medida(fila.principal, fila.unidad)}
        </td>
        <td className={cn("py-2 font-mono text-xs tabular-nums", fila.en_banda === false && "text-amber-700 dark:text-amber-300")}>
          {medida(fila.volumen, fila.unidad)}
        </td>
      </tr>
      {abierta ? (
        <tr className="border-b border-border/60">
          <td colSpan={4} className="pb-3">
            <div className="flex flex-col gap-2">
              <EntrenoEntero
                workoutId={fila.workout_id}
                descripcion={fila.workout_id != null ? fila.texto : fila.lineas.join("\n")}
                duracionS={fila.unidad === "s" ? fila.principal : null}
                volumenM={fila.unidad === "m" ? fila.principal : null}
                tss={null}
                duracionPedidaS={fila.unidad === "s" ? pedidoS : null}
              />
              {onPoner ? (
                <Button type="button" className="min-h-11 self-start" onClick={poner} disabled={poniendo}>
                  {poniendo ? <Loader2 className="size-4 animate-spin" /> : null}
                  Poner
                </Button>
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

function FilaPropuesta({
  propuesta,
  busqueda,
  abierta,
  onAbrir,
  onPoner,
  onGuardado,
  niveles,
}: {
  propuesta: PropuestaParaEnsenar;
  busqueda: BusquedaEnPantalla;
  abierta: boolean;
  onAbrir: () => void;
  onPoner?: (e: EntrenoElegido) => void | Promise<void>;
  onGuardado?: () => void;
  /** Las filas de la tabla (atleta o grupo); `null` = las diez. */
  niveles: NivelConNombres[] | null;
}) {
  const [guardado, setGuardado] = React.useState<PropuestaGuardadaEnPantalla | null>(null);
  const [trabajando, setTrabajando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const pedido = busqueda.pedido;
  const base = Math.max(0, propuesta.pasos.findIndex((p) => p.papel === "base"));

  async function guardar() {
    if (!pedido.disciplina || !pedido.zona) return;
    setTrabajando(true);
    setError(null);
    const r = await guardarPropuestaEnLaBiblioteca({
      disciplina: pedido.disciplina,
      zona: pedido.zona,
      objetivo: propuesta.objetivo,
      nivel: propuesta.nivel,
      pasos: propuesta.pasos.map((p) => p.texto),
      contexto: propuesta.contexto,
      base,
    });
    setTrabajando(false);
    if (!r.ok) return setError(r.error);
    setGuardado(r.data);
    onGuardado?.();
  }

  async function deshacer() {
    if (!guardado) return;
    setTrabajando(true);
    const r = await deshacerGuardarPropuesta(guardado.deshacer);
    setTrabajando(false);
    if (!r.ok) return setError(r.error);
    setGuardado(null);
    onGuardado?.();
  }

  async function poner() {
    if (!onPoner || !guardado) return;
    setTrabajando(true);
    await onPoner({
      workout_id: guardado.base_id,
      texto: propuesta.principal,
      lineas: propuesta.lineas,
      nivel: propuesta.nivel,
      duracion_s: pedido.duracionS,
      origen: "propuesto",
    });
    setTrabajando(false);
  }

  const textoEn = new Map(propuesta.niveles.map((n) => [n.nivel, n.texto] as const));
  textoEn.set(propuesta.nivel, textoEn.get(propuesta.nivel) ?? propuesta.principal);
  const filasDeNiveles: FilaDeNivel[] = (
    niveles ? nivelesDeLaTabla(niveles) : [...textoEn.keys()].sort((a, b) => b - a).map((nivel) => ({ nivel, nombres: [] }))
  ).map(({ nivel, nombres }) => {
    const t = textoEn.get(nivel) ?? null;
    // Lo de N10 es suyo al guardarlo; los otros niveles, de máquina (§8.2).
    return { nivel, nombres, texto: t, maquina: t != null && nivel !== propuesta.nivel };
  });
  return (
    <>
      <tr className={cn("cursor-pointer border-b border-border/60 align-top", abierta && "bg-muted/40")} onClick={onAbrir}>
        <td className="py-2 pr-2">
          <span className="flex min-h-11 items-start gap-1">
            {abierta ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />}
            <span className="font-mono text-xs leading-relaxed">
              {propuesta.principal}
              {propuesta.contexto ? <span className="block font-sans text-muted-foreground">{propuesta.contexto}</span> : null}
            </span>
          </span>
        </td>
        <td className="py-2 pr-2 text-xs">
          IA · nueva
          <span className="block text-muted-foreground">{OBJETIVO_CORTO.get(propuesta.objetivo) ?? propuesta.objetivo}</span>
        </td>
        <td className="py-2 pr-2 font-mono text-xs tabular-nums">{pedido.duracionS != null ? tiempo(pedido.duracionS) : "—"}</td>
        <td className={cn("py-2 font-mono text-xs", !propuesta.ok && "text-destructive")}>{propuesta.ok ? "✓" : "✕"}</td>
      </tr>
      {abierta ? (
        <tr className="border-b border-border/60">
          <td colSpan={4} className="pb-3">
            <div className="flex flex-col gap-2">
              <EntrenoEntero workoutId={null} descripcion={propuesta.lineas.join("\n")} duracionS={null} volumenM={null} tss={null} />

              {propuesta.pasos.length > 1 ? (
                <table className="w-full border-collapse text-xs" aria-label="Escalera del bloque">
                  <tbody>
                    {propuesta.pasos.map((p, i) => (
                      <tr key={i} className="border-b border-border/40">
                        <td className="w-20 py-1 text-muted-foreground">{p.papel === "descarga" ? "Descarga" : p.papel === "base" ? "Semana 1" : `+${i - base}`}</td>
                        <td className="py-1 font-mono">{p.texto}</td>
                        <td className="py-1 text-right text-muted-foreground">{p.etiqueta ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}

              <TablaDeNiveles filas={filasDeNiveles} etiqueta="Cómo le queda a cada nivel" />

              {propuesta.violaciones.length > 0 ? (
                <ul className="flex flex-col gap-0.5 text-xs text-destructive" aria-label="Lo que falla">
                  {propuesta.violaciones.map((v, i) => (
                    <li key={i}>✕ {v}</li>
                  ))}
                </ul>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {guardado ? (
                  <>
                    {onPoner ? (
                      <Button type="button" className="min-h-11" onClick={poner} disabled={trabajando}>
                        Poner
                      </Button>
                    ) : null}
                    <Button type="button" variant="outline" className="min-h-11" onClick={deshacer} disabled={trabajando}>
                      Deshacer
                    </Button>
                  </>
                ) : (
                  <Button type="button" className="min-h-11" onClick={guardar} disabled={!propuesta.ok || trabajando}>
                    {trabajando ? <Loader2 className="size-4 animate-spin" /> : null}
                    Guardar en la biblioteca
                  </Button>
                )}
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
export function PideUnEntrenoEnLaBiblioteca({ disciplina, className }: { disciplina: string | null; className?: string }) {
  const router = useRouter();
  const d: DisciplineCode | null =
    disciplina === "natacion" || disciplina === "ciclismo" || disciplina === "carrera" ? disciplina : null;
  return <PideUnEntreno key={d ?? "-"} disciplina={d} onGuardado={() => router.refresh()} className={className} />;
}
