"use client";

import * as React from "react";
import { Flame, Loader2, Snowflake, X } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { updateAssignment } from "@/app/(app)/periodization/actions";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import { resolveWarmupCooldown } from "@/lib/library/warmup-cooldown-resolver";

export type { WarmupCooldownOption };

interface AssignmentWarmupCooldownOverrideProps {
  assignmentId: string;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  /** Current override IDs on the assignment row. */
  overrideWarmupId: string | null;
  overrideCooldownId: string | null;
  /** Block-level defaults (from workout_blocks). May be null if no workout is assigned. */
  blockDefaultWarmupId?: string | null;
  blockDefaultCooldownId?: string | null;
}

const NONE_VALUE = "__none__";

export function AssignmentWarmupCooldownOverride({
  assignmentId,
  warmupOptions,
  cooldownOptions,
  overrideWarmupId,
  overrideCooldownId,
  blockDefaultWarmupId,
  blockDefaultCooldownId,
}: AssignmentWarmupCooldownOverrideProps) {
  const router = useRouter();
  const [overrideWu, setOverrideWu] = React.useState<string | null>(overrideWarmupId);
  const [overrideCd, setOverrideCd] = React.useState<string | null>(overrideCooldownId);
  const [saving, setSaving] = React.useState<"warmup" | "cooldown" | null>(null);

  const resolved = resolveWarmupCooldown(overrideWu, overrideCd, blockDefaultWarmupId, blockDefaultCooldownId);

  const effectiveWarmupName = (() => {
    if (resolved.warmup_session_id == null) return null;
    return warmupOptions.find((o) => o.id === resolved.warmup_session_id)?.name ?? null;
  })();
  const effectiveCooldownName = (() => {
    if (resolved.cooldown_session_id == null) return null;
    return cooldownOptions.find((o) => o.id === resolved.cooldown_session_id)?.name ?? null;
  })();

  async function handleWarmupChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    setOverrideWu(next);
    setSaving("warmup");
    try {
      const res = await updateAssignment(assignmentId, {
        override_warmup_session_id: next,
      });
      if (!res.ok) {
        toast.error(res.error);
        setOverrideWu(overrideWarmupId);
      } else {
        router.refresh();
      }
    } finally {
      setSaving(null);
    }
  }

  async function handleCooldownChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    setOverrideCd(next);
    setSaving("cooldown");
    try {
      const res = await updateAssignment(assignmentId, {
        override_cooldown_session_id: next,
      });
      if (!res.ok) {
        toast.error(res.error);
        setOverrideCd(overrideCooldownId);
      } else {
        router.refresh();
      }
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Calentamiento y vuelta a la calma
      </h3>

      {/* Warmup */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Flame className="size-3" aria-hidden="true" />
          <span>Calentamiento</span>
          {resolved.warmup_source === "block_default" && (
            <span className="ml-auto rounded bg-muted px-1 py-0.5 text-[10px]">herencia bloque</span>
          )}
          {resolved.warmup_source === "override" && (
            <span className="ml-auto rounded bg-accent/20 px-1 py-0.5 text-[10px] text-accent">override</span>
          )}
        </div>
        {warmupOptions.length === 0 ? (
          <p className="text-[11px] italic text-muted-foreground">
            Sin calentamientos en el catálogo.
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <Select
              value={overrideWu ?? (blockDefaultWarmupId ? "inherit" : NONE_VALUE)}
              onValueChange={(v) => {
                const val = v ?? NONE_VALUE;
                if (val === "inherit") {
                  void handleWarmupChange(NONE_VALUE);
                } else {
                  void handleWarmupChange(val);
                }
              }}
              disabled={saving !== null}
            >
              <SelectTrigger className="flex-1 text-xs">
                <SelectValue>
                  {overrideWu
                    ? (warmupOptions.find((o) => o.id === overrideWu)?.name ?? overrideWu)
                    : blockDefaultWarmupId
                      ? <span className="text-muted-foreground">{effectiveWarmupName ?? "Herencia del bloque"}</span>
                      : <span className="italic text-muted-foreground">Sin calentamiento</span>
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>
                  <span className="italic text-muted-foreground">Sin calentamiento</span>
                </SelectItem>
                {blockDefaultWarmupId && (
                  <SelectItem value="inherit">
                    <span className="text-muted-foreground">
                      Herencia del bloque
                      {effectiveWarmupName ? ` — ${effectiveWarmupName}` : ""}
                    </span>
                  </SelectItem>
                )}
                {warmupOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                    {o.total_duration_estimate_s != null ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {saving === "warmup" ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : overrideWu ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => void handleWarmupChange(NONE_VALUE)}
                aria-label="Quitar override calentamiento"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        )}
      </div>

      {/* Cooldown */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Snowflake className="size-3" aria-hidden="true" />
          <span>Vuelta a la calma</span>
          {resolved.cooldown_source === "block_default" && (
            <span className="ml-auto rounded bg-muted px-1 py-0.5 text-[10px]">herencia bloque</span>
          )}
          {resolved.cooldown_source === "override" && (
            <span className="ml-auto rounded bg-accent/20 px-1 py-0.5 text-[10px] text-accent">override</span>
          )}
        </div>
        {cooldownOptions.length === 0 ? (
          <p className="text-[11px] italic text-muted-foreground">
            Sin vueltas a la calma en el catálogo.
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <Select
              value={overrideCd ?? (blockDefaultCooldownId ? "inherit" : NONE_VALUE)}
              onValueChange={(v) => {
                const val = v ?? NONE_VALUE;
                if (val === "inherit") {
                  void handleCooldownChange(NONE_VALUE);
                } else {
                  void handleCooldownChange(val);
                }
              }}
              disabled={saving !== null}
            >
              <SelectTrigger className="flex-1 text-xs">
                <SelectValue>
                  {overrideCd
                    ? (cooldownOptions.find((o) => o.id === overrideCd)?.name ?? overrideCd)
                    : blockDefaultCooldownId
                      ? <span className="text-muted-foreground">{effectiveCooldownName ?? "Herencia del bloque"}</span>
                      : <span className="italic text-muted-foreground">Sin vuelta a la calma</span>
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>
                  <span className="italic text-muted-foreground">Sin vuelta a la calma</span>
                </SelectItem>
                {blockDefaultCooldownId && (
                  <SelectItem value="inherit">
                    <span className="text-muted-foreground">
                      Herencia del bloque
                      {effectiveCooldownName ? ` — ${effectiveCooldownName}` : ""}
                    </span>
                  </SelectItem>
                )}
                {cooldownOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                    {o.total_duration_estimate_s != null ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {saving === "cooldown" ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : overrideCd ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => void handleCooldownChange(NONE_VALUE)}
                aria-label="Quitar override vuelta a la calma"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
