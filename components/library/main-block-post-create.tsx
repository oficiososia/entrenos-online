"use client";

/**
 * MainBlockPostCreate — lo que aparece EN LA MISMA PANTALLA justo después de
 * crear un bloque principal, sin navegar a otra ruta.
 *
 * Cablea las dos piezas que el coach pidió explícitamente que vivieran aquí:
 *   - Calentamiento / vuelta a la calma → reutiliza `BlockWarmupCooldownPicker`
 *     TAL CUAL (elegir de los que ya existen), más un "+ Nuevo" inline que
 *     crea la pieza sin salir (vía la `createPiece` YA existente, sin tocar).
 *   - Propagar a los 10 niveles → reutiliza el diálogo YA construido
 *     `AdaptToLevelsDialog` TAL CUAL (trae el aviso de borrado integrado,
 *     `previewPropagationDeletions` — no se reimplementa nada de eso aquí).
 */

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, ExternalLink, Flame, Loader2, Plus, Snowflake } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { NotationInput, type NotationDisciplineCode } from "@/components/library/notation-input";
import {
  BlockWarmupCooldownPicker,
  type WarmupCooldownOption,
} from "@/components/library/block-warmup-cooldown-picker";
import { AdaptToLevelsDialog } from "@/components/library/adapt-to-levels-dialog";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";
import { createPiece } from "@/app/(app)/library/new-piece-actions";
import type { MainBlockCreatedInfo } from "@/components/library/main-block-editor";

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

interface MainBlockPostCreateProps {
  info: MainBlockCreatedInfo;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  onCreateAnother: () => void;
}

function isZoneCode(v: string): v is ZoneCode {
  return ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(v);
}

/* -------------------------------------------------------------------------- */
/* MainBlockPostCreate                                                        */
/* -------------------------------------------------------------------------- */

export function MainBlockPostCreate({
  info,
  warmupOptions,
  cooldownOptions,
  onCreateAnother,
}: MainBlockPostCreateProps) {
  const [warmupOpts, setWarmupOpts] = React.useState(warmupOptions);
  const [cooldownOpts, setCooldownOpts] = React.useState(cooldownOptions);
  const [warmupId, setWarmupId] = React.useState<string | null>(null);
  const [cooldownId, setCooldownId] = React.useState<string | null>(null);
  // Fuerza el remount de BlockWarmupCooldownPicker cuando una pieza recién
  // creada cambia el "initial*Id" desde fuera de su propio Select — el picker
  // mantiene su selección en estado interno, así que sin esto no se enteraría.
  const [pickerVersion, setPickerVersion] = React.useState(0);

  function handleWarmupCreated(opt: WarmupCooldownOption) {
    setWarmupOpts((prev) => [...prev, opt]);
    setWarmupId(opt.id);
    setPickerVersion((v) => v + 1);
    void updateBlockWarmupCooldown({
      blockId: info.primaryBlockId,
      default_warmup_session_id: opt.id,
    });
  }
  function handleCooldownCreated(opt: WarmupCooldownOption) {
    setCooldownOpts((prev) => [...prev, opt]);
    setCooldownId(opt.id);
    setPickerVersion((v) => v + 1);
    void updateBlockWarmupCooldown({
      blockId: info.primaryBlockId,
      default_cooldown_session_id: opt.id,
    });
  }

  const otherBlockIds = info.blockIds.filter((id) => id !== info.primaryBlockId);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Cabecera de éxito ── */}
      <div className="flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
          <Check className="size-4 shrink-0" aria-hidden="true" />
          <span className="text-sm font-medium">{info.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isZoneCode(info.zoneCode) ? <ZoneBadge code={info.zoneCode} size="sm" /> : null}
          <LevelBadge n={info.levelN} size="sm" />
          {info.blockIds.length > 1 ? (
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
              + {otherBlockIds.length} nivel{otherBlockIds.length !== 1 ? "es" : ""} más
            </span>
          ) : null}
          <Link
            href={`/library/blocks/${info.primaryBlockId}`}
            className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-emerald-200"
          >
            Ficha completa
            <ExternalLink className="size-3" aria-hidden="true" />
          </Link>
        </div>
        {otherBlockIds.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 border-t border-emerald-200/60 pt-2 dark:border-emerald-900/40">
            {otherBlockIds.map((id) => (
              <Link
                key={id}
                href={`/library/blocks/${id}`}
                className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                Ver bloque #{id}
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      {/* ── Calentamiento / vuelta a la calma ── */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">
          Calentamiento y vuelta a la calma
        </h2>
        <BlockWarmupCooldownPicker
          key={pickerVersion}
          blockDisciplineCode={info.disciplineCode}
          blockId={info.primaryBlockId}
          warmupOptions={warmupOpts}
          cooldownOptions={cooldownOpts}
          initialWarmupId={warmupId}
          initialCooldownId={cooldownId}
        />
        <div className="flex flex-col gap-3 sm:flex-row">
          <QuickCreatePiece
            kind="warmup"
            disciplineCode={info.disciplineCode}
            onCreated={handleWarmupCreated}
          />
          <QuickCreatePiece
            kind="cooldown"
            disciplineCode={info.disciplineCode}
            onCreated={handleCooldownCreated}
          />
        </div>
      </section>

      {/* ── Propagar a los 10 niveles ── */}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-foreground">Escalera de niveles</h2>
        <p className="text-xs text-muted-foreground">
          Genera N1–N10 a partir de este peldaño. Si algún nivel ya tenía
          peldaños que no están aquí, te lo enseña antes de tocar nada.
        </p>
        <div>
          <AdaptToLevelsDialog blockId={info.primaryBlockId} />
        </div>
      </section>

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onCreateAnother}>
          Crear otra pieza
        </Button>
        <Button type="button" render={<Link href="/library" />}>
          Ir a la biblioteca
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* QuickCreatePiece — crear calentamiento/vuelta sin salir de la pantalla     */
/* -------------------------------------------------------------------------- */

const KIND_META = {
  warmup: { label: "calentamiento", icon: Flame, cta: "Nuevo calentamiento" },
  cooldown: { label: "vuelta a la calma", icon: Snowflake, cta: "Nueva vuelta a la calma" },
} as const;

function QuickCreatePiece({
  kind,
  disciplineCode,
  onCreated,
}: {
  kind: "warmup" | "cooldown";
  disciplineCode: NotationDisciplineCode;
  onCreated: (opt: WarmupCooldownOption) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [text, setText] = React.useState("");
  const [durationMin, setDurationMin] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const meta = KIND_META[kind];
  const Icon = meta.icon;

  async function handleSave() {
    if (!text.trim()) {
      toast.error(`Escribe la notación del ${meta.label}.`);
      return;
    }
    setSaving(true);
    try {
      const durMin = Number.parseFloat(durationMin);
      const duration_seconds = Number.isFinite(durMin) && durMin > 0 ? Math.round(durMin * 60) : null;
      const result = await createPiece({
        kind,
        name: name.trim() || text.trim().slice(0, 60),
        discipline_code: disciplineCode,
        structure: { blocks: [], description: text.trim() },
        duration_seconds,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.target !== "session") return;
      toast.success(`${meta.label[0].toUpperCase()}${meta.label.slice(1)} creado.`);
      onCreated({
        id: result.session_id,
        name: name.trim() || text.trim().slice(0, 60),
        discipline_code: disciplineCode,
        total_duration_estimate_s: duration_seconds,
      });
      setOpen(false);
      setName("");
      setText("");
      setDurationMin("");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} className="gap-1.5">
        <Plus className="size-3.5" aria-hidden="true" />
        {meta.cta}
      </Button>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        <Icon className="size-3.5" aria-hidden="true" />
        {meta.cta}
      </div>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nombre (opcional)"
        className="h-8 text-xs"
      />
      <NotationInput
        value={text}
        onChange={setText}
        disciplineCode={disciplineCode}
        rows={2}
        placeholder={kind === "warmup" ? "Ej: 10' suave + drills" : "Ej: 10' suave + estiramientos"}
      />
      <div className="flex items-center gap-2">
        <Label htmlFor={`quick-${kind}-duration`} className="text-[10px] text-muted-foreground">
          Duración (min, opcional)
        </Label>
        <Input
          id={`quick-${kind}-duration`}
          type="number"
          inputMode="decimal"
          min="1"
          value={durationMin}
          onChange={(e) => setDurationMin(e.target.value)}
          className="h-7 w-20 text-xs"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={saving}>
          Cancelar
        </Button>
        <Button type="button" size="sm" onClick={() => void handleSave()} disabled={saving}>
          {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
          Guardar
        </Button>
      </div>
    </div>
  );
}
