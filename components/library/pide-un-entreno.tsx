"use client";

/**
 * «PIDE UN ENTRENO» — una línea donde escribe lo que quiere («2 h bici series
 * Z4») y una tabla con lo que hay en su biblioteca que encaja («tuyo»,
 * «máquina», «bajado a N7») o, si no hay nada, la propuesta de la IA («IA ·
 * nueva»). Cada fila se despliega entera (`EntrenoEntero`); lo propuesto,
 * además, con su escalera y cómo le queda a cada nivel. Propuesta:
 * `docs/specs/pide-un-entreno/propuesta.md`.
 *
 * Componente SUELTO: lo monta quien lo necesite.
 *   · el pop-up «Nueva sesión» (con `disciplina`, `nivel` del atleta, `bloque`
 *     de la semana y `onPoner`, que pone la sesión en su hueco);
 *   · la biblioteca (sin `onPoner`: solo busca y guarda).
 * Lo que propone la IA solo se escribe al pulsar «Guardar en la biblioteca»
 * (suyo, con los otros niveles) y tiene «Deshacer». Sin textos que expliquen;
 * todo lo que se toca mide 44 px o más (iPad).
 */

import * as React from "react";
import { ChevronDown, ChevronRight, Loader2, Search, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntrenoEntero } from "@/components/periodization/entreno-entero";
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
import { firmaDelPedido, leerPedido, type CampoDelPedido } from "@/lib/library/pedido/leer-pedido";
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
  /** El nivel del atleta; sin atleta, 10. */
  nivel?: number | null;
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
  | { fase: "proponiendo"; busqueda: BusquedaEnPantalla }
  | { fase: "propuesta"; busqueda: BusquedaEnPantalla; propuesta: PropuestaParaEnsenar }
  | { fase: "error"; mensaje: string; busqueda?: BusquedaEnPantalla };

export function PideUnEntreno({
  disciplina = null,
  nivel = null,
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
  const pedido = React.useMemo(() => leerPedido(texto, { disciplina }), [texto, disciplina]);
  // Lo que ya propuso la IA en esta pantalla, por la firma del pedido: el mismo
  // pedido (escrito de otra manera) no vuelve a llamar.
  const propuestas = React.useRef(new Map<string, PropuestaParaEnsenar>());
  const entrada = { texto, nivel, disciplina, objetivo, bloque };

  const completar = (palabra: string) => setTexto((t) => `${t.trim()} ${palabra}`.trim());

  async function buscar(e?: React.FormEvent) {
    e?.preventDefault();
    if (!texto.trim()) return;
    setEstado({ fase: "buscando" });
    setAbierta(null);
    const r = await buscarEntreno(entrada);
    setEstado(r.ok ? { fase: "lista", busqueda: r.data } : { fase: "error", mensaje: r.error });
  }

  async function proponerLaIA(busqueda: BusquedaEnPantalla) {
    const firma = firmaDelPedido(pedido, busqueda.nivel) + (bloque?.semana === 1 ? "|escalera" : "");
    const ya = propuestas.current.get(firma);
    if (ya) {
      setAbierta("propuesta");
      return setEstado({ fase: "propuesta", busqueda, propuesta: ya });
    }
    setEstado({ fase: "proponiendo", busqueda });
    const r = await proponerConIA(entrada);
    if (!r.ok) return setEstado({ fase: "error", mensaje: r.error, busqueda });
    const d = r.data;
    if (d.tipo === "encontrado") return setEstado({ fase: "lista", busqueda: d.busqueda });
    if (d.propuesta) {
      if (d.tipo === "propuesto") propuestas.current.set(firma, d.propuesta);
      setAbierta("propuesta");
      return setEstado({ fase: "propuesta", busqueda: d.busqueda, propuesta: d.propuesta });
    }
    setEstado({ fase: "error", mensaje: d.tipo === "fallo" ? d.error : "La IA no ha propuesto nada.", busqueda: d.busqueda });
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
  const conTotal = filas.some((f) => !f.sin_total);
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

      {texto.trim() && (pedido.falta.length > 0 || pedido.sinLeer) ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {pedido.falta.flatMap((campo) =>
            BOTONES_DE_LO_QUE_FALTA[campo].map(([etiqueta, palabra]) => (
              <Button key={`${campo}-${palabra}`} type="button" variant="outline" size="sm" className="min-h-11 min-w-11" onClick={() => completar(palabra)}>
                {etiqueta}
              </Button>
            )),
          )}
          {pedido.sinLeer ? (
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
            {estado.fase === "propuesta" ? (
              <FilaPropuesta
                propuesta={estado.propuesta}
                busqueda={busqueda}
                abierta={abierta === "propuesta"}
                onAbrir={() => setAbierta(abierta === "propuesta" ? null : "propuesta")}
                onPoner={onPoner}
                onGuardado={onGuardado}
              />
            ) : null}
          </tbody>
        </table>
      ) : null}

      {busqueda && !conTotal && estado.fase !== "propuesta" ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          disabled={estado.fase === "proponiendo"}
          onClick={() => proponerLaIA(busqueda)}
        >
          {estado.fase === "proponiendo" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          Proponer con la IA (≈ 0,005 $)
        </Button>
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
}: {
  propuesta: PropuestaParaEnsenar;
  busqueda: BusquedaEnPantalla;
  abierta: boolean;
  onAbrir: () => void;
  onPoner?: (e: EntrenoElegido) => void | Promise<void>;
  onGuardado?: () => void;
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

  const delAtleta = busqueda.nivel;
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

              {propuesta.niveles.length > 0 ? (
                <table className="w-full border-collapse text-xs" aria-label="Cómo le queda a cada nivel">
                  <tbody>
                    {propuesta.niveles.map((n) => (
                      <tr key={n.nivel} className={cn("border-b border-border/40", n.nivel === delAtleta && "bg-primary/10 font-medium")}>
                        <td className="w-12 py-1 tabular-nums">N{n.nivel}</td>
                        <td className="py-1 font-mono">{n.texto ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}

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
