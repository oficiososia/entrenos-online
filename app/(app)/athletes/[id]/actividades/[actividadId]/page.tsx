/**
 * EL DETALLE DE UNA ACTIVIDAD de un atleta, para su entrenador: el resumen y
 * lo reconstruido de la serie del reloj (mapa, altitud, parciales, vueltas,
 * largos, mejores marcas y clima; `lib/actividades/detalle-queries.ts`). Se
 * llega desde la tabla de actividades de «Análisis» (`ActivitiesTable`).
 *
 * El id es el canónico (`i…` de intervals.icu o `tp-…` de TrainingPeaks); si
 * se pide el de TrainingPeaks de una sesión que también está en intervals.icu,
 * se redirige al canónico. Un id de otro atleta (o ajeno: la RLS) es 404.
 */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAthleteById } from "@/lib/athletes/queries";
import { leerActividad } from "@/lib/actividades/leer";
import { esIdIntervals, esIdTp, etiquetaOrigen } from "@/lib/actividades/fusion";
import { sportLabel, sportToDiscipline } from "@/lib/actividades/discipline";
import { leerDetalleCompleto } from "@/lib/actividades/detalle-queries";
import { formatNumber, formatReloj } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { DetalleDelRecorrido } from "@/components/actividades/detalle-del-recorrido";

const FECHA = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const HORA = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });

export default async function DetalleDeActividadPage({ params }: { params: Promise<{ id: string; actividadId: string }> }) {
  await requireUser();
  const { id, actividadId } = await params;
  if (!esIdIntervals(actividadId) && !esIdTp(actividadId)) notFound();

  const supabase = await createClient();
  const [athlete, lectura] = await Promise.all([
    fetchAthleteById(id),
    leerActividad(supabase, actividadId, { completa: true, detalle: ["streams", "laps"] }),
  ]);
  if (!lectura.ok) throw new Error("No hemos podido cargar esta actividad.");
  const a = lectura.actividad;
  if (!athlete || !a || a.athlete_id !== id) notFound();
  if (a.id !== actividadId) redirect(`/athletes/${id}/actividades/${a.id}`);

  const datos = await leerDetalleCompleto(supabase, a);
  const disciplina = sportToDiscipline(a.sport_type);
  const dia = new Date(`${a.start_date_local.slice(0, 10)}T12:00:00Z`);
  const instante = a.start_date ?? datos.detalle?.salida.instante ?? null;
  const ritmo =
    a.average_speed_ms && a.average_speed_ms > 0
      ? disciplina === "carrera"
        ? `${formatReloj(1000 / a.average_speed_ms)} /km`
        : disciplina === "natacion"
          ? `${formatReloj(100 / a.average_speed_ms)} /100 m`
          : `${formatNumber(a.average_speed_ms * 3.6, 1)} km/h`
      : null;
  const desnivel = a.total_elevation_gain ?? datos.detalle?.altitud?.subida_m ?? null;
  const resumen: Array<[string, string]> = [
    ...(a.distance_m ? ([["Distancia", `${formatNumber(a.distance_m / 1000, 2)} km`]] as Array<[string, string]>) : []),
    ...(a.moving_time_s ? ([["Tiempo", formatReloj(a.moving_time_s)]] as Array<[string, string]>) : []),
    ...(ritmo ? ([[disciplina === "ciclismo" ? "Velocidad" : "Ritmo", ritmo]] as Array<[string, string]>) : []),
    ...(desnivel != null && disciplina !== "natacion" ? ([["D+", `${Math.round(desnivel)} m`]] as Array<[string, string]>) : []),
    ...(a.average_heartrate ? ([["FC media", `${Math.round(a.average_heartrate)}`]] as Array<[string, string]>) : []),
    ...(a.average_watts ? ([["W medios", `${Math.round(a.average_watts)}`]] as Array<[string, string]>) : []),
    ...(a.weighted_average_watts ? ([["NP", `${Math.round(a.weighted_average_watts)}`]] as Array<[string, string]>) : []),
    ...(a.tss != null ? ([["TSS", `${Math.round(a.tss)}`]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          render={<Link href={`/athletes/${id}/analysis?vista=actividades`} />}
          aria-label={`Volver a ${athlete.first_name}`}
          title={`Volver a ${athlete.first_name}`}
          className={`-ml-1.5 shrink-0 ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
        >
          <ArrowLeft aria-hidden="true" />
          <TouchLabel>{athlete.first_name}</TouchLabel>
        </Button>
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-lg leading-tight font-semibold tracking-tight text-foreground">
            {a.name ?? sportLabel(a.sport_type)}
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            {athlete.first_name} {athlete.last_name} · {FECHA.format(dia)}
            {instante && <> · {HORA.format(new Date(instante))}</>} · {sportLabel(a.sport_type)}
            {a.trainer && <> · Interior</>} · {etiquetaOrigen(a)}
          </p>
        </div>
      </div>

      {resumen.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-px overflow-hidden rounded-md border border-border bg-border">
          {resumen.map(([k, v]) => (
            <div key={k} className="bg-background px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{k}</dt>
              <dd className="font-mono text-base tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <DetalleDelRecorrido datos={datos} disciplina={disciplina} />
    </div>
  );
}
