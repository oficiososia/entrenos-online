"use client";

import * as React from "react";
import Link from "next/link";
import { Flame, Loader2, Pencil, Snowflake, X } from "lucide-react";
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
import { formatDuration, formatVolume } from "@/lib/format";
import { AVISO_ENCAJE_LABELS, type AvisoEncaje } from "@/lib/library/warmup-picker";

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
  /** Tamaño total de la pieza (metros o segundos según disciplina). */
  total_amount?: number | null;
  /** Nº de series de la pieza — su mecanismo del tamaño. */
  n_series?: number | null;
  /**
   * Avisos de encaje con ESTE bloque (`lib/library/warmup-picker.ts`): tamaño y
   * regla de zona. Vacío = le pega. La lista ya llega ORDENADA por cercanía al
   * tamaño que pide el peldaño.
   */
  avisos?: AvisoEncaje[];
}

/**
 * Metraje/duración que se SIRVE realmente para este bloque, tras el escalado
 * al tamaño del principal (`lib/library/warmup-cooldown-resolver.ts`) — vs.
 * `original`, el de la pieza tal cual vive en el catálogo (la misma para los
 * 10 niveles de la familia). Solo lo pasa el caller cuando el escalado tuvo
 * efecto real; `undefined`/`null` = no mostrar nota (sin cambio, o forma no
 * soportada — p.ej. la pieza referencia un workout con su propia estructura).
 */
export interface ScaledWarmupPreview {
  original: number;
  scaled: number;
  measure: "meters" | "seconds";
}

/**
 * Los dos actos del calentamiento comparten el mismo hueco del bloque, así que
 * esta etiqueta es lo único que los distingue en la lista. `warmup` es el valor
 * legacy (pre-20260805190000) y se queda sin etiqueta a propósito.
 */
const PIECE_KIND_LABEL: Record<string, string> = {
  preparation: "Preparación",
  activation: "Activación",
};

/**
 * Una SERIE del calentamiento por defecto, tal como se sirve para este bloque.
 * Un calentamiento del entrenador puede tener varias (su 23-12-2025 son cuatro
 * series, 2.000 m); hasta 2026-08-12 el panel solo enseñaba el nombre de la
 * pieza y el contenido no se veía en ninguna parte de esta pantalla.
 */
export interface WarmupSeriesPreview {
  position: number;
  text: string | null;
  /** Metros (natación) o segundos (bici/carrera). */
  amount: number | null;
  /** `preset` = activación (la serie que empalma con el principal). */
  swimRole: string | null;
  /**
   * true si esta serie NO se sirve en este peldaño — porque el principal es Z1
   * (y Z1 no lleva activación) o porque la pieza se pasa de tamaño para este
   * bloque. Se pinta tachada en vez de esconderse: una serie que desaparece sin
   * explicación es indistinguible de un fallo de carga.
   */
  descartada?: boolean;
}

interface BlockWarmupCooldownPickerProps {
  blockId: number;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  initialWarmupId: string | null;
  initialCooldownId: string | null;
  /** When true the block is canonical (owner_user_id IS NULL) — pickers are read-only. */
  readOnly?: boolean;
  /** Vista previa del calentamiento YA escalado a este bloque. Ver `ScaledWarmupPreview`. */
  scaledWarmupPreview?: ScaledWarmupPreview | null;
  /** Series del calentamiento por defecto, en orden. Vacío = no mostrar nada. */
  warmupSegments?: WarmupSeriesPreview[];
  /**
   * Disciplina del BLOQUE. Filtra las opciones a las piezas de esa disciplina
   * (más las compartidas, `discipline_code` vacío — así vive en BD la rampa de
   * bici/carrera, con `discipline_id` NULL y enganchada a los 340 bloques de
   * las dos).
   *
   * Hasta 2026-08-14 este selector listaba TODAS las piezas: un bloque de
   * ciclismo ofrecía los 52 calentamientos de natación. `discipline_code` ya se
   * rellenaba en los tres mapeadores y no lo leía nadie — era un campo muerto.
   * Sin valor no se filtra nada (comportamiento anterior), para no romper los
   * puntos de entrada que todavía no lo pasan.
   */
  blockDisciplineCode?: string | null;
}

/**
 * Piezas que valen para un bloque de esta disciplina. Una pieza SIN disciplina
 * es compartida y vale para todas: no es un dato que falte, es el modelo.
 */
function optionsForDiscipline(
  options: WarmupCooldownOption[],
  blockDisciplineCode: string | null | undefined,
): WarmupCooldownOption[] {
  if (!blockDisciplineCode) return options;
  return options.filter(
    (o) => !o.discipline_code || o.discipline_code === blockDisciplineCode,
  );
}

const NONE_VALUE = "__none__";

function formatScaledAmount(amount: number, measure: "meters" | "seconds"): string {
  return measure === "meters" ? formatVolume(amount) : formatDuration(amount);
}

/**
 * EL CAMINO A EDITAR LA PIEZA (su petición del 2026-08-16: «tienen que salir
 * editables, desde ahí poder llegar a editarlo»).
 *
 * El editor de series existe desde hace tiempo en `/library/piezas/[sessionId]`
 * (`PieceSeriesEditor` + `savePieceSeries`: añadir, quitar, reordenar y
 * renombrar), pero NINGUNA pantalla enlazaba con él: desde la ficha del bloque
 * se veía la pieza asociada y no había forma de tocarla. Es un enlace y no un
 * editor embebido a propósito — la pieza es COMPARTIDA por muchos bloques
 * (`historical_uses`), y editarla desde aquí sin ver a cuántos afecta invitaría
 * a cambiar de golpe piezas que sostienen medio catálogo. La pantalla de la
 * pieza sí lo dice antes de guardar.
 */
function EditarPiezaLink({ sessionId, que }: { sessionId: string; que: string }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 shrink-0"
      // El `aria-label` va AQUÍ y no en el <Link> de dentro: Base UI fusiona
      // los props del botón sobre los del render, así que puesto dentro se
      // pierde y el botón se queda sin nombre accesible.
      aria-label={`Editar ${que}`}
      title={`Editar ${que}: sus series, su nombre y su orden`}
      render={
        <Link href={`/library/piezas/${sessionId}`}>
          <Pencil className="size-3.5" aria-hidden="true" />
        </Link>
      }
    />
  );
}

function WarmupSeriesList({
  segments,
  measure,
}: {
  segments?: WarmupSeriesPreview[];
  measure?: "meters" | "seconds";
}) {
  if (!segments || segments.length === 0) return null;
  const unidad = measure ?? "meters";
  return (
    <ol className="mt-1 flex flex-col gap-1">
      {segments.map((s) => (
        <li
          key={s.position}
          className={
            s.descartada
              ? "flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/10 px-2 py-1.5 opacity-55"
              : "flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/20 px-2 py-1.5"
          }
        >
          <span className="mt-px shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
            {s.position}
          </span>
          <span
            className={
              s.descartada
                ? "min-w-0 flex-1 break-words font-mono text-[12px] leading-relaxed text-muted-foreground line-through"
                : "min-w-0 flex-1 break-words font-mono text-[12px] leading-relaxed text-foreground"
            }
          >
            {s.text ?? "—"}
          </span>
          {s.descartada ? (
            <span
              className="shrink-0 rounded border px-1 text-[10px] uppercase tracking-wide text-muted-foreground"
              title="No se sirve en este peldaño"
            >
              No se sirve
            </span>
          ) : null}
          {s.swimRole === "preset" ? (
            <span className="shrink-0 rounded border px-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              Activación
            </span>
          ) : null}
          {s.amount != null ? (
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
              {formatScaledAmount(s.amount, unidad)}
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function BlockWarmupCooldownPicker({
  blockId,
  warmupSegments,
  warmupOptions: warmupOptionsRaw,
  cooldownOptions: cooldownOptionsRaw,
  initialWarmupId,
  initialCooldownId,
  readOnly = false,
  scaledWarmupPreview = null,
  blockDisciplineCode = null,
}: BlockWarmupCooldownPickerProps) {
  // Unidad en la que se pinta el tamaño de cada opción.
  //
  // El respaldo NO puede ser "meters": cuando no hay vista previa de escalado
  // (que es el caso normal en bici y carrera), la rampa de 900 SEGUNDOS se
  // pintaba como «900m» — visto en pantalla en el bloque 21. La disciplina del
  // bloque es la fuente correcta, y solo se cae a metros cuando tampoco consta
  // (ahí no hay nada mejor que suponer, y se supone la disciplina que sí mide
  // en metros porque es donde el número es un volumen de verdad).
  const measureDeLaDisciplina: "meters" | "seconds" =
    blockDisciplineCode === "ciclismo" || blockDisciplineCode === "carrera"
      ? "seconds"
      : "meters";
  const warmupMeasure: "meters" | "seconds" =
    scaledWarmupPreview?.measure ?? measureDeLaDisciplina;
  // La pieza YA asociada nunca se esconde, aunque sea de otra disciplina: si el
  // filtro la sacara de la lista, el selector se quedaría mostrando un id sin
  // nombre y el coach no podría ni ver ni cambiar lo que hay puesto.
  const warmupOptions = React.useMemo(
    () =>
      optionsForDiscipline(warmupOptionsRaw, blockDisciplineCode).concat(
        warmupOptionsRaw.filter(
          (o) =>
            o.id === initialWarmupId &&
            !optionsForDiscipline(warmupOptionsRaw, blockDisciplineCode).some(
              (k) => k.id === o.id,
            ),
        ),
      ),
    [warmupOptionsRaw, blockDisciplineCode, initialWarmupId],
  );
  const cooldownOptions = React.useMemo(
    () =>
      optionsForDiscipline(cooldownOptionsRaw, blockDisciplineCode).concat(
        cooldownOptionsRaw.filter(
          (o) =>
            o.id === initialCooldownId &&
            !optionsForDiscipline(cooldownOptionsRaw, blockDisciplineCode).some(
              (k) => k.id === o.id,
            ),
        ),
      ),
    [cooldownOptionsRaw, blockDisciplineCode, initialCooldownId],
  );
  const [warmupId, setWarmupId] = React.useState<string | null>(initialWarmupId);
  const [cooldownId, setCooldownId] = React.useState<string | null>(initialCooldownId);
  const [saving, setSaving] = React.useState<"warmup" | "cooldown" | null>(null);

  /**
   * El cambio se pinta ANTES de que el servidor conteste (la espera con el
   * desplegable congelado se siente rota), pero si el guardado falla hay que
   * DESHACERLO: el toast se va en cuatro segundos y, sin revertir, el selector
   * se queda enseñando un calentamiento que no está en la base de datos. Es la
   * misma clase de mentira que el estado que no se refrescaba.
   */
  async function handleWarmupChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    const anterior = warmupId;
    setWarmupId(next);
    setSaving("warmup");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_warmup_session_id: next,
      });
      if (!res.ok) {
        setWarmupId(anterior);
        toast.error(res.error);
      }
    } catch (err) {
      // Una excepción de red dejaba el cambio pintado y sin decir nada.
      setWarmupId(anterior);
      toast.error(
        err instanceof Error ? err.message : "No se ha podido guardar el calentamiento.",
      );
    } finally {
      setSaving(null);
    }
  }

  async function handleCooldownChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    const anterior = cooldownId;
    setCooldownId(next);
    setSaving("cooldown");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_cooldown_session_id: next,
      });
      if (!res.ok) {
        setCooldownId(anterior);
        toast.error(res.error);
      }
    } catch (err) {
      setCooldownId(anterior);
      toast.error(
        err instanceof Error ? err.message : "No se ha podido guardar la vuelta a la calma.",
      );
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
            <Link href="/library/new" className="underline underline-offset-2 hover:text-foreground">
              /library/new
            </Link>
            .
          </p>
        ) : readOnly ? (
          <ReadOnlyField
            value={warmupOptions.find((o) => o.id === warmupId)?.name ?? null}
            sessionId={warmupId}
            que="el calentamiento"
          />
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <Select
              value={warmupId ?? NONE_VALUE}
              onValueChange={(v) => { void handleWarmupChange(v ?? NONE_VALUE); }}
              disabled={saving !== null}
            >
              <SelectTrigger className="min-w-0 flex-1 [&>span]:truncate">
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
                    {o.total_amount != null ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                        {formatScaledAmount(o.total_amount, warmupMeasure)}
                        {o.n_series ? ` · ${o.n_series} ser.` : ""}
                      </span>
                    ) : o.total_duration_estimate_s != null ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                    {o.avisos && o.avisos.length > 0 ? (
                      <span
                        className="ml-1.5 text-[10px] text-muted-foreground"
                        title={o.avisos.map((a) => AVISO_ENCAJE_LABELS[a]).join(" ")}
                      >
                        ⚠
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {saving === "warmup" ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : warmupId ? (
              <>
                <EditarPiezaLink sessionId={warmupId} que="el calentamiento" />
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
              </>
            ) : null}
          </div>
        )}
        {/* Escalado al tamaño de ESTE bloque (§2.2, warmup-cooldown-resolver.ts):
            la pieza asociada es la MISMA fila en los 10 niveles de la familia,
            así que sin esta nota el metraje/duración real sólo se ve dentro del
            texto que copian los botones — invisible hasta pegarlo. Solo
            aparece cuando el escalado tuvo efecto (`scaledWarmupPreview` no
            nulo); vuelta a la calma no lleva nota gemela porque no se escala
            (ver comentario en la page: sin ratio propio calibrado). */}
        {scaledWarmupPreview ? (
          <p className="text-[11px] text-muted-foreground">
            Se sirve como{" "}
            <span className="font-mono tabular-nums text-foreground">
              {formatScaledAmount(scaledWarmupPreview.scaled, scaledWarmupPreview.measure)}
            </span>{" "}
            para este nivel (pieza asociada:{" "}
            {formatScaledAmount(scaledWarmupPreview.original, scaledWarmupPreview.measure)}).
          </p>
        ) : null}
        {/* EL CONTENIDO, no solo el nombre (2026-08-12). Hasta hoy este panel
            enseñaba el NOMBRE de la pieza y nada más: con las piezas de una
            sola serie eso casi bastaba, pero un calentamiento suyo real son
            2.000 m en cuatro series y aquí no se veía ni una. Se listan las
            series SERVIDAS (ya escaladas si el escalado tuvo efecto), en
            orden, con la de activación marcada. */}
        <WarmupSeriesList segments={warmupSegments} measure={warmupMeasure} />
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
            <Link href="/library/new" className="underline underline-offset-2 hover:text-foreground">
              /library/new
            </Link>
            .
          </p>
        ) : readOnly ? (
          <ReadOnlyField
            value={cooldownOptions.find((o) => o.id === cooldownId)?.name ?? null}
            sessionId={cooldownId}
            que="la vuelta a la calma"
          />
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <Select
              value={cooldownId ?? NONE_VALUE}
              onValueChange={(v) => { void handleCooldownChange(v ?? NONE_VALUE); }}
              disabled={saving !== null}
            >
              <SelectTrigger className="min-w-0 flex-1 [&>span]:truncate">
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
                    {o.total_amount != null ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                        {formatScaledAmount(o.total_amount, warmupMeasure)}
                        {o.n_series ? ` · ${o.n_series} ser.` : ""}
                      </span>
                    ) : o.total_duration_estimate_s != null ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                    {o.avisos && o.avisos.length > 0 ? (
                      <span
                        className="ml-1.5 text-[10px] text-muted-foreground"
                        title={o.avisos.map((a) => AVISO_ENCAJE_LABELS[a]).join(" ")}
                      >
                        ⚠
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {saving === "cooldown" ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : cooldownId ? (
              <>
                <EditarPiezaLink sessionId={cooldownId} que="la vuelta a la calma" />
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
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Bloque canónico: aquí no se puede CAMBIAR qué pieza va asociada. Pero la
 * pieza en sí puede ser suya y perfectamente editable, así que el camino para
 * abrirla sigue estando: quien decide si se toca o no es la pantalla de la
 * pieza, que lo sabe de verdad (`owner_user_id`), no este selector.
 */
function ReadOnlyField({
  value,
  sessionId,
  que,
}: {
  value: string | null;
  sessionId?: string | null;
  que?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <p className="min-w-0 flex-1 text-sm text-foreground">
        {value ?? <span className="italic text-muted-foreground">—</span>}
      </p>
      {sessionId && que ? <EditarPiezaLink sessionId={sessionId} que={que} /> : null}
    </div>
  );
}
