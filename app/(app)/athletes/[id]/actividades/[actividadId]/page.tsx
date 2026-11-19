/**
 * EL DETALLE DE UNA ACTIVIDAD de un atleta, para su entrenador: el MAPA lo
 * primero tras la cabecera (como intervals.icu; sin GPS no sale ni deja hueco),
 * luego el resumen y lo reconstruido de la serie del reloj (altitud, parciales,
 * vueltas, largos, mejores marcas y clima; `lib/actividades/detalle-queries.ts`).
 * Si es una salida de bici o carrera con su recorrido guardado: «Crear
 * segmento» bajo el mapa y, antes del detalle, por qué segmentos pasó y las
 * subidas de su perfil (`lib/segmentos/del-entrenador-queries.ts`; solo lee).
 * Cuelga de la pestaña «Actividades» de la ficha (la cabecera del atleta y las
 * pestañas son de `../../layout.tsx`, con «Actividades» marcada); se llega
 * desde su tabla (`ActivitiesTable`) y se vuelve a ella.
 *
 * El id es el canónico (`i…` de intervals.icu o `tp-…` de TrainingPeaks); si
 * se pide el de TrainingPeaks de una sesión que también está en intervals.icu,
 * se redirige al canónico. Un id de otro atleta (o ajeno: la RLS) es 404.
 */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Flag } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerActividad } from "@/lib/actividades/leer";
import { esIdIntervals, esIdTp, etiquetaOrigen } from "@/lib/actividades/fusion";
import { sportLabel, sportToDiscipline } from "@/lib/actividades/discipline";
import { leerDetalleCompleto } from "@/lib/actividades/detalle-queries";
import { leerSegmentosDeLaActividad } from "@/lib/segmentos/del-entrenador-queries";
import { formatNumber, formatReloj } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { DetalleDelRecorrido } from "@/components/actividades/detalle-del-recorrido";
import { MapaDelRecorrido } from "@/components/actividades/mapa-del-recorrido";
import { SegmentosDeLaActividad } from "@/components/segmentos/segmentos-de-la-actividad";

const FECHA = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const HORA = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });

export default async function DetalleDeActividadPage({ params }: { params: Promise<{ id: string; actividadId: string }> }) {
  await requireCoachPage();
  const { id, actividadId } = await params;
  if (!esIdIntervals(actividadId) && !esIdTp(actividadId)) notFound();

  const supabase = await createClient();
  const lectura = await leerActividad(supabase, actividadId, { completa: true, detalle: ["streams", "laps"] });
  if (!lectura.ok) throw new Error("No hemos podido cargar esta actividad.");
  const a = lectura.actividad;
  if (!a || a.athlete_id !== id) notFound();
  if (a.id !== actividadId) redirect(`/athletes/${id}/actividades/${a.id}`);

  // Los segmentos, solo de una salida de intervals.icu (las de TrainingPeaks aún no tienen traza con tiempo).
  const [datos, segmentos] = await Promise.all([
    leerDetalleCompleto(supabase, a),
    a.intervals_id ? leerSegmentosDeLaActividad(id, a.intervals_id, a.sport_type, a.trainer) : null,
  ]);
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
  const traza = datos.detalle?.traza ?? null;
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
    <div className="flex w-full flex-col gap-6 pt-1">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          render={<Link href={`/athletes/${id}/actividades`} />}
          aria-label="Volver a sus actividades"
          title="Volver a sus actividades"
          className={`-ml-1.5 shrink-0 ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
        >
          <ArrowLeft aria-hidden="true" />
          <TouchLabel>Actividades</TouchLabel>
        </Button>
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-base leading-tight font-semibold tracking-tight text-foreground">
            {a.name ?? sportLabel(a.sport_type)}
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {FECHA.format(dia)}
            {instante && <> · {HORA.format(new Date(instante))}</>} · {sportLabel(a.sport_type)}
            {a.trainer && <> · Interior</>} · {etiquetaOrigen(a)}
          </p>
        </div>
      </div>

      {/* EL MAPA — lo primero tras la cabecera, antes de las cifras. */}
      {traza && <MapaDelRecorrido traza={traza} disciplina={disciplina} />}
      {segmentos && (
        <div className="-mt-3">
          <Button variant="outline" render={<Link href={`/athletes/segmentos/nuevo?atleta=${id}&actividad=${encodeURIComponent(a.intervals_id ?? a.id)}`} />} className="min-h-11 px-3 text-sm">
            <Flag aria-hidden="true" />
            Crear segmento
          </Button>
        </div>
      )}

      {resumen.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-px overflow-hidden rounded-md border border-border bg-border">
          {resumen.map(([k, v]) => (
            <div key={k} className="bg-background px-3 py-2">
              <dt className="text-[11px] font-medium text-muted-foreground">{k}</dt>
              <dd className="font-mono text-base tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {segmentos && <SegmentosDeLaActividad athleteId={id} actividadId={a.intervals_id ?? a.id} datos={segmentos} />}

      <DetalleDelRecorrido datos={datos} disciplina={disciplina} />
    </div>
  );
}
