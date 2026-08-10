"use client";

import * as React from "react";
import { Flame, Loader2, Snowflake, X } from "lucide-react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";

export interface WarmupCooldownOption {
  id: string;
  name: string;
  discipline_code: string;
  total_duration_estimate_s: number | null;
  /**
   * `preparation` | `activation` | `warmup` (legacy, pre-20260805190000) —
   * los tres comparten el hueco `default_warmup_session_id` del bloque, así que
   * la etiqueta es lo único que distingue los dos actos en la lista.
   */
  piece_kind?: string | null;
}

const PIECE_KIND_LABEL: Record<string, string> = {
  preparation: "Preparación",
  activation: "Activación",
};

interface BlockWarmupCooldownPickerProps {
  blockId: number;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  initialWarmupId: string | null;
  initialCooldownId: string | null;
  /** When true the block is canonical (owner_user_id IS NULL) — pickers are read-only. */
  readOnly?: boolean;
}

const NONE_VALUE = "__none__";

export function BlockWarmupCooldownPicker({
  blockId,
  warmupOptions,
  cooldownOptions,
  initialWarmupId,
  initialCooldownId,
  readOnly = false,
}: BlockWarmupCooldownPickerProps) {
  const [warmupId, setWarmupId] = React.useState<string | null>(initialWarmupId);
  const [cooldownId, setCooldownId] = React.useState<string | null>(initialCooldownId);
  const [saving, setSaving] = React.useState<"warmup" | "cooldown" | null>(null);

  async function handleWarmupChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    setWarmupId(next);
    setSaving("warmup");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_warmup_session_id: next,
      });
      if (!res.ok) toast.error(res.error);
    } finally {
      setSaving(null);
    }
  }

  async function handleCooldownChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    setCooldownId(next);
    setSaving("cooldown");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_cooldown_session_id: next,
      });
      if (!res.ok) toast.error(res.error);
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Warmup */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Flame className="size-3.5" aria-hidden="true" />
          Calentamiento por defecto
        </div>
        {warmupOptions.length === 0 ? (
          <p className="text-[12px] italic text-muted-foreground">
            No hay calentamientos en tu catálogo. Crea uno desde{" "}
            <a href="/library/new" className="underline underline-offset-2 hover:text-foreground">
              /library/new
            </a>
            .
          </p>
        ) : readOnly ? (
          <ReadOnlyField
            value={warmupOptions.find((o) => o.id === warmupId)?.name ?? null}
          />
        ) : (
          <div className="flex items-center gap-2">
            <Select
              value={warmupId ?? NONE_VALUE}
              onValueChange={(v) => { void handleWarmupChange(v ?? NONE_VALUE); }}
              disabled={saving !== null}
            >
              <SelectTrigger className="flex-1">
                {/* Sin children explícitos, <SelectValue> pinta el `value` CRUDO
                    (la sentinela "__none__", o el uuid del bloque) en el estado
                    cerrado. Mismo gotcha que en athlete-levels-editor.tsx. */}
                <SelectValue placeholder="Sin calentamiento">
                  {warmupId ? (
                    (warmupOptions.find((o) => o.id === warmupId)?.name ?? "Sin calentamiento")
                  ) : (
                    <span className="italic text-muted-foreground">Sin calentamiento</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>
                  <span className="italic text-muted-foreground">Sin calentamiento</span>
                </SelectItem>
                {warmupOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.piece_kind && PIECE_KIND_LABEL[o.piece_kind] ? (
                      <span className="mr-1.5 rounded border px-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {PIECE_KIND_LABEL[o.piece_kind]}
                      </span>
                    ) : null}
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
            ) : warmupId ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => handleWarmupChange(NONE_VALUE)}
                aria-label="Quitar calentamiento"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        )}
      </div>

      {/* Cooldown */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Snowflake className="size-3.5" aria-hidden="true" />
          Vuelta a la calma por defecto
        </div>
        {cooldownOptions.length === 0 ? (
          <p className="text-[12px] italic text-muted-foreground">
            No hay vueltas a la calma en tu catálogo. Crea una desde{" "}
            <a href="/library/new" className="underline underline-offset-2 hover:text-foreground">
              /library/new
            </a>
            .
          </p>
        ) : readOnly ? (
          <ReadOnlyField
            value={cooldownOptions.find((o) => o.id === cooldownId)?.name ?? null}
          />
        ) : (
          <div className="flex items-center gap-2">
            <Select
              value={cooldownId ?? NONE_VALUE}
              onValueChange={(v) => { void handleCooldownChange(v ?? NONE_VALUE); }}
              disabled={saving !== null}
            >
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Sin vuelta a la calma">
                  {cooldownId ? (
                    (cooldownOptions.find((o) => o.id === cooldownId)?.name ?? "Sin vuelta a la calma")
                  ) : (
                    <span className="italic text-muted-foreground">Sin vuelta a la calma</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>
                  <span className="italic text-muted-foreground">Sin vuelta a la calma</span>
                </SelectItem>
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
            ) : cooldownId ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => handleCooldownChange(NONE_VALUE)}
                aria-label="Quitar vuelta a la calma"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function ReadOnlyField({ value }: { value: string | null }) {
  return (
    <p className="text-sm text-foreground">
      {value ?? <span className="italic text-muted-foreground">—</span>}
    </p>
  );
}
