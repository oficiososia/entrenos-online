"use client";

/**
 * "Pulir con experto" — botón que llama a `reviewWorkoutWithExpert` (server
 * action, NO persiste) y muestra el `ExpertReviewResult` en un diálogo:
 * veredicto + scores del rubric + issues (con rationale/citas) + preview de la
 * `proposedSession` cuando la hay, con Aceptar/Rechazar.
 *
 * Contrato (spec docs/specs/entrenador-experto-pulido/spec.md §4, Modo B):
 * - Rechazar: descarta el estado local, sin efectos.
 * - Aceptar: reusa el flujo de guardado YA EXISTENTE de la card, exactamente
 *   el mismo que usa "Aplicar variación" en el chat del copiloto
 *   (`applySwimVariation` de `app/(app)/library/swim-catalog-actions.ts`,
 *   mode="replace" — pisa el workout de origen con la estructura/descr.
 *   propuestas). Esta acción NO inventa una ruta de persistencia nueva.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Loader2,
  Check,
  X,
  ChevronDown,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { reviewWorkoutWithExpert } from "@/app/(app)/library/expert-review-action";
import { applySwimVariation } from "@/app/(app)/library/swim-catalog-actions";
import type { ExpertReviewResult } from "@/lib/ai/swim/expert-review";
import { citationHref } from "@/lib/knowledge/citation";

type Phase = "idle" | "reviewing" | "result" | "accepting" | "accepted";

const DIMENSION_LABEL: Record<string, string> = {
  coherencia: "Coherencia",
  progresion_intensidad: "Progresión de intensidad",
  ataca_objetivo: "Ataca el objetivo",
  variedad: "Variedad",
  realismo: "Realismo",
};

const SEVERITY_LABEL: Record<string, string> = {
  P0: "Bloqueante",
  P1: "Importante",
  P2: "Detalle",
};

function severityBadgeVariant(sev: string): "destructive" | "secondary" | "outline" {
  if (sev === "P0") return "destructive";
  if (sev === "P1") return "secondary";
  return "outline";
}

function VerdictHeader({ result }: { result: ExpertReviewResult }) {
  if (result.verdict === "blocked") {
    return (
      <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2">
        <ShieldAlert aria-hidden className="size-4 shrink-0 text-destructive" />
        <span className="text-sm font-medium text-destructive">
          Bloqueado: la estructura tiene errores que corregir antes de puntuar.
        </span>
      </div>
    );
  }
  if (result.verdict === "ok") {
    return (
      <div className="flex items-center gap-2 rounded-md border border-discipline-natacion/30 bg-discipline-natacion/10 px-3 py-2">
        <ShieldCheck aria-hidden className="size-4 shrink-0 text-discipline-natacion" />
        <span className="text-sm font-medium text-discipline-natacion">
          Sin problemas — puntuación media {result.overall.toFixed(1)}/10.
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2">
      <AlertTriangle aria-hidden className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span className="text-sm font-medium text-amber-700 dark:text-amber-400">
        Mejorable — puntuación media {result.overall.toFixed(1)}/10.
      </span>
    </div>
  );
}

function ScoresGrid({ scores }: { scores: ExpertReviewResult["scores"] }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
      {Object.entries(scores).map(([dim, score]) => (
        <div
          key={dim}
          className="flex flex-col gap-0.5 rounded border border-border/60 bg-muted/40 px-2 py-1.5"
        >
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {DIMENSION_LABEL[dim] ?? dim}
          </span>
          <span className="font-mono text-sm tabular-nums text-foreground">
            {score.toFixed(1)}
            <span className="text-[10px] text-muted-foreground">/10</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function IssuesList({ issues }: { issues: ExpertReviewResult["issues"] }) {
  if (issues.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {issues.map((issue) => (
        <div key={issue.id} className="rounded-md border border-border/60 bg-muted/30 p-2.5">
          <div className="mb-1 flex items-center gap-1.5">
            <Badge variant={severityBadgeVariant(issue.severity)}>
              {SEVERITY_LABEL[issue.severity] ?? issue.severity}
            </Badge>
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {DIMENSION_LABEL[issue.dimension] ?? issue.dimension}
            </span>
          </div>
          <p className="text-xs font-medium text-foreground">{issue.message}</p>
          <p className="mt-1 text-[11px] italic text-muted-foreground">{issue.rationale}</p>
          {issue.citations && issue.citations.length > 0 ? (
            <ul className="mt-1.5 flex flex-col gap-0.5">
              {issue.citations.map((c, i) => (
                <li key={i} className="text-[10px] text-muted-foreground">
                  <a
                    href={citationHref(c)}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    {c.documentTitle ?? c.heading ?? "Fuente"}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function ProposedSessionPreview({
  proposedSession,
}: {
  proposedSession: NonNullable<ExpertReviewResult["proposedSession"]>;
}) {
  const proposedText = React.useMemo(
    () => stringifyStructure(proposedSession.structure, "natacion"),
    [proposedSession.structure],
  );
  return (
    <details className="group/preview rounded-md border border-border/60 bg-muted/40" open>
      <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-foreground">
        <ChevronDown
          aria-hidden
          className="size-3 transition-transform group-open/preview:rotate-180"
        />
        Propuesta pulida ({proposedSession.total_volume_m} m)
      </summary>
      <div className="px-2.5 pb-2.5">
        <p className="whitespace-pre-wrap break-words rounded border border-border/60 bg-card px-2 py-1.5 font-mono text-[12px] leading-snug text-foreground">
          {proposedText}
        </p>
        <p className="mt-1.5 text-[11px] italic text-muted-foreground">
          {proposedSession.rationale}
        </p>
      </div>
    </details>
  );
}

export function ExpertReviewButton({ workoutId }: { workoutId: number }) {
  const router = useRouter();
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [result, setResult] = React.useState<ExpertReviewResult | null>(null);
  // Hash del contenido del entreno capturado AL REVISAR. Se devuelve al aplicar
  // para detectar ediciones concurrentes (P1-8, propone-no-pisa).
  const [baseHash, setBaseHash] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  const handleReview = async () => {
    setPhase("reviewing");
    setOpen(true);
    try {
      const res = await reviewWorkoutWithExpert(workoutId);
      if (res.ok && res.data) {
        setResult(res.data.review);
        setBaseHash(res.data.baseHash);
        setPhase("result");
      } else {
        setPhase("idle");
        setOpen(false);
        toast.error(res.ok ? "No se ha podido revisar el entreno." : res.error);
      }
    } catch {
      setPhase("idle");
      setOpen(false);
      toast.error("No se ha podido revisar el entreno. Inténtalo de nuevo.");
    }
  };

  const handleReject = () => {
    setOpen(false);
    setResult(null);
    setBaseHash(null);
    setPhase("idle");
  };

  const handleAccept = async () => {
    if (!result?.proposedSession) return;
    setPhase("accepting");
    try {
      const proposedText = stringifyStructure(result.proposedSession.structure, "natacion");
      const res = await applySwimVariation({
        targetWorkoutId: workoutId,
        mode: "replace",
        structure: result.proposedSession.structure,
        description: proposedText,
        // Re-verifica que el entreno no cambió desde que se revisó (P1-8).
        expectedBaseHash: baseHash ?? undefined,
      });
      if (res.ok) {
        setPhase("accepted");
        toast.success("Entreno pulido y guardado.");
        setOpen(false);
        setResult(null);
        setBaseHash(null);
        setPhase("idle");
        // Sin esto el entreno se guardaba y la escalera de detrás seguía
        // enseñando la notación VIEJA: el coach leía «guardado» sobre una
        // pantalla que le decía lo contrario.
        router.refresh();
      } else {
        setPhase("result");
        toast.error(res.error);
      }
    } catch {
      setPhase("result");
      toast.error("No se ha podido guardar la propuesta. Inténtalo de nuevo.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleReject();
        else setOpen(next);
      }}
    >
      <Button
        size="sm"
        variant="outline"
        onClick={handleReview}
        disabled={phase === "reviewing" || phase === "accepting"}
      >
        {phase === "reviewing" ? (
          <Loader2 aria-hidden className="animate-spin" />
        ) : (
          <Sparkles aria-hidden />
        )}
        Pulir con experto
      </Button>

      <DialogContent className="max-w-lg sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Revisión del entrenador experto</DialogTitle>
          <DialogDescription>
            Revisión con el mismo rubric del juez del proyecto. Es una propuesta: no se
            guarda nada hasta que la aceptes.
          </DialogDescription>
        </DialogHeader>

        {phase === "reviewing" || !result ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Revisando la sesión…
          </div>
        ) : (
          <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto">
            <VerdictHeader result={result} />
            {result.verdict !== "blocked" ? <ScoresGrid scores={result.scores} /> : null}
            <p className="text-xs text-muted-foreground">{result.summary}</p>
            <IssuesList issues={result.issues} />
            {result.proposedSession ? (
              <ProposedSessionPreview proposedSession={result.proposedSession} />
            ) : null}
          </div>
        )}

        {phase === "result" ? (
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleReject}>
              <X aria-hidden />
              Rechazar
            </Button>
            {result?.proposedSession ? (
              <Button type="button" onClick={handleAccept}>
                <Check aria-hidden />
                Aceptar y guardar
              </Button>
            ) : null}
          </DialogFooter>
        ) : phase === "accepting" ? (
          <DialogFooter>
            <Button type="button" disabled>
              <Loader2 aria-hidden className="animate-spin" />
              Guardando…
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
