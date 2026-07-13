"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  Save,
  RefreshCw,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAthletePhysiology } from "@/app/(app)/athletes/[id]/physiology-actions";

export interface PhysiologyInitial {
  ftp_watts: number | null;
  threshold_hr: number | null;
  max_hr: number | null;
  threshold_pace_s_per_km: number | null;
  css_swim_s_per_100m: number | null;
}

function secondsToMmSs(s: number | null): string {
  if (s == null || !Number.isFinite(s)) return "";
  const m = Math.floor(s / 60);
  const sec = Math.round(s - m * 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function AthletePhysiologyCard({
  athleteId,
  initial,
}: {
  athleteId: string;
  initial: PhysiologyInitial;
}) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [recomputing, startRecompute] = useTransition();
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );

  const onSubmit = (formData: FormData) => {
    setMsg(null);
    startSave(async () => {
      const r = await saveAthletePhysiology(athleteId, formData);
      if (r.ok) {
        setMsg({
          kind: "ok",
          text: "Umbrales guardados. Recalcula el TSS para aplicar.",
        });
      } else {
        setMsg({ kind: "err", text: r.error });
      }
    });
  };

  const recompute = () => {
    setMsg(null);
    startRecompute(async () => {
      try {
        const r = await fetch(`/api/coach/recompute-tss/${athleteId}`, {
          method: "POST",
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error ?? "Error");
        setMsg({
          kind: "ok",
          text: `TSS recalculado: ${j.updated} actualizadas, ${j.unscored} sin base de cálculo.`,
        });
        router.refresh();
      } catch (e) {
        setMsg({
          kind: "err",
          text: e instanceof Error ? e.message : String(e),
        });
      }
    });
  };

  return (
    <form action={onSubmit} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          name="ftp_watts"
          label="FTP (W)"
          defaultValue={initial.ftp_watts != null ? String(initial.ftp_watts) : ""}
          placeholder="245"
          hint="Functional Threshold Power (ciclismo)"
        />
        <Field
          name="threshold_hr"
          label="FC umbral (lpm)"
          defaultValue={
            initial.threshold_hr != null ? String(initial.threshold_hr) : ""
          }
          placeholder="168"
          hint="LT2 / FC máx sostenible ~1h"
        />
        <Field
          name="max_hr"
          label="FC máxima (lpm)"
          defaultValue={initial.max_hr != null ? String(initial.max_hr) : ""}
          placeholder="188"
          hint="Pico observado en test máximo"
        />
        <Field
          name="threshold_pace"
          label="Ritmo umbral carrera"
          defaultValue={secondsToMmSs(initial.threshold_pace_s_per_km)}
          placeholder="mm:ss/km"
          hint="Ritmo sostenible ~1h"
        />
        <Field
          name="css_swim"
          label="CSS natación"
          defaultValue={secondsToMmSs(initial.css_swim_s_per_100m)}
          placeholder="mm:ss/100m"
          hint="Critical Swim Speed"
        />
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

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={recompute}
          disabled={recomputing}
        >
          <RefreshCw
            className={recomputing ? "size-4 animate-spin" : "size-4"}
            aria-hidden="true"
          />
          Recalcular TSS
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          <Save className="size-4" aria-hidden="true" />
          Guardar
        </Button>
      </div>
    </form>
  );
}

function Field({
  name,
  label,
  defaultValue,
  placeholder,
  hint,
}: {
  name: string;
  label: string;
  defaultValue: string;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`field-${name}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`field-${name}`}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
      />
      {hint && (
        <span className="text-[11px] text-muted-foreground">{hint}</span>
      )}
    </div>
  );
}
