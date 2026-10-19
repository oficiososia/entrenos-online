"use client";

/**
 * mini-semana-del-bloque.tsx — LA MINI SEMANA DE UN BLOQUE, debajo de la tabla
 * del mapa (petición del entrenador del 19-oct-2026; diseño en
 * docs/specs/mini-semana-mesociclo/propuesta.md §6). Se abre al tocar el
 * bloque en la tabla. La misma para el plan de un grupo y el de un atleta: los
 * datos y las escrituras llegan por `fuente.ts` (`DatosDelMapa.miniSemanas`,
 * `AccionesDelMapa.miniSemana`).
 *
 * Siete columnas L…D; cada sesión tipo es una tarjeta (deporte, tipo o zona,
 * carácter, duración), con forma y color: ◯ suave/larga/técnica, ■ series,
 * ▲ gym. Tocar una tarjeta abre su pop-up con filas de chips (deporte · tipo ·
 * zonas · base/esp · duración · nota · mover · quitar); «＋» al pie de cada día
 * añade una; el asa de cada tarjeta se ARRASTRA a otro día u otro orden (dedo
 * o ratón). Pie: por deporte, sesiones y duración; los días de entreno (en
 * aviso si pasan de `diasDeEntrenoSinAviso`) y lo puesto frente a las horas
 * del bloque (en aviso si se pasa). Cero textos explicativos.
 *
 * Un bloque sin la suya enseña su PUNTO DE PARTIDA en borde de puntos (la del
 * bloque anterior si la tiene; si no, la semana tipo de la temporada:
 * `puntoDePartida`, decisión 8); el primer toque la hace suya. «Temporada»
 * quita la suya; «‹bloque anterior› ▸» copia la del anterior.
 *
 * GUARDADO AL MOMENTO (decisión 18): cada gesto (puro, lib/periodization/mini-semana.ts)
 * se pinta ya y se guarda la mini semana entera; si llegan gestos mientras se
 * guarda, se guarda el último al acabar. Si falla, vuelve a lo último guardado
 * y lo dice. La monta `mapa-de-temporada.tsx`.
 *
 * «PONER LA SEMANA» (F3, `poner-la-semana.tsx`): con la mini semana propia, el
 * botón de la cabecera elige una semana del bloque y pone en ella sus
 * sesiones (huecos en el grupo, asignaciones en el atleta), con su resumen.
 */

import * as React from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, GripVertical, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS, WEEKDAYS } from "@/lib/format";
import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";
import type { DayPreferenceItem } from "@/lib/periodization/day-preferences";
import {
  DISCIPLINAS_DE_LA_MINI_SEMANA,
  NOTA_MAXIMA,
  PARAMETROS_MINI_SEMANA,
  TIPOS_DE_LA_DISCIPLINA,
  alternarZonaDeLaSesion,
  anadirSesion,
  cambiarSesion,
  copiarSesiones,
  moverSesion,
  puntoDePartida,
  quitarSesion,
  resumenDeLaMiniSemana,
  sesionesDelDia,
  textoDeDuracion,
  textoDeLaSesion,
  type DisciplinaDeLaMiniSemana,
  type MiniSemanaDelBloque,
  type ResultadoDelGesto,
  type SesionTipo,
  type TipoDeSesion,
} from "@/lib/periodization/mini-semana";
import type { AccionesDeLaMiniSemana } from "@/lib/periodization/mapa-temporada/fuente";
import { Chip, useTextoConfirmable } from "./editor-de-bloque";
import { PonerLaSemana } from "./poner-la-semana";

const NOMBRE_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

const CORTO: Record<DisciplinaDeLaMiniSemana, string> = { natacion: "Nado", ciclismo: "Bici", carrera: "Carrera", gimnasio: "Gym" };
const TIPO: Record<TipoDeSesion, string> = { suave: "Suave", larga: "Larga", series: "Series", tecnica: "Técnica", gym: "Fuerza" };
const TINTE: Record<DisciplinaDeLaMiniSemana, string> = {
  natacion: "bg-discipline-natacion/15 border-discipline-natacion/50",
  ciclismo: "bg-discipline-ciclismo/15 border-discipline-ciclismo/50",
  carrera: "bg-discipline-carrera/15 border-discipline-carrera/50",
  gimnasio: "bg-violet-500/15 border-violet-500/50",
};

const nuevoId = () => crypto.randomUUID();

/** La forma del tipo (el color nunca es el único indicador). */
function Forma({ tipo }: { tipo: TipoDeSesion }) {
  if (tipo === "gym") return <span aria-hidden="true" className="inline-block size-0 border-x-[5px] border-b-[9px] border-x-transparent border-b-current" />;
  return <span aria-hidden="true" className={cn("inline-block size-2.5 border-2 border-current", tipo === "series" ? "rounded-[1px] bg-current" : "rounded-full")} />;
}

/** «1:30» / «90» → segundos; vacío → null; ilegible → undefined. */
function leerDuracion(texto: string): number | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  const hm = /^(\d{1,2})[:h](\d{1,2})$/.exec(t);
  if (hm) return (Number(hm[1]) * 60 + Number(hm[2])) * 60 || null;
  if (/^\d{1,3}$/.test(t)) return Number(t) * 60 || null;
  return undefined;
}
const duracionEnCampo = (s: number | null) => (s == null ? "" : `${Math.floor(s / 3600)}:${String(Math.round((s % 3600) / 60)).padStart(2, "0")}`);

export function PanelDeLaMiniSemana({
  planId,
  bloque,
  anterior,
  pinesDeLaTemporada,
  titulo,
  nombreDelAnterior,
  horasDelBloque,
  acciones,
  onCambio,
  onCerrar,
}: {
  planId: string;
  bloque: MiniSemanaDelBloque;
  anterior: MiniSemanaDelBloque | null;
  pinesDeLaTemporada: readonly DayPreferenceItem[];
  /** «Bloque 2 · 3 nov – 30 nov». */
  titulo: string;
  nombreDelAnterior: string | null;
  /** Las horas de la semana más cargada del bloque, según el mapa; `null` = no se comparan. */
  horasDelBloque: number | null;
  acciones: AccionesDeLaMiniSemana;
  /** El bloque tal como queda (optimista, o lo guardado al volver). */
  onCambio: (b: MiniSemanaDelBloque) => void;
  onCerrar: () => void;
}) {
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [arrastre, setArrastre] = React.useState<{ id: string; destino: { dia: number; posicion: number } | null } | null>(null);

  // El punto de partida de un bloque que aún no es suyo, con ids estables mientras se ve.
  // (`bloque.sesiones` no cuenta mientras no es propia.)
  const propias = bloque.propia ? bloque.sesiones : null;
  const partida = React.useMemo(
    () => puntoDePartida({ bloque: { propia: propias != null, sesiones: propias ?? [] }, anterior, pinesDeLaTemporada, nuevoId }),
    [propias, anterior, pinesDeLaTemporada],
  );
  const sesiones = partida.sesiones;
  const propuesta = !bloque.propia;

  /* ------------------------------- guardado -------------------------------- */

  // El bloque no cambia mientras el panel vive (el mapa lo monta con `key`).
  const base = { mesocicloId: bloque.mesocicloId, inicio: bloque.inicio, fin: bloque.fin };
  const confirmado = React.useRef<MiniSemanaDelBloque>(bloque);
  const pendiente = React.useRef<SesionTipo[] | null>(null);
  const enVuelo = React.useRef(false);

  async function guardar(lista: SesionTipo[]) {
    onCambio({ ...base, propia: true, sesiones: lista });
    setError(null);
    pendiente.current = lista;
    if (enVuelo.current) return;
    enVuelo.current = true;
    while (pendiente.current) {
      const l = pendiente.current;
      pendiente.current = null;
      const r = await acciones.guardar({ planId, mesocicloId: base.mesocicloId, sesiones: l });
      if (!r.ok) {
        pendiente.current = null;
        onCambio(confirmado.current);
        setError(r.error);
        toast.error(r.error);
        break;
      }
      confirmado.current = { ...base, propia: true, sesiones: r.sesiones };
      if (!pendiente.current) onCambio(confirmado.current);
    }
    enVuelo.current = false;
  }

  function gesto(r: ResultadoDelGesto): boolean {
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    void guardar(r.sesiones);
    return true;
  }

  async function usarLaDeLaTemporada() {
    if (enVuelo.current) return;
    const antes = confirmado.current;
    onCambio({ ...base, propia: false, sesiones: [] });
    setAbierta(null);
    enVuelo.current = true;
    const r = await acciones.usarLaDeLaTemporada({ planId, mesocicloId: base.mesocicloId });
    enVuelo.current = false;
    if (!r.ok) {
      onCambio(antes);
      setError(r.error);
      toast.error(r.error);
      return;
    }
    confirmado.current = { ...base, propia: false, sesiones: [] };
  }

  function anadir(dia: number) {
    const id = nuevoId();
    if (gesto(anadirSesion(sesiones, { dia, id }))) setAbierta(id);
  }

  /* -------------------------------- arrastre ------------------------------- */

  function destinoEn(x: number, y: number, id: string): { dia: number; posicion: number } | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-mini-dia]");
    if (!el) return null;
    const dia = Number(el.dataset.miniDia);
    const tarjetas = [...el.querySelectorAll<HTMLElement>("[data-mini-sesion]")].filter((t) => t.dataset.miniSesion !== id);
    const posicion = tarjetas.findIndex((t) => {
      const r = t.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return { dia, posicion: posicion < 0 ? tarjetas.length : posicion };
  }

  /* --------------------------------- pintar -------------------------------- */

  const resumen = resumenDeLaMiniSemana(sesiones);
  const horas = resumen.duracionS / 3600;
  const sePasa = horasDelBloque != null && horas > horasDelBloque + 1e-9;

  return (
    <section
      aria-label={`Mini semana · ${titulo}`}
      data-mini-semana={bloque.mesocicloId}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-sm font-semibold">{titulo}</h3>
        {anterior?.propia && nombreDelAnterior ? (
          <Button
            variant="outline"
            size="sm"
            className="pointer-coarse:min-h-11"
            onClick={() => {
              setAbierta(null);
              void guardar(copiarSesiones(anterior.sesiones, nuevoId));
            }}
          >
            {nombreDelAnterior} ▸
          </Button>
        ) : null}
        {bloque.propia ? (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => void usarLaDeLaTemporada()}>
            Temporada
          </Button>
        ) : null}
        {/* «Poner la semana» (F3): solo con la mini semana propia y alguna sesión que no sea gym. */}
        {bloque.propia && sesiones.some((s) => s.disciplina !== "gimnasio") ? (
          <PonerLaSemana planId={planId} mesocicloId={bloque.mesocicloId} titulo={titulo} />
        ) : null}
        <Button variant="ghost" size="icon" aria-label="Cerrar la mini semana" className="pointer-coarse:size-11" onClick={onCerrar}>
          <X />
        </Button>
      </div>

      <div className="overflow-x-auto">
        <div className="grid min-w-[840px] grid-cols-7 gap-1.5">
          {WEEKDAYS.map((dia) => {
            const delDia = sesionesDelDia(sesiones, dia);
            const esDestino = arrastre?.destino?.dia === dia;
            return (
              <div
                key={dia}
                role="group"
                aria-label={NOMBRE_DIA[dia - 1]}
                data-mini-dia={dia}
                className={cn("flex min-w-0 flex-col gap-1 rounded-md p-0.5", esDestino && "bg-primary/10 ring-2 ring-primary/50")}
              >
                <span className="text-center text-xs font-medium text-muted-foreground">{WEEKDAY_LABELS[dia - 1]}</span>
                {delDia.map((s) => (
                  <Tarjeta
                    key={s.id}
                    sesion={s}
                    propuesta={propuesta}
                    abierta={abierta === s.id && !arrastre}
                    arrastrando={arrastre?.id === s.id}
                    onAbrir={(o) => setAbierta(o ? s.id : null)}
                    onGesto={gesto}
                    sesiones={sesiones}
                    onEmpezarArrastre={() => setArrastre({ id: s.id, destino: null })}
                    onMoverArrastre={(x, y) => setArrastre({ id: s.id, destino: destinoEn(x, y, s.id) })}
                    onSoltar={() => {
                      const a = arrastre;
                      setArrastre(null);
                      if (a?.destino) gesto(moverSesion(sesiones, s.id, a.destino.dia, a.destino.posicion));
                    }}
                    onCancelarArrastre={() => setArrastre(null)}
                  />
                ))}
                <button
                  type="button"
                  aria-label={`Añadir una sesión el ${NOMBRE_DIA[dia - 1]}`}
                  onClick={() => anadir(dia)}
                  className="flex min-h-11 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Plus className="size-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2 text-xs tabular-nums">
        {resumen.porDisciplina.map((x) => (
          <span key={x.disciplina}>
            <b className="font-medium">{CORTO[x.disciplina]}</b> {x.sesiones}
            {x.duracionS > 0 ? ` · ${textoDeDuracion(x.duracionS)}` : ""}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-3">
          <span
            aria-label={`${resumen.diasDeEntreno} días de entreno`}
            className={cn(resumen.diasDeMas > 0 && "font-semibold text-amber-700 dark:text-amber-300")}
          >
            {resumen.diasDeEntreno} d
          </span>
          <span aria-label="Horas puestas frente a las del bloque" className={cn(sePasa && "font-semibold text-amber-700 dark:text-amber-300")}>
            Σ {resumen.duracionS > 0 ? textoDeDuracion(resumen.duracionS) : "0h"}
            {horasDelBloque != null ? ` / ${textoDeDuracion(Math.round(horasDelBloque * 4) * 900)}` : ""}
          </span>
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function Tarjeta({
  sesion: s,
  sesiones,
  propuesta,
  abierta,
  arrastrando,
  onAbrir,
  onGesto,
  onEmpezarArrastre,
  onMoverArrastre,
  onSoltar,
  onCancelarArrastre,
}: {
  sesion: SesionTipo;
  sesiones: SesionTipo[];
  propuesta: boolean;
  abierta: boolean;
  arrastrando: boolean;
  onAbrir: (o: boolean) => void;
  onGesto: (r: ResultadoDelGesto) => boolean;
  onEmpezarArrastre: () => void;
  onMoverArrastre: (x: number, y: number) => void;
  onSoltar: () => void;
  onCancelarArrastre: () => void;
}) {
  const sinZona = s.tipo === "series" && s.zonas.length === 0;
  const linea2 = [
    s.tipo === "suave" && s.zonas.length > 0 ? null : s.tipo === "gym" ? null : TIPO[s.tipo],
    s.zonas.length > 0 ? s.zonas.join("+") : sinZona ? "Z?" : null,
    s.caracter === "base" ? "Base" : s.caracter === "especifico" ? "Esp" : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      data-mini-sesion={s.id}
      className={cn(
        "flex min-h-11 items-stretch overflow-hidden rounded-md border text-xs",
        TINTE[s.disciplina],
        propuesta && "border-dashed bg-background",
        arrastrando && "opacity-50",
      )}
    >
      <button
        type="button"
        aria-label={`Mover ${textoDeLaSesion(s)}`}
        style={{ touchAction: "none" }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          onEmpezarArrastre();
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) onMoverArrastre(e.clientX, e.clientY);
        }}
        onPointerUp={onSoltar}
        onPointerCancel={onCancelarArrastre}
        className="flex w-7 shrink-0 cursor-grab items-center justify-center text-muted-foreground pointer-coarse:w-9"
      >
        <GripVertical className="size-3.5" />
      </button>
      <Popover open={abierta} onOpenChange={onAbrir}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={textoDeLaSesion(s)}
              className={cn("flex min-w-0 flex-1 flex-col items-start justify-center py-1 pr-1 text-left leading-tight", abierta && "outline-2 -outline-offset-2 outline-primary")}
            >
              <span className="flex items-center gap-1 font-medium">
                <Forma tipo={s.tipo} />
                {CORTO[s.disciplina]}
              </span>
              {linea2 ? <span className={cn(sinZona && "text-amber-700 dark:text-amber-300")}>{linea2}</span> : null}
              {s.duracionS != null ? <span className="font-mono text-muted-foreground">{textoDeDuracion(s.duracionS)}</span> : null}
            </button>
          }
        />
        <PopoverContent className="w-80">
          <EditorDeSesion key={s.id} sesion={s} sesiones={sesiones} onGesto={onGesto} onCerrar={() => onAbrir(false)} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

const FILA = "flex flex-col gap-1";
const ETIQUETA = "text-[11px] font-medium uppercase tracking-wider text-foreground/70";

function EditorDeSesion({
  sesion: s,
  sesiones,
  onGesto,
  onCerrar,
}: {
  sesion: SesionTipo;
  sesiones: SesionTipo[];
  onGesto: (r: ResultadoDelGesto) => boolean;
  onCerrar: () => void;
}) {
  const fuerza = s.disciplina === "gimnasio";
  const cambiar = (c: Parameters<typeof cambiarSesion>[2]) => onGesto(cambiarSesion(sesiones, s.id, c));
  const nota = useTextoConfirmable(s.nota ?? "", (v) => cambiar({ nota: v }));
  const [duracion, setDuracion] = React.useState(duracionEnCampo(s.duracionS));
  // Otro gesto (− / +) cambió la duración: el campo la enseña.
  const [duracionVista, setDuracionVista] = React.useState(s.duracionS);
  if (duracionVista !== s.duracionS) {
    setDuracionVista(s.duracionS);
    setDuracion(duracionEnCampo(s.duracionS));
  }
  const paso = PARAMETROS_MINI_SEMANA.pasoDeDuracionS;
  const ponerDuracion = (v: number | null) => cambiar({ duracionS: v != null && v > 0 ? v : null });
  const delDia = sesionesDelDia(sesiones, s.dia);
  const posicion = delDia.findIndex((x) => x.id === s.id);

  return (
    <div className="flex flex-col gap-2.5">
      <div className={FILA}>
        <span className={ETIQUETA}>Deporte</span>
        <div className="flex flex-wrap gap-1">
          {DISCIPLINAS_DE_LA_MINI_SEMANA.map((d) => (
            <Chip key={d} activo={s.disciplina === d} onClick={() => s.disciplina !== d && cambiar({ disciplina: d })}>
              {CORTO[d]}
            </Chip>
          ))}
        </div>
      </div>
      {!fuerza ? (
        <>
          <div className={FILA}>
            <span className={ETIQUETA}>Tipo</span>
            <div className="flex flex-wrap gap-1">
              {TIPOS_DE_LA_DISCIPLINA(s.disciplina).map((t) => (
                <Chip key={t} activo={s.tipo === t} onClick={() => s.tipo !== t && cambiar({ tipo: t })}>
                  {TIPO[t]}
                </Chip>
              ))}
            </div>
          </div>
          <div className={FILA}>
            <span className={ETIQUETA}>Zona</span>
            <div className="flex flex-wrap gap-1">
              {VALID_ZONE_CODES.map((z: ZoneCode) => (
                <Chip
                  key={z}
                  activo={s.zonas.includes(z)}
                  className="justify-center pointer-coarse:min-w-11"
                  onClick={() => onGesto(alternarZonaDeLaSesion(sesiones, s.id, z))}
                >
                  {z}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            <Chip activo={s.caracter === "base"} onClick={() => cambiar({ caracter: s.caracter === "base" ? null : "base" })}>
              Base
            </Chip>
            <Chip activo={s.caracter === "especifico"} onClick={() => cambiar({ caracter: s.caracter === "especifico" ? null : "especifico" })}>
              Esp
            </Chip>
          </div>
        </>
      ) : null}
      <div className={FILA}>
        <span className={ETIQUETA}>Duración</span>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Menos duración"
            className="pointer-coarse:size-11"
            disabled={s.duracionS == null}
            onClick={() => ponerDuracion(s.duracionS != null && s.duracionS > paso ? s.duracionS - paso : null)}
          >
            −
          </Button>
          <Input
            aria-label="Duración (h:mm)"
            inputMode="numeric"
            placeholder="h:mm"
            value={duracion}
            className="w-20 text-center pointer-coarse:h-11"
            onChange={(e) => setDuracion(e.target.value)}
            onBlur={() => {
              const v = leerDuracion(duracion);
              if (v === undefined) setDuracion(duracionEnCampo(s.duracionS));
              else if (v !== s.duracionS) ponerDuracion(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="Más duración"
            className="pointer-coarse:size-11"
            onClick={() => ponerDuracion((s.duracionS ?? 0) + paso)}
          >
            +
          </Button>
        </div>
      </div>
      <label className={FILA}>
        <span className={ETIQUETA}>Nota</span>
        <Input
          value={nota.valor}
          maxLength={NOTA_MAXIMA}
          className="pointer-coarse:h-11"
          onChange={(e) => nota.setValor(e.target.value)}
          onBlur={nota.confirmarYa}
          onKeyDown={(e) => {
            if (e.key === "Enter") nota.confirmarYa();
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Al día anterior"
          className="pointer-coarse:size-11"
          disabled={s.dia === 1}
          onClick={() => onGesto(moverSesion(sesiones, s.id, s.dia - 1, Number.MAX_SAFE_INTEGER))}
        >
          <ArrowLeft />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Al día siguiente"
          className="pointer-coarse:size-11"
          disabled={s.dia === 7}
          onClick={() => onGesto(moverSesion(sesiones, s.id, s.dia + 1, Number.MAX_SAFE_INTEGER))}
        >
          <ArrowRight />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Antes en el día"
          className="pointer-coarse:size-11"
          disabled={posicion <= 0}
          onClick={() => onGesto(moverSesion(sesiones, s.id, s.dia, posicion - 1))}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Después en el día"
          className="pointer-coarse:size-11"
          disabled={posicion < 0 || posicion >= delDia.length - 1}
          onClick={() => onGesto(moverSesion(sesiones, s.id, s.dia, posicion + 1))}
        >
          <ArrowDown />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto text-destructive pointer-coarse:min-h-11"
          onClick={() => {
            if (onGesto(quitarSesion(sesiones, s.id))) onCerrar();
          }}
        >
          <Trash2 />
          Quitar
        </Button>
      </div>
    </div>
  );
}
