"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { saveCoachNotes } from "@/app/(app)/athletes/[id]/coach-notes-actions";

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant="outline" disabled={pending}>
      {pending ? "Guardando..." : "Guardar notas"}
    </Button>
  );
}

interface CoachNotesCardProps {
  athleteId: string;
  initialNotes: string | null;
}

export function CoachNotesCard({ athleteId, initialNotes }: CoachNotesCardProps) {
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleAction(formData: FormData) {
    setError(null);
    setSaved(false);
    const notes = (formData.get("notes") as string) ?? "";
    const result = await saveCoachNotes(athleteId, notes);
    if (result.ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } else {
      setError(result.error);
    }
  }

  return (
    <form action={handleAction} className="flex flex-col gap-3">
      <Textarea
        name="notes"
        defaultValue={initialNotes ?? ""}
        placeholder="Apuntes sobre lesiones, objetivos personales, notas de la última sesión..."
        className="min-h-[100px] resize-y text-sm"
        aria-label="Notas del coach (privadas)"
      />
      <div className="flex items-center gap-3">
        <SaveButton />
        {saved && (
          <span className="text-xs text-muted-foreground">Guardado.</span>
        )}
        {error && (
          <span className="text-xs text-destructive">{error}</span>
        )}
      </div>
    </form>
  );
}
