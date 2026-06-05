"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Shown when `activeMethodology` is null — prompts the coach to assign one. */
export function MethodologyMissingCard({
  onAssignClick,
}: {
  onAssignClick: () => void;
}) {
  return (
    <Card className={cn("border-2 border-dashed border-muted-foreground/20")}>
      <CardContent className="flex flex-col items-center gap-3 py-6 text-center sm:flex-row sm:text-left">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
          <Sparkles className="size-5 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-sm font-medium text-foreground">
            Esta periodización no tiene metodología asignada
          </p>
          <p className="text-xs text-muted-foreground">
            Asígnala para ver el cumplimiento de zonas y poder generar semanas con IA
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          onClick={onAssignClick}
        >
          Asignar metodología
        </Button>
      </CardContent>
    </Card>
  );
}

/** Shown when `activeMethodology` is set — subtle badge with change link. */
export function MethodologyActiveBadge({
  name,
  onChangeClick,
}: {
  name: string;
  onChangeClick: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
        <Sparkles className="size-3 shrink-0" aria-hidden="true" />
        <span>
          Metodología:{" "}
          <span className="font-medium text-foreground">{name}</span>
        </span>
      </span>
      <button
        type="button"
        onClick={onChangeClick}
        className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      >
        Cambiar
      </button>
    </div>
  );
}
