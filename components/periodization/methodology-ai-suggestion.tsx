"use client";

import * as React from "react";
import { Sparkles, ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { mensajeParaElCoach } from "@/lib/errores";
import type { MethodologyCode, MethodologyListItem } from "@/lib/methodologies/queries";
import type { MethodologySuggestion } from "@/app/api/ai/suggest-methodology/route";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface MethodologyAiSuggestionProps {
  athleteId: string;
  startDate: string;
  endDate: string;
  eventDistance: string | null;
  eventDate: string | null;
  eventName: string | null;
  /** Full methodology list so we can look up names from codes */
  methodologies: MethodologyListItem[];
  onApply: (methodologyCode: MethodologyCode) => void;
}

// ---------------------------------------------------------------------------
// Helper: resolve methodology name from code
// ---------------------------------------------------------------------------

function findMethodologyByCode(
  methodologies: MethodologyListItem[],
  code: string,
): MethodologyListItem | undefined {
  return methodologies.find((m) => m.code === code);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

type Status = "idle" | "loading" | "loaded" | "error";

export function MethodologyAiSuggestion({
  athleteId,
  startDate,
  endDate,
  eventDistance,
  eventDate,
  eventName,
  methodologies,
  onApply,
}: MethodologyAiSuggestionProps) {
  const [status, setStatus] = React.useState<Status>("idle");
  const [suggestion, setSuggestion] = React.useState<MethodologySuggestion | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string>("");
  const [alternativesOpen, setAlternativesOpen] = React.useState(false);

  const canSuggest =
    athleteId.length > 0 &&
    startDate.length > 0 &&
    endDate.length > 0 &&
    startDate <= endDate;

  async function fetchSuggestion() {
    if (!canSuggest) return;
    setStatus("loading");
    setErrorMsg("");
    setSuggestion(null);
    setAlternativesOpen(false);
    try {
      const res = await fetch("/api/ai/suggest-methodology", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          athlete_id: athleteId,
          start_date: startDate,
          end_date: endDate,
          event_type: eventDistance ?? null,
          event_date: eventDate ?? null,
          target_event: eventName ?? null,
        }),
      });
      if (!res.ok) {
        // El cuerpo de un fallo viene de dos formas: texto plano cuando no pasa
        // la validación, y `{ error, message }` cuando falla la IA. Antes se
        // pintaba crudo lo que llegara, así que el JSON del segundo caso
        // acababa en pantalla — justo lo que se ha quitado de en medio.
        const crudo = await res.text();
        let aviso = crudo;
        try {
          const cuerpo = JSON.parse(crudo) as { message?: unknown };
          if (typeof cuerpo?.message === "string" && cuerpo.message) {
            aviso = cuerpo.message;
          }
        } catch {
          // No era JSON: el texto plano YA es la frase para el entrenador.
        }
        // Se pinta directamente, sin volver a pasar por la puerta: el texto ya
        // salió de ella en el servidor y traducir dos veces lo degradaría.
        setErrorMsg(aviso || "No he podido sugerirte una metodología. Vuelve a intentarlo.");
        setStatus("error");
        return;
      }
      const data = (await res.json()) as MethodologySuggestion;
      setSuggestion(data);
      setStatus("loaded");
    } catch (err) {
      // Aquí solo caen los fallos del propio navegador (se cayó la red a mitad,
      // la respuesta no era el JSON prometido): esos sí vienen en inglés y los
      // traduce la puerta.
      setErrorMsg(mensajeParaElCoach(err, "No he podido sugerirte una metodología"));
      setStatus("error");
    }
  }

  // ---- Idle / button ----
  if (status === "idle") {
    return (
      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit gap-1.5"
          disabled={!canSuggest}
          onClick={fetchSuggestion}
          title={
            canSuggest
              ? "Sugerir metodología con IA"
              : "Rellena atleta y fechas para sugerir"
          }
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          Sugerir metodología con IA
        </Button>
        {!canSuggest && (
          <p className="text-xs text-muted-foreground">
            Rellena atleta y fechas para habilitar la sugerencia.
          </p>
        )}
      </div>
    );
  }

  // ---- Loading ----
  if (status === "loading") {
    return (
      <Card size="sm" className="border-brand/30 bg-brand/5">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 animate-pulse text-brand" aria-hidden="true" />
            <Skeleton className="h-4 w-40" />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </CardContent>
      </Card>
    );
  }

  // ---- Error ----
  if (status === "error") {
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-xs text-destructive">{errorMsg}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={fetchSuggestion}
        >
          Reintentar
        </Button>
      </div>
    );
  }

  // ---- Loaded ----
  if (!suggestion) return null;

  const primaryMethod = findMethodologyByCode(
    methodologies,
    suggestion.primary.methodology_code,
  );
  const primaryName = primaryMethod?.name ?? suggestion.primary.methodology_code;

  return (
    <Card size="sm" className="border-brand/40 ring-brand/20">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand shrink-0" aria-hidden="true" />
            <CardTitle className="text-sm">Sugerencia de IA</CardTitle>
          </div>
          <Badge variant="default" className="shrink-0">
            Recomendado
          </Badge>
        </div>
        <CardDescription className="font-semibold text-foreground mt-0.5">
          {primaryName}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground leading-relaxed">
          {suggestion.primary.rationale}
        </p>
        {suggestion.primary.weekly_hours_estimate > 0 && (
          <p className="text-xs text-muted-foreground">
            Carga estimada:{" "}
            <span className="font-medium text-foreground">
              ~{suggestion.primary.weekly_hours_estimate}h/semana
            </span>
          </p>
        )}
        <Button
          type="button"
          size="sm"
          className="w-fit"
          onClick={() => onApply(suggestion.primary.methodology_code)}
        >
          Aplicar esta metodología
        </Button>

        {/* Alternatives */}
        {suggestion.alternatives.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-border pt-2">
            <button
              type="button"
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setAlternativesOpen((o) => !o)}
            >
              {alternativesOpen ? (
                <ChevronUp className="size-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3" aria-hidden="true" />
              )}
              {alternativesOpen ? "Ocultar alternativas" : "Ver alternativas"}
            </button>
            {alternativesOpen && (
              <div className="flex flex-col gap-2">
                {suggestion.alternatives.map((alt) => {
                  const altMethod = findMethodologyByCode(
                    methodologies,
                    alt.methodology_code,
                  );
                  const altName = altMethod?.name ?? alt.methodology_code;
                  return (
                    <div
                      key={alt.methodology_code}
                      className="flex items-start justify-between gap-3 rounded-md border border-border bg-muted/30 px-3 py-2"
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-medium text-foreground">
                          {altName}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {alt.rationale}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0 text-xs h-7 px-2"
                        onClick={() => onApply(alt.methodology_code)}
                      >
                        Aplicar
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Retry */}
        <button
          type="button"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
          onClick={fetchSuggestion}
        >
          <Sparkles className="size-3" aria-hidden="true" />
          Nueva sugerencia
        </button>
      </CardContent>
    </Card>
  );
}
