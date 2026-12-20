"use client";

/**
 * nueva-temporada.tsx — «NUEVA TEMPORADA» (decisiones 10 y 19; mockup
 * «Nueva temporada»): *¿Para qué carrera?* → *¿Empezar desde?* → vista
 * previa → Crear. Cada origen escribe con la pieza de siempre:
 *   · Vacía → el borrador del mapa (nada se escribe hasta «Crear» allí);
 *   · Su grupo → `AplicarDialogo` del plan del grupo, solo para él (con su
 *     vista previa de choques y lesiones);
 *   · Otro atleta → `clonePeriodizationToAthlete` desde el lunes calculado;
 *   · Plantilla → `applyTemplateToAthlete`, anclada al final en la carrera.
 * Si la carrera elegida es una A con id, la temporada creada se ANCLA a ella
 * (fase 8, `anclarTemporadaAction`): si luego cambia de fecha, la Temporada
 * propone mover los bloques. Sin la migración, el ancla se salta en silencio.
 * Lo puro (fechas, orígenes, vista previa) en `lib/temporada/nueva.ts`. Lo
 * monta `app/(app)/temporada/nueva/page.tsx`.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { CarreraDeLaTemporada } from "@/lib/temporada/mapa";
import {
  anclaDeLaPlantilla,
  bloquesDeLaPlantilla,
  bloquesDesplazados,
  inicioParaLaCarrera,
  origenesDeLaNueva,
  semanasDeLaTemporada,
  type BloqueDeLaVista,
  type OrigenDeLaNueva,
} from "@/lib/temporada/nueva";
import { rutaDeTemporada } from "@/lib/temporada/mapa";
import { clonePeriodizationToAthlete } from "@/app/(app)/periodization/clone-periodization-actions";
import { applyTemplateToAthlete } from "@/app/(app)/periodization/template-actions";
import { anclarTemporadaAction } from "@/app/(app)/temporada/ancla-actions";
import { Button } from "@/components/ui/button";
import { AplicarDialogo } from "@/components/grupos/plan-del-grupo/aplicar-dialogo";

type Bloques = ReadonlyArray<{ inicio: string; fin: string; phase_code: string | null; objetivo: string | null }>;

export interface NuevaTemporadaProps {
  dueno: { tipo: "atleta" | "grupo"; id: string; nombre: string };
  /** Sus carreras de hoy en adelante (`carreraId`: la del catálogo, para anclar la temporada a la A). */
  carreras: ReadonlyArray<CarreraDeLaTemporada & { carreraId?: string | null }>;
  /** Su grupo con temporada (solo atleta). */
  grupo: { id: string; nombre: string; planId: string; inicio: string; fin: string; bloques: Bloques } | null;
  /** Otros atletas con temporada. */
  otros: ReadonlyArray<{ athleteId: string; nombre: string; planId: string; planNombre: string; inicio: string; fin: string; bloques: Bloques }>;
  /** Sus plantillas; null = la función no está. */
  plantillas: ReadonlyArray<{
    id: string;
    nombre: string;
    semanas: number;
    bloques: ReadonlyArray<{ position: number; phase_code: string; weeks: number; coach_block_objective: string | null }>;
  }> | null;
  /** El borrador del mapa de siempre («Vacía»). */
  vaciaHref: string;
  hoy: string;
}

const PASO = "flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5";
const OPCION = "flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm foco";

export function NuevaTemporada(props: NuevaTemporadaProps) {
  const router = useRouter();
  const esAtleta = props.dueno.tipo === "atleta";
  // La carrera elegida, por su clave (dos carreras pueden caer el mismo día); null = sin carrera.
  const [elegida, setElegida] = React.useState<string | null | undefined>(props.carreras.length === 0 ? null : undefined);
  const claveDe = (c: CarreraDeLaTemporada) => `${c.fecha}|${c.nombre}`;
  const laCarrera = elegida ? props.carreras.find((c) => claveDe(c) === elegida) ?? null : null;
  const carrera: string | null | undefined = elegida === undefined ? undefined : (laCarrera?.fecha ?? null);
  const [origen, setOrigen] = React.useState<OrigenDeLaNueva | null>(null);
  const [eleccion, setEleccion] = React.useState<string | null>(null);
  const [aplicando, setAplicando] = React.useState(false);
  const [pendiente, startTransition] = React.useTransition();

  const opciones = origenesDeLaNueva({
    dueno: props.dueno.tipo,
    grupoConTemporada: props.grupo != null,
    otrosConTemporada: props.otros.length,
    plantillas: props.plantillas?.length ?? null,
  });

  const vista = React.useMemo((): { inicio: string; bloques: BloqueDeLaVista[] } | null => {
    if (carrera === undefined || !origen) return null;
    if (origen === "atleta") {
      const o = props.otros.find((x) => x.planId === eleccion);
      if (!o) return null;
      const inicio = inicioParaLaCarrera({ carrera, semanas: semanasDeLaTemporada(o.inicio, o.fin), hoy: props.hoy });
      return { inicio, bloques: bloquesDesplazados(o.bloques, inicio) };
    }
    if (origen === "plantilla") {
      const t = props.plantillas?.find((x) => x.id === eleccion);
      if (!t) return null;
      const inicio = inicioParaLaCarrera({ carrera, semanas: t.semanas, hoy: props.hoy });
      return { inicio, bloques: bloquesDeLaPlantilla(t.bloques, inicio) };
    }
    if (origen === "grupo" && props.grupo) {
      return { inicio: props.grupo.inicio, bloques: bloquesDesplazados(props.grupo.bloques, props.grupo.inicio) };
    }
    return null;
  }, [carrera, origen, eleccion, props.otros, props.plantillas, props.grupo, props.hoy]);

  const irA = (planId: string) => router.push(`${rutaDeTemporada({ tipo: "atleta", id: props.dueno.id })}?plan=${planId}`);

  /** Ancla la temporada recién creada a su carrera A. Fail-soft: si no se puede, la temporada ya está creada. */
  async function anclar(planId: string) {
    if (!laCarrera || laCarrera.prioridad !== "A" || !laCarrera.carreraId) return;
    try {
      const r = await anclarTemporadaAction(planId, laCarrera.carreraId);
      if (!r.ok) console.warn("[nueva temporada] sin ancla:", r.error);
    } catch (e) {
      console.warn("[nueva temporada] sin ancla:", e);
    }
  }

  function crear() {
    if (!vista || !origen || !esAtleta) return;
    startTransition(async () => {
      if (origen === "atleta" && eleccion) {
        const r = await clonePeriodizationToAthlete(eleccion, props.dueno.id, vista.inicio);
        if (!r.ok) return void toast.error(r.error);
        if (r.data.partesNoCopiadas.length > 0) toast.warning(`Creada, pero no se copió: ${r.data.partesNoCopiadas.map((p) => p.parte).join(", ")}`);
        else toast.success("Temporada creada");
        await anclar(r.data.id);
        irA(r.data.id);
      } else if (origen === "plantilla" && eleccion) {
        // El mismo lunes de la vista previa, haya carrera o no (ver `anclaDeLaPlantilla`).
        const r = await applyTemplateToAthlete(eleccion, { athleteId: props.dueno.id, anchor: anclaDeLaPlantilla(vista.inicio) });
        if (!r.ok) return void toast.error(r.error);
        if (r.data.partesNoCopiadas.length > 0) toast.warning(`Creada, pero no se copió: ${r.data.partesNoCopiadas.map((p) => p.parte).join(", ")}`);
        else toast.success("Temporada creada");
        await anclar(r.data.id);
        irA(r.data.id);
      }
    });
  }

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <section aria-label="¿Para qué carrera?" className={PASO}>
        <h2 className="text-base font-semibold">1 · ¿Para qué carrera?</h2>
        <div className="flex flex-wrap gap-2">
          {props.carreras.map((c) => (
            <button
              key={claveDe(c)}
              type="button"
              aria-pressed={elegida === claveDe(c)}
              onClick={() => setElegida(claveDe(c))}
              className={cn(OPCION, elegida === claveDe(c) ? "border-foreground bg-muted" : "border-border hover:bg-muted/60")}
            >
              <span className="font-semibold">{c.prioridad}</span>
              <span>{c.nombre}</span>
              <span className="text-muted-foreground">{formatShortDate(c.fecha)}</span>
            </button>
          ))}
          <button
            type="button"
            aria-pressed={elegida === null}
            onClick={() => setElegida(null)}
            className={cn(OPCION, elegida === null ? "border-foreground bg-muted" : "border-border hover:bg-muted/60")}
          >
            Sin carrera · empieza esta semana
          </button>
        </div>
      </section>

      {carrera !== undefined ? (
        <section aria-label="¿Empezar desde?" className={PASO}>
          <h2 className="text-base font-semibold">2 · ¿Empezar desde?</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {opciones.map((o) => (
              <button
                key={o.origen}
                type="button"
                disabled={Boolean(o.noDisponible)}
                aria-pressed={origen === o.origen}
                onClick={() => {
                  setOrigen(o.origen);
                  setEleccion(null);
                }}
                className={cn(
                  OPCION,
                  "flex-col items-start",
                  origen === o.origen ? "border-foreground bg-muted" : "border-border hover:bg-muted/60",
                  o.noDisponible && "cursor-not-allowed opacity-50 hover:bg-transparent",
                )}
              >
                <span className="font-medium">{o.titulo}</span>
                {o.noDisponible ? <span className="text-xs text-muted-foreground">{o.noDisponible}</span> : null}
                {o.origen === "grupo" && props.grupo && !o.noDisponible ? (
                  <span className="text-xs text-muted-foreground">{props.grupo.nombre}</span>
                ) : null}
              </button>
            ))}
          </div>
          {origen === "atleta" ? (
            <Lista
              items={props.otros.map((o) => ({ id: o.planId, titulo: o.nombre, detalle: `${o.planNombre} · ${semanasDeLaTemporada(o.inicio, o.fin)} semanas` }))}
              elegido={eleccion}
              onElegir={setEleccion}
            />
          ) : null}
          {origen === "plantilla" && props.plantillas ? (
            <Lista
              items={props.plantillas.map((t) => ({ id: t.id, titulo: t.nombre, detalle: `${t.semanas} semanas` }))}
              elegido={eleccion}
              onElegir={setEleccion}
            />
          ) : null}
        </section>
      ) : null}

      {origen === "vacia" ? (
        <section aria-label="Vista previa" className={PASO}>
          <h2 className="text-base font-semibold">3 · Vista previa</h2>
          <p className="text-sm text-muted-foreground">Se abre el mapa en borrador: pones los bloques y nada se guarda hasta «Crear».</p>
          <Link href={props.vaciaHref} className="inline-flex min-h-11 w-fit items-center rounded-lg bg-foreground px-4 text-sm font-medium text-background foco">
            Abrir el borrador
          </Link>
        </section>
      ) : vista ? (
        <section aria-label="Vista previa" className={PASO}>
          <h2 className="text-base font-semibold">3 · Vista previa</h2>
          <p className="text-sm text-muted-foreground">
            Empieza el {formatShortDate(vista.inicio)}
            {carrera ? ` · acaba la semana de la carrera (${formatShortDate(carrera)})` : ""}
          </p>
          {vista.bloques.length > 0 ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">Bloque</th>
                  <th className="py-1 font-normal">Fase</th>
                  <th className="py-1 font-normal">Desde</th>
                  <th className="py-1 font-normal">Hasta</th>
                  <th className="py-1 text-right font-normal">Semanas</th>
                </tr>
              </thead>
              <tbody>
                {vista.bloques.map((b, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="py-1.5">{b.nombre}</td>
                    <td className="py-1.5 text-muted-foreground">{b.fase ?? "—"}</td>
                    <td className="py-1.5 tabular-nums">{formatShortDate(b.inicio)}</td>
                    <td className="py-1.5 tabular-nums">{formatShortDate(b.fin)}</td>
                    <td className="py-1.5 text-right tabular-nums">{b.semanas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">Sin bloques guardados.</p>
          )}
          {origen === "grupo" && props.grupo ? (
            <>
              <Button className="min-h-11 w-fit" onClick={() => setAplicando(true)}>
                Ver lo que le llega y crear
              </Button>
              <AplicarDialogo
                abierto={aplicando}
                onCerrar={() => setAplicando(false)}
                grupoId={props.grupo.id}
                planId={props.grupo.planId}
                soloAtletas={[props.dueno.id]}
                onAplicada={() => router.push(rutaDeTemporada({ tipo: "atleta", id: props.dueno.id }))}
              />
            </>
          ) : (
            <Button className="min-h-11 w-fit" disabled={pendiente} onClick={crear}>
              {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              Crear
            </Button>
          )}
        </section>
      ) : null}
    </div>
  );
}

function Lista({
  items,
  elegido,
  onElegir,
}: {
  items: Array<{ id: string; titulo: string; detalle: string }>;
  elegido: string | null;
  onElegir: (id: string) => void;
}) {
  return (
    <div role="radiogroup" className="flex flex-col gap-1.5">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="radio"
          aria-checked={elegido === it.id}
          onClick={() => onElegir(it.id)}
          className={cn(OPCION, elegido === it.id ? "border-foreground bg-muted" : "border-border hover:bg-muted/60")}
        >
          <span className="font-medium">{it.titulo}</span>
          <span className="text-muted-foreground">{it.detalle}</span>
        </button>
      ))}
    </div>
  );
}
