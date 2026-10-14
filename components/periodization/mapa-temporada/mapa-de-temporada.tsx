"use client";

/**
 * mapa-de-temporada.tsx — EL MAPA DE TEMPORADA DEL GRUPO
 * (`/athletes/grupos/[id]/temporada`), la pantalla del boceto que aprobó el
 * entrenador el 14-oct-2026:
 *   · arriba, las carreras del grupo y de cada subgrupo (con quién va);
 *   · en medio, los BLOQUES (mesociclos) con los mismos límites para todos los
 *     deportes y, por deporte, su casilla: en blanco, a mano o «no entra»;
 *   · debajo, la forma prevista (CTL/ATL/TSB) y los avisos por reglas, «viendo
 *     como» un atleta del grupo (el grupo no tiene CTL propio). Sin IA.
 *
 * Dos modos y una regla: NADA se escribe hasta que él lo pide, y siempre con
 * vista previa y deshacer.
 *   · BORRADOR (el grupo no tiene plan, o pide uno nuevo): elige inicio y fin
 *     (una carrera o una fecha), divide/une/mueve bloques y rellena lo que
 *     quiera; «Crear el plan» enseña lo que se va a escribir y solo entonces
 *     escribe. Después, «Deshacer» borra el plan recién creado (con aviso).
 *   · PLAN (el plan del grupo que ya existe): los mismos gestos sobre sus
 *     bloques; «Guardar cambios» con vista previa; «Deshacer» vuelve a como
 *     estaba. Los planes de los atletas no se tocan.
 *
 * El cálculo (`calcularMapaTemporada`, puro) corre AQUÍ, en el navegador, a
 * cada gesto: la página le da todo ya resuelto (`leerMapaDelGrupo`).
 * La propuesta de ENTRENOS por bloque va DESPUÉS: su sitio está al final.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarRange, Loader2, RotateCcw, Save, Sparkles, Undo2 } from "lucide-react";
import { toast } from "sonner";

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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatShortDate, shiftIso } from "@/lib/periodization/utils";
import { lunesDe } from "@/lib/grupos/estructura-del-plan";
import { calcularMapaTemporada } from "@/lib/periodization/mapa-temporada/mapa-temporada";
import {
  borradorEnBlanco,
  cambiarFin,
  cambiarInicio,
  domingoDe,
  erroresDelBorrador,
  finDelBorrador,
  finEnCarrera,
  inicioTrasCarrera,
  proponerBorrador,
  semanasTotales,
  type BorradorDelMapa,
  type DeporteDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { entradaDelMapa } from "@/lib/grupos/mapa-del-grupo";
import type { MapaDelGrupoLeido } from "@/lib/grupos/mapa-del-grupo-queries";
import {
  antesDeDeshacerCreacionAction,
  deshacerCreacionAction,
  guardarBloquesAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { AvisosDelMapa } from "./avisos-del-mapa";
import { CarrerasEncima } from "./carreras-encima";
import { EditorDeBloque } from "./editor-de-bloque";
import { GuardarDialogo } from "./guardar-dialogo";
import { RejillaDelMapa } from "./rejilla-del-mapa";
import { VerComo } from "./ver-como";

export type DatosDelMapa = Extract<MapaDelGrupoLeido, { estado: "ok" }>;

const CLAVE_BORRADOR = (grupoId: string) => `mapa-temporada:${grupoId}:borrador-nuevo`;

function leerCrudo(grupoId: string): string | null {
  try {
    return window.localStorage.getItem(CLAVE_BORRADOR(grupoId));
  } catch {
    return null;
  }
}

function suscribirAlAlmacen(avisar: () => void): () => void {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

function parsearBorradorLocal(crudo: string): { borrador: BorradorDelMapa; nombre: string } | null {
  try {
    const v = JSON.parse(crudo) as { borrador?: BorradorDelMapa; nombre?: string };
    if (!v.borrador || erroresDelBorrador(v.borrador).length > 0) return null;
    return { borrador: v.borrador, nombre: v.nombre ?? "" };
  } catch {
    return null;
  }
}

function guardarBorradorLocal(grupoId: string, v: { borrador: BorradorDelMapa; nombre: string } | null): void {
  try {
    if (v) window.localStorage.setItem(CLAVE_BORRADOR(grupoId), JSON.stringify(v));
    else window.localStorage.removeItem(CLAVE_BORRADOR(grupoId));
  } catch {
    /* sin almacenamiento: el borrador vive mientras la página esté abierta */
  }
}

/** El borrador con el que se abre un plan nuevo: del próximo lunes a la primera A del grupo (o 16 semanas). */
function borradorInicial(d: DatosDelMapa): BorradorDelMapa {
  const lunesHoy = lunesDe(d.hoy);
  const inicio = lunesHoy === d.hoy ? d.hoy : shiftIso(lunesHoy, 7);
  const primeraA = d.carreras
    .filter((c) => c.delGrupo && c.prioridad === "A" && c.fecha >= shiftIso(inicio, 14))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  const fin = primeraA ? finEnCarrera(primeraA.fecha) : shiftIso(inicio, 16 * 7 - 1);
  const r = borradorEnBlanco(inicio, fin);
  if (r.ok) return r.borrador;
  return (borradorEnBlanco(inicio, shiftIso(inicio, 16 * 7 - 1)) as { ok: true; borrador: BorradorDelMapa }).borrador;
}

type UltimoGuardado = { tipo: "creado"; planId: string; nombre: string } | { tipo: "editado"; antes: BorradorDelMapa } | null;

export function MapaDeTemporada({ grupoId, datos, nuevo }: { grupoId: string; datos: DatosDelMapa; nuevo: boolean }) {
  const router = useRouter();
  const plan = nuevo ? null : datos.plan;
  const modo: "borrador" | "plan" = plan ? "plan" : "borrador";
  const guardado = React.useMemo(() => (plan ? borradorDesdeGuardado(plan.guardado) : null), [plan]);

  const [borrador, setBorrador] = React.useState<BorradorDelMapa>(() => guardado ?? borradorInicial(datos));
  const [historial, setHistorial] = React.useState<BorradorDelMapa[]>([]);
  const [nombre, setNombre] = React.useState("");
  const [seleccion, setSeleccion] = React.useState<{ bloque: number; deporte: DeporteDelMapa | null } | null>(null);
  const [carreraAbierta, setCarreraAbierta] = React.useState<string | null>(null);
  const [dialogo, setDialogo] = React.useState<"crear" | "guardar" | null>(null);
  const [ultimo, setUltimo] = React.useState<UltimoGuardado>(null);
  const [deshaciendo, startDeshacer] = React.useTransition();
  const [borrarCreado, setBorrarCreado] = React.useState<{ planId: string; nombre: string; huecos: number } | null>(null);

  // El plan guardado cambia tras guardar (router.refresh): el borrador vuelve a
  // él (ajuste de estado durante el render, sin efecto).
  const [base, setBase] = React.useState(guardado);
  if (base !== guardado) {
    setBase(guardado);
    if (guardado) {
      setBorrador(guardado);
      setHistorial([]);
    }
  }

  // Borrador de un plan nuevo guardado en ESTE dispositivo: se ofrece
  // recuperarlo mientras no se haya hecho ningún gesto; tras el primero, el
  // borrador de la pantalla es el que se guarda.
  const [tocado, setTocado] = React.useState(false);
  const crudoLocal = React.useSyncExternalStore(
    suscribirAlAlmacen,
    () => (modo === "borrador" ? leerCrudo(grupoId) : null),
    () => null,
  );
  const local = React.useMemo(() => (crudoLocal ? parsearBorradorLocal(crudoLocal) : null), [crudoLocal]);
  React.useEffect(() => {
    if (modo === "borrador" && tocado) guardarBorradorLocal(grupoId, { borrador, nombre });
  }, [grupoId, modo, tocado, borrador, nombre]);

  const porDefecto = React.useMemo(() => {
    const conCtl = datos.atletas.find((a) => a.ctl != null);
    return (conCtl ?? datos.atletas[0])?.id ?? null;
  }, [datos.atletas]);
  const [verComo, setVerComo] = React.useState<string | null>(porDefecto);
  const atleta = datos.atletas.find((a) => a.id === verComo) ?? null;

  const mapa = React.useMemo(
    () =>
      calcularMapaTemporada(
        entradaDelMapa({
          borrador,
          atleta,
          grupo: datos.grupo,
          carrerasDelGrupo: datos.carrerasDelGrupoParaMotor,
          mezclasPorBanda: datos.mezclasPorBanda,
        }),
      ),
    [borrador, atleta, datos.grupo, datos.carrerasDelGrupoParaMotor, datos.mezclasPorBanda],
  );

  const sucio = guardado ? JSON.stringify(guardado) !== JSON.stringify(borrador) : true;
  const errores = erroresDelBorrador(borrador);

  function aplicar(r: Resultado<BorradorDelMapa>) {
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    if (r.borrador === borrador) return true;
    setTocado(true);
    setHistorial((h) => [...h.slice(-49), borrador]);
    setBorrador(r.borrador);
    setSeleccion((s) => (s && s.bloque >= r.borrador.bloques.length ? null : s));
    return true;
  }

  function deshacerGesto() {
    setHistorial((h) => {
      const previo = h[h.length - 1];
      if (previo) setBorrador(previo);
      return h.slice(0, -1);
    });
  }

  function descartar() {
    if (guardado) {
      setHistorial((h) => [...h, borrador]);
      setBorrador(guardado);
    } else {
      setHistorial((h) => [...h, borrador]);
      setBorrador(borradorInicial(datos));
      setNombre("");
      setTocado(true);
    }
    setSeleccion(null);
  }

  function deshacerUltimoGuardado() {
    const u = ultimo;
    if (!u) return;
    startDeshacer(async () => {
      if (u.tipo === "editado" && plan) {
        const r = await guardarBloquesAction(grupoId, plan.id, u.antes);
        if (!r.ok) toast.error(r.error);
        else {
          toast.success("Deshecho: los bloques están como antes.");
          setUltimo(null);
          router.refresh();
        }
        return;
      }
      if (u.tipo === "creado") {
        const antes = await antesDeDeshacerCreacionAction(u.planId);
        if (!antes.ok) toast.error(antes.error);
        else setBorrarCreado({ planId: u.planId, ...antes.data });
      }
    });
  }

  function borrarElCreado() {
    const b = borrarCreado;
    if (!b) return;
    startDeshacer(async () => {
      const r = await deshacerCreacionAction(grupoId, b.planId);
      setBorrarCreado(null);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`Deshecho: «${r.data.nombre}» ya no existe.`);
        setUltimo(null);
        router.replace(`/athletes/grupos/${grupoId}/temporada?nuevo=1`);
        router.refresh();
      }
    });
  }

  const fin = finDelBorrador(borrador);
  const carrerasParaLimites = datos.carreras.filter((c) => c.fecha >= shiftIso(datos.hoy, -365)).sort((a, b) => a.fecha.localeCompare(b.fecha));

  return (
    <div className="flex flex-col gap-4">
      {/* Estado y acciones */}
      <section aria-label="Estado del mapa" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5">
        <div className="mr-auto flex min-w-0 flex-col">
          {modo === "borrador" ? (
            <>
              <span className="font-medium">Borrador de un plan nuevo · nada está guardado</span>
              <span className="text-xs text-muted-foreground">
                Eliges los bloques y lo que quieras de cada deporte. «Crear el plan» te enseña lo que se escribe antes de
                escribirlo.
              </span>
            </>
          ) : (
            <>
              <span className="font-medium">{plan!.nombre}</span>
              <span className="text-xs text-muted-foreground">
                Plan del grupo · {formatShortDate(plan!.inicio)} – {formatShortDate(plan!.fin)} · {plan!.huecos}{" "}
                {plan!.huecos === 1 ? "hueco" : "huecos"} ·{" "}
                {plan!.aplicaciones > 0 ? `aplicado ${plan!.aplicaciones} ${plan!.aplicaciones === 1 ? "vez" : "veces"}` : "sin aplicar a nadie"}
                {sucio ? " · cambios sin guardar" : " · sin cambios"}
              </span>
            </>
          )}
        </div>
        <Button variant="outline" onClick={deshacerGesto} disabled={historial.length === 0}>
          <Undo2 aria-hidden="true" />
          Deshacer gesto
        </Button>
        <Button variant="ghost" onClick={descartar} disabled={modo === "plan" && !sucio}>
          <RotateCcw aria-hidden="true" />
          {modo === "plan" ? "Descartar cambios" : "Empezar de nuevo"}
        </Button>
        {modo === "borrador" ? (
          <Button onClick={() => setDialogo("crear")} disabled={errores.length > 0}>
            <CalendarRange aria-hidden="true" />
            Crear el plan…
          </Button>
        ) : (
          <Button onClick={() => setDialogo("guardar")} disabled={!sucio || errores.length > 0}>
            <Save aria-hidden="true" />
            Guardar cambios…
          </Button>
        )}
      </section>

      {modo === "borrador" && !tocado && local && JSON.stringify(local.borrador) !== JSON.stringify(borrador) ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
          <span className="mr-auto">
            Dejaste un borrador sin crear en este dispositivo: {local.borrador.bloques.length}{" "}
            {local.borrador.bloques.length === 1 ? "bloque" : "bloques"}, del {formatShortDate(local.borrador.inicio)} al{" "}
            {formatShortDate(finDelBorrador(local.borrador))}.
          </span>
          <Button
            variant="outline"
            onClick={() => {
              setHistorial((h) => [...h, borrador]);
              setBorrador(local.borrador);
              setNombre(local.nombre);
              setTocado(true);
            }}
          >
            Recuperarlo
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              guardarBorradorLocal(grupoId, null);
              setTocado(true);
            }}
          >
            Descartarlo
          </Button>
        </div>
      ) : null}

      {ultimo ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-sm">
          <span className="mr-auto">
            {ultimo.tipo === "creado" ? `Plan «${ultimo.nombre}» creado.` : "Bloques guardados."} Tus atletas no han recibido nada:
            eso es «Aplicar a los atletas», en el plan del grupo.
          </span>
          <Button variant="outline" onClick={deshacerUltimoGuardado} disabled={deshaciendo}>
            {deshaciendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Undo2 aria-hidden="true" />}
            {ultimo.tipo === "creado" ? "Deshacer (borrar el plan)" : "Deshacer lo guardado"}
          </Button>
        </div>
      ) : null}

      {errores.length > 0 ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
          {errores.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      ) : null}

      {/* Inicio, fin y nombre */}
      <section aria-label="Inicio y fin" className="grid gap-3 rounded-lg border border-border bg-card p-3 lg:grid-cols-[1fr_1fr_auto]">
        <Limite
          titulo="Empieza"
          valor={borrador.inicio}
          texto={`lunes ${formatShortDate(borrador.inicio)}`}
          onFecha={(f) => aplicar(cambiarInicio(borrador, f))}
          opciones={carrerasParaLimites
            .filter((c) => inicioTrasCarrera(c.fecha) < fin)
            .map((c) => ({
              clave: c.clave,
              texto: `Tras ${c.nombre}`,
              detalle: `${c.prioridad} · ${formatShortDate(c.fecha)}`,
              fecha: inicioTrasCarrera(c.fecha),
            }))}
        />
        <Limite
          titulo="Termina"
          valor={fin}
          texto={`domingo ${formatShortDate(fin)} · ${semanasTotales(borrador)} semanas`}
          onFecha={(f) => aplicar(cambiarFin(borrador, f))}
          opciones={carrerasParaLimites
            .filter((c) => finEnCarrera(c.fecha) > borrador.inicio)
            .map((c) => ({
              clave: c.clave,
              texto: `En ${c.nombre}`,
              detalle: `${c.prioridad} · ${formatShortDate(c.fecha)}`,
              fecha: finEnCarrera(c.fecha),
            }))}
        />
        <div className="flex flex-col gap-2 lg:w-72">
          {modo === "borrador" ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Nombre del plan</span>
              <Input
                value={nombre}
                maxLength={120}
                placeholder={`${datos.grupo.nombre} · temporada`}
                onChange={(e) => setNombre(e.target.value)}
              />
            </label>
          ) : null}
          <Button
            variant="outline"
            onClick={() => {
              const ref = datos.carreras
                .filter((c) => c.prioridad === "A" && c.fecha >= borrador.inicio && finEnCarrera(c.fecha) === fin)
                .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
              const ok = aplicar(
                proponerBorrador({
                  inicio: borrador.inicio,
                  fin,
                  distancia: ref?.distancia ?? null,
                  prioridad: "A",
                  ciclo: datos.grupo.ciclo,
                  diasAfinamiento: ref?.afinamiento && ref.afinamiento.origen !== "prioridad" ? ref.afinamiento.dias : null,
                }),
              );
              if (ok) toast.message("Bloques propuestos con la doctrina de siempre: las fases van como sugerencia y las casillas en blanco. «Deshacer gesto» vuelve atrás.");
            }}
          >
            <Sparkles aria-hidden="true" />
            Proponer bloques (sin IA)
          </Button>
          <p className="text-xs text-muted-foreground">
            Cambia los bloques del borrador por los de la doctrina de siempre (base → específico → pico → descarga hasta el
            fin). Nada se guarda.
          </p>
        </div>
      </section>

      <CarrerasEncima
        carreras={datos.carreras}
        inicio={borrador.inicio}
        fin={fin}
        abierta={carreraAbierta}
        onAbrir={setCarreraAbierta}
        enMapa={mapa.carreras}
        verComoNombre={atleta?.nombre ?? null}
      />

      <VerComo atletas={datos.atletas} verComo={verComo} onCambiar={setVerComo} />

      <RejillaDelMapa
        borrador={borrador}
        mapa={mapa}
        carreras={datos.carreras}
        seleccion={seleccion}
        onSeleccionar={setSeleccion}
        carreraAbierta={carreraAbierta}
        onAbrirCarrera={setCarreraAbierta}
        huecosPorLunes={plan ? huecosPorLunes(plan.guardado.semanas) : null}
      />

      {seleccion ? (
        <EditorDeBloque
          key={claveDelEditor(borrador, seleccion.bloque)}
          borrador={borrador}
          indice={seleccion.bloque}
          deporte={seleccion.deporte}
          mapa={mapa}
          horasDeReferencia={atleta?.horas ?? datos.grupo.horas}
          onCambio={aplicar}
          onCerrar={() => setSeleccion(null)}
          onElegir={(bloque, deporte) => setSeleccion({ bloque, deporte })}
          casillasCompletas={plan ? plan.casillasCompletas : true}
        />
      ) : (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          Toca un bloque o la casilla de un deporte para cambiarlo: dividir, unir, mover sus límites, su nombre, sus horas y lo
          que quieras de cada deporte.
        </p>
      )}

      <AvisosDelMapa
        avisos={mapa.avisos}
        onBloque={(i) => setSeleccion({ bloque: i, deporte: null })}
        metodologia={datos.metodologia}
        avisosDeLectura={datos.avisosDeLectura}
      />

      <section aria-label="Lo que viene después" className="rounded-lg border border-dashed border-border px-3 py-3 text-sm">
        <p className="font-medium">Después: los entrenos de cada bloque</p>
        <p className="mt-1 text-muted-foreground">
          Aquí irá la propuesta de entrenos por bloque y deporte (a partir de lo que pongas en cada casilla). Todavía no está:
          hoy los entrenos se ponen como huecos en el{" "}
          <Link href={`/athletes/grupos/${grupoId}#plan`} className="touch-target underline underline-offset-4">
            plan del grupo
          </Link>
          .
        </p>
      </section>

      <AlertDialog open={borrarCreado != null} onOpenChange={(o) => (!o ? setBorrarCreado(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deshacer: borrar «{borrarCreado?.nombre}»</AlertDialogTitle>
            <AlertDialogDescription>
              {borrarCreado && borrarCreado.huecos > 0
                ? `Se borra el plan con sus bloques y sus ${borrarCreado.huecos} huecos.`
                : "Se borra el plan con sus bloques."}{" "}
              Aún no ha llegado a ningún atleta, así que nadie pierde nada suyo. Esto no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deshaciendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deshaciendo}
              onClick={(e) => {
                e.preventDefault();
                borrarElCreado();
              }}
            >
              {deshaciendo ? "Borrando…" : "Sí, borrar el plan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <GuardarDialogo
        abierto={dialogo != null}
        modo={dialogo ?? "crear"}
        grupoId={grupoId}
        planId={plan?.id ?? null}
        borrador={borrador}
        nombre={nombre.trim() || `${datos.grupo.nombre} · temporada`}
        atletasDelGrupo={datos.atletas.length}
        onCerrar={() => setDialogo(null)}
        onCreado={(planId, nombreCreado) => {
          guardarBorradorLocal(grupoId, null);
          setUltimo({ tipo: "creado", planId, nombre: nombreCreado });
          router.replace(`/athletes/grupos/${grupoId}/temporada?plan=${planId}`);
          router.refresh();
        }}
        onGuardado={(antes) => {
          setUltimo({ tipo: "editado", antes });
          router.refresh();
        }}
      />
    </div>
  );
}

/** El editor se reinicia (sus campos de texto) si cambia el bloque o lo que muestra. */
function claveDelEditor(b: BorradorDelMapa, i: number): string {
  const x = b.bloques[i];
  return x ? `${x.clave}|${x.semanas}|${x.objetivo ?? ""}|${x.horas_semana ?? ""}` : "nada";
}

function huecosPorLunes(semanas: ReadonlyArray<{ lunes: string; huecos: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of semanas) if (s.huecos > 0) out[s.lunes] = s.huecos;
  return out;
}

function Limite({
  titulo,
  valor,
  texto,
  onFecha,
  opciones,
}: {
  titulo: string;
  valor: string;
  texto: string;
  onFecha: (fecha: string) => void;
  opciones: Array<{ clave: string; texto: string; detalle: string; fecha: string }>;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{titulo}</span>
          <Input
            type="date"
            value={valor}
            className="w-44"
            onChange={(e) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onFecha(e.target.value);
            }}
          />
        </label>
        <span className="pb-2 text-xs text-muted-foreground">{texto}</span>
      </div>
      {opciones.length > 0 ? (
        <div role="group" aria-label={`${titulo}: con una carrera`} className="flex flex-wrap gap-1.5">
          {opciones.map((o) => (
            <button
              key={o.clave}
              type="button"
              onClick={() => onFecha(o.fecha)}
              className={cn(
                "touch-target inline-flex min-h-8 max-w-full items-center gap-1 rounded-full border px-2.5 text-left text-xs pointer-coarse:min-h-11",
                o.fecha === valor || domingoDe(o.fecha) === valor
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              <span className="truncate">{o.texto}</span>
              <span className="shrink-0 text-muted-foreground">{o.detalle}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
