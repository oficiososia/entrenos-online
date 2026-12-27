"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { ActivityLite } from "@/lib/carga/coach-queries";
import { etiquetaOrigen } from "@/lib/actividades/fusion";
import { sportLabel, sportToDiscipline } from "@/lib/actividades/discipline";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { formatNumber } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import { VerdictBadge } from "./verdict-badge";
import {
  computeVerdict,
  type Verdict,
} from "@/lib/actividades/match";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

export interface ActivitiesTableProps {
  athleteId: string;
  activities: ActivityLite[];
  assignmentsById: Record<
    string,
    { title: string; scheduled_date: string }
  >;
  /** Verdicts pre-computed on server for each activity that has a match. */
  verdicts: Record<string, Verdict | null>;
}

function formatHm(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "—";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs - h * 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

function formatKm(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  return `${formatNumber(meters / 1000, 1)} km`;
}

export function ActivitiesTable(props: ActivitiesTableProps) {
  const { athleteId, activities, assignmentsById, verdicts } = props;
  const router = useRouter();
  const [repairing, startRepair] = useTransition();
  const [recomputing, startRecompute] = useTransition();
  const [msg, setMsg] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  const handleRepair = () => {
    setMsg(null);
    startRepair(async () => {
      try {
        const r = await fetch(`/api/coach/repair/${athleteId}`, {
          method: "POST",
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error ?? "El servidor no ha dicho qué ha fallado.");
        setMsg({
          kind: "ok",
          text: `Re-emparejadas ${j.repaired} actividades (${j.failed} fallidas).`,
        });
        router.refresh();
      } catch (e) {
        setMsg({
          kind: "err",
          text: mensajeParaElCoach(e, "No he podido volver a emparejar las actividades"),
        });
      }
    });
  };

  const handleRecompute = () => {
    setMsg(null);
    startRecompute(async () => {
      try {
        const r = await fetch(`/api/coach/recompute-tss/${athleteId}`, {
          method: "POST",
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error ?? "El servidor no ha dicho qué ha fallado.");
        setMsg({
          kind: "ok",
          text: `TSS recalculado: ${j.updated} actualizadas, ${j.unscored} sin base.`,
        });
        router.refresh();
      } catch (e) {
        setMsg({
          kind: "err",
          text: mensajeParaElCoach(e, "No he podido recalcular el TSS de este atleta"),
        });
      }
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRecompute}
          disabled={recomputing}
        >
          <RefreshCw
            className={recomputing ? "size-4 animate-spin" : "size-4"}
            aria-hidden="true"
          />
          Recalcular TSS
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRepair}
          disabled={repairing}
        >
          <RefreshCw
            className={repairing ? "size-4 animate-spin" : "size-4"}
            aria-hidden="true"
          />
          Re-empareja todo
        </Button>
      </div>

      {msg && (
        <div
          className={
            "flex items-center gap-2 rounded-md border px-3 py-2 text-sm " +
            (msg.kind === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
              : "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300")
          }
        >
          {msg.kind === "ok" ? (
            <CheckCircle2 className="size-4" aria-hidden="true" />
          ) : (
            <AlertCircle className="size-4" aria-hidden="true" />
          )}
          {msg.text}
        </div>
      )}

      <div className="rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Deporte</TableHead>
              <TableHead className="text-right">Distancia</TableHead>
              <TableHead className="text-right">Tiempo</TableHead>
              <TableHead className="text-right">TSS</TableHead>
              <TableHead>Entreno emparejado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {activities.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-6 text-center text-sm text-muted-foreground"
                >
                  Sin actividades sincronizadas todavía.
                </TableCell>
              </TableRow>
            )}
            {activities.map((a) => {
              const linked = a.matched_assignment_id
                ? assignmentsById[a.matched_assignment_id]
                : null;
              const verdict = verdicts[a.id] ?? null;
              return (
                <TableRow key={a.id}>
                  {/* Solo la fecha, nunca la hora: una sesión de TrainingPeaks
                      (`a.sin_hora`) tiene día y no hora, y esta tabla no pinta
                      ninguna. Si algún día se pinta, ahí hay que respetar `sin_hora`. */}
                  {/* La fecha abre el detalle de la actividad (mapa, parciales, clima…). */}
                  <TableCell className="font-mono text-xs tabular-nums">
                    <Link
                      href={`/athletes/${athleteId}/actividades/${a.id}`}
                      className="inline-flex min-h-11 items-center text-foreground underline-offset-2 hover:underline"
                    >
                      {formatShortDate(a.start_date_local.slice(0, 10))}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2 text-sm">
                      {(() => {
                        // Chip de disciplina (barrido de estilo, 21-dic-2026):
                        // el color dice el deporte; la fuerza y lo demás, gris.
                        const disciplina = sportToDiscipline(a.sport_type);
                        return disciplina ? (
                          <DisciplineBadge code={disciplina} size="sm" label={sportLabel(a.sport_type)} />
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            {sportLabel(a.sport_type)}
                          </span>
                        );
                      })()}
                      {/* Sin sesión, `manual_pair` es «descasada a mano»: ahí no va el sello. */}
                      {a.manual_pair && a.matched_assignment_id && (
                        <Badge variant="secondary" className="text-[10px]">
                          manual
                        </Badge>
                      )}
                      <span
                        className="text-[10px] text-muted-foreground"
                        title={`Llega por ${etiquetaOrigen(a)}`}
                      >
                        {etiquetaOrigen(a)}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-sm">
                    {formatKm(a.distance_m)}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-sm">
                    {formatHm(a.moving_time_s)}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-sm">
                    {a.tss != null ? a.tss.toFixed(0) : "—"}
                  </TableCell>
                  <TableCell>
                    {linked ? (
                      <span className="flex items-center gap-2">
                        <span className="text-sm text-foreground">
                          {linked.title}
                        </span>
                        {verdict && <VerdictBadge verdict={verdict} />}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Sin emparejar
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// Re-export for server caller's typing convenience.
export type { ActivityLite } from "@/lib/carga/coach-queries";
export { computeVerdict };
