"use client";

/**
 * IMPORTAR DE TRAININGPEAKS Y AUTOCOMPLETAR LA CUADRÍCULA.
 *
 * Cuatro pasos, en la misma pantalla: pegar → colocar → ver la propuesta →
 * aprobar casilla a casilla.
 *
 * ## Las dos reglas que gobiernan esta pantalla
 *
 * 1. **Nada se guarda sin su clic.** Ninguna casilla viene marcada de antemano,
 *    ni siquiera las de más confianza. El botón de guardar dice cuántas va a
 *    escribir.
 * 2. **Una cuadrícula llena y bonita estaría mintiendo.** Las casillas salen en
 *    tres estados visibles —suya, propuesta, dudosa— y las que el motor no sabe
 *    hacer salen EN BLANCO con el motivo escrito. El 29% de sus transiciones
 *    cambian la forma y ninguna gramática de números las produce.
 */

import * as React from "react";
import { AlertTriangle, Check, ClipboardPaste, Info, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SCAFFOLD_ZONE_CODES, SCAFFOLD_OBJECTIVES, SCAFFOLD_LEVELS } from "@/lib/library/catalog-scaffold";
import type { CellConfidence, GridCell, GridProposal } from "@/lib/workouts/grid-autofill";
import { MEASURED_ACCURACY } from "@/lib/workouts/grid-autofill";
import type { ImportedWorkout, TPImportResult } from "@/lib/workouts/import-trainingpeaks";
import { ETIQUETA_ROL } from "@/lib/workouts/segmentar-sesion";
import { ImportTpCelda } from "@/components/library/import-tp-celda";
import { CLAVE_PEGADO_PARA_IMPORTAR } from "@/lib/library/lectura-de-entreno";
import {
  readTrainingPeaksPaste,
  previewImportedGrid,
  saveApprovedCells,
  type ImportPreviewData,
} from "@/app/(app)/library/import-tp-actions";

type Discipline = "natacion" | "ciclismo" | "carrera";

/** Un entreno leído del pegado, ya colocado en una coordenada por él. */
interface Placement {
  workout: ImportedWorkout;
  level: number;
  variation: number;
  include: boolean;
}

const CONFIDENCE_STYLE: Record<CellConfidence, { ring: string; chip: string; label: string }> = {
  ancla: {
    ring: "border-accent bg-accent/10",
    chip: "bg-accent/20 text-accent-foreground",
    label: "Suyo",
  },
  propuesta: {
    ring: "border-emerald-600/40 bg-emerald-500/5",
    chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    label: "Propuesta",
  },
  dudosa: {
    ring: "border-amber-600/40 bg-amber-500/5",
    chip: "bg-amber-500/15 text-amber-700 dark:text-amber-500",
    label: "Dudosa",
  },
  vacia: {
    ring: "border-dashed border-border bg-transparent",
    chip: "bg-muted text-muted-foreground",
    label: "En blanco",
  },
};

/**
 * Los dos caminos de esta ficha, que hacen cosas distintas y no se mezclan.
 *
 * - `celda` — **él trae su biblioteca**. El título de cada entreno dice su
 *   coordenada entera (`10N.TOP-Z6.D.A`), así que no hay nada que elegir: se
 *   lee, se enseña qué pasaría, y él confirma. Es el camino normal.
 * - `autocompletar` — él trae TRES entrenos y el motor propone los otros
 *   noventa y siete. Sirve para arrancar una celda que no existe en
 *   TrainingPeaks, y sigue pidiendo la zona y el objetivo a mano porque no hay
 *   título del que sacarlos.
 */
type CaminoImportacion = "celda" | "autocompletar";

/** El pegado que dejó el panel «Escribir un entreno», o `null`. Nunca lanza. */
function leerAparcado(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const t = window.sessionStorage.getItem(CLAVE_PEGADO_PARA_IMPORTAR);
    return t && t.trim() ? t : null;
  } catch {
    return null;
  }
}

export function ImportTpGrid({ disciplineCode }: { disciplineCode: string }) {
  // Lo aparcado por el panel, leído UNA vez (ver más abajo).
  const [aparcado] = React.useState<string | null>(leerAparcado);
  const [camino, setCamino] = React.useState<CaminoImportacion>(aparcado ? "autocompletar" : "celda");
  const discipline = (["natacion", "ciclismo", "carrera"] as const).includes(disciplineCode as Discipline)
    ? (disciplineCode as Discipline)
    : null;

  const [text, setText] = React.useState(aparcado ?? "");
  const [reading, setReading] = React.useState(false);
  const [read, setRead] = React.useState<TPImportResult | null>(null);
  const [placements, setPlacements] = React.useState<Placement[]>([]);

  const [zone, setZone] = React.useState<string>("");
  const [objective, setObjective] = React.useState<string>("");

  const [building, setBuilding] = React.useState(false);
  const [preview, setPreview] = React.useState<ImportPreviewData | null>(null);
  const [approved, setApproved] = React.useState<Set<string>>(new Set());
  const [saving, setSaving] = React.useState(false);
  const [savedCount, setSavedCount] = React.useState<number | null>(null);

  /* ---- Lo que el panel «Escribir un entreno» no guarda ------------------
     Si allí se pegan VARIOS entrenos de golpe, el panel los manda aquí (su
     decisión del 2026-10-14: el panel guarda uno; varios van al importador).
     Llegan aparcados en `sessionStorage`: se LEEN al montar (sin un setState
     dentro de un efecto, que dispara renders en cascada) y la clave se borra
     después, para que no reaparezcan al volver. Sin título de TrainingPeaks
     no hay coordenada que leer, así que entran por «autocompletar». */
  React.useEffect(() => {
    try {
      window.sessionStorage.removeItem(CLAVE_PEGADO_PARA_IMPORTAR);
    } catch {
      // Sin almacenamiento no hay nada que limpiar.
    }
  }, []);

  /* ---- Paso 1: leer el pegado ----------------------------------------- */
  async function onRead() {
    if (!text.trim()) return;
    setReading(true);
    setPreview(null);
    setApproved(new Set());
    setSavedCount(null);
    const res = await readTrainingPeaksPaste({
      text,
      discipline_code: discipline ?? undefined,
    });
    setReading(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setRead(res.data!);
    const ws = res.data!.workouts;
    // Colocación PROPUESTA, no impuesta: niveles repartidos, no seguidos —
    // tres peldaños seguidos aciertan el 4%, repartidos el 32%.
    const spread = spreadLevels(ws.length);
    setPlacements(
      // Entra ENCENDIDA siempre, incluso si no se entiende. Antes entraba apagada
      // cuando el lector fallaba, y con ella se escondían sus avisos: justo en el
      // caso peor la pantalla no contaba nada. Quitarla es decisión suya, no nuestra.
      ws.map((w, i) => ({ workout: w, level: spread[i], variation: 1, include: true })),
    );
    const z = ws.find((w) => w.zone)?.zone;
    if (z && (SCAFFOLD_ZONE_CODES as readonly string[]).includes(z)) setZone(z);
  }

  /* ---- Paso 3: construir la propuesta ---------------------------------- */
  async function onBuild() {
    if (!discipline || !zone || !objective) return;
    const anchors = placements
      .filter((p) => p.include)
      .map((p) => ({ level: p.level, variation: p.variation, description: p.workout.notation }));
    if (anchors.length === 0) {
      toast.error("Marca al menos un entreno para colocarlo en la cuadrícula.");
      return;
    }
    setBuilding(true);
    setApproved(new Set());
    setSavedCount(null);
    const res = await previewImportedGrid({
      discipline_code: discipline,
      zone_code: zone,
      objective_code: objective,
      anchors,
    });
    setBuilding(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setPreview(res.data!);
  }

  /* ---- Paso 4: guardar SOLO lo aprobado -------------------------------- */
  async function onSave() {
    if (!preview || !discipline) return;
    const cells = preview.proposal.cells
      .filter((c) => approved.has(keyOf(c)) && c.description)
      .map((c) => ({ level: c.level, variation: c.variation, text: c.description!, ancla: c.confidence === "ancla" }));
    if (cells.length === 0) return;
    setSaving(true);
    const res = await saveApprovedCells({
      discipline_code: discipline,
      zone_code: zone,
      objective_code: objective,
      cells,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setSavedCount(res.data!.written);
    toast.success(
      `${res.data!.written} casillas guardadas en el catálogo.` +
        (res.data!.duplicados > 0
          ? ` ${res.data!.duplicados} ya estaban en su nivel y no se han duplicado.`
          : ""),
    );
    if (res.data!.failed.length > 0)
      toast.error(`${res.data!.failed.length} no se pudieron guardar: ${res.data!.failed[0].error}`);
  }

  const counts = preview?.proposal.counts;
  const approvable = preview?.proposal.cells.filter((c) => c.confidence !== "ancla" && c.description) ?? [];
  /* Si los títulos de lo pegado traen la coordenada, este no es el camino:
     autocompletar propondría noventa y siete entrenos que él ya tiene. */
  const conCoordenada = read?.workouts.filter((w) => w.coordinate).length ?? 0;

  const selector = (
    <div className="flex flex-wrap gap-1 rounded-md border border-border p-1">
      {(
        [
          ["celda", "Traer una celda entera", "sus títulos dicen dónde va cada uno"],
          ["autocompletar", "Autocompletar desde 2 o 3", "el motor propone el resto"],
        ] as const
      ).map(([id, label, sub]) => (
        <button
          key={id}
          type="button"
          aria-pressed={camino === id}
          onClick={() => setCamino(id)}
          className={cn(
            "flex-1 rounded px-3 py-2 text-left text-sm transition-colors",
            camino === id ? "bg-accent text-accent-foreground" : "hover:bg-muted",
          )}
        >
          <span className="block font-medium">{label}</span>
          <span className={cn("block text-xs", camino === id ? "opacity-80" : "text-muted-foreground")}>
            {sub}
          </span>
        </button>
      ))}
    </div>
  );

  if (camino === "celda") {
    return (
      <div className="flex flex-col gap-6">
        {selector}
        <ImportTpCelda />
      </div>
    );
  }

  if (!discipline) {
    return (
      <div className="flex flex-col gap-6">
        {selector}
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
          Elige antes la disciplina: nado, bici o carrera. La cuadrícula es de una disciplina concreta.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {selector}
      {/* ── Aviso de lo que esto NO es ─────────────────────────────────── */}
      <div className="flex gap-2.5 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {/* Sin el porqué legal (API de socios, términos): no cambia nada de lo
            que él hace aquí, que es traer entrenos por una de las dos vías. */}
        <p>
          No hay conexión directa con TrainingPeaks. Trae los entrenos de dos maneras:{" "}
          <strong className="text-foreground">copiando la descripción</strong> de uno, o pegando el
          CSV de su botón <em>Export Data</em>. Del CSV solo se leen título, tipo, descripción, día
          y duración o distancia previstas.
        </p>
      </div>

      {/* ── Paso 1: pegar ──────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <Label htmlFor="tp-paste" className="text-xs uppercase tracking-wider text-muted-foreground">
          1 · Pega aquí sus entrenos
        </Label>
        <Textarea
          id="tp-paste"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          spellCheck={false}
          placeholder={`3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1\n3x(150Z6 r=100Z1 + 6x25 Z6 C/30")R=200Z1\n3x(200Z6 r=100Z1 + 8x50 Z6 C/1')R=200Z1`}
          className="font-mono text-sm"
        />
        <div className="flex items-center gap-3">
          <Button type="button" onClick={onRead} disabled={reading || !text.trim()}>
            {reading ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <ClipboardPaste aria-hidden="true" className="size-4" />
            )}
            Leer lo pegado
          </Button>
          <p className="text-xs text-muted-foreground">
            Dale <strong>tres repartidos</strong> (N1, N4, N7, N10), no tres seguidos: medido sobre 269
            escaleras suyas, tres seguidos aciertan el 4% y repartidos el 32%.
          </p>
        </div>
      </div>

      {/* ── Paso 2: colocar ────────────────────────────────────────────── */}
      {read && (
        <div className="flex flex-col gap-3">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">
            2 · Dónde va cada uno
          </Label>

          {/* Si sus títulos ya traen la coordenada, autocompletar es el camino
              equivocado: propondría entrenos donde él ya tiene los suyos. */}
          {conCoordenada > 0 && (
            <p className="flex gap-1.5 rounded-md border border-accent/40 bg-accent/5 px-3 py-2 text-xs">
              <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {conCoordenada === read.workouts.length
                  ? "Los títulos de todos estos entrenos ya dicen dónde van"
                  : `${conCoordenada} de estos ${read.workouts.length} títulos ya dicen dónde van`}{" "}
                (nivel, peldaño y zona).{" "}
                <button
                  type="button"
                  className="touch-target underline underline-offset-2"
                  onClick={() => setCamino("celda")}
                >
                  Tráelos por «Traer una celda entera»
                </button>{" "}
                y no hay nada que colocar a mano.
              </span>
            </p>
          )}

          {read.notes.map((n) => (
            <p key={n} className="text-xs text-muted-foreground">
              {n}
            </p>
          ))}

          {read.workouts.length === 0 && (
            <p className="rounded-md border border-dashed border-border px-4 py-4 text-sm text-muted-foreground">
              No se ha reconocido ningún entreno en lo pegado.
            </p>
          )}

          {read.skipped.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {read.skipped.length} descartados:{" "}
              {read.skipped.slice(0, 3).map((s) => s.reason).join("; ")}
            </p>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Zona</Label>
              <Select value={zone} onValueChange={(v) => setZone(v ?? "")}>
                <SelectTrigger className="w-28" aria-label="Zona">
                  <SelectValue placeholder="Zona" />
                </SelectTrigger>
                <SelectContent>
                  {SCAFFOLD_ZONE_CODES.map((z) => (
                    <SelectItem key={z} value={z}>
                      {z}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Objetivo</Label>
              <Select value={objective} onValueChange={(v) => setObjective(v ?? "")}>
                <SelectTrigger className="w-64" aria-label="Objetivo">
                  {/* Sin children explícitos, <SelectValue> pinta el `value` —
                      y aquí el value es el código (`desarrollo_habilidad`), no
                      el nombre que él lee. */}
                  <SelectValue>
                    {SCAFFOLD_OBJECTIVES.find((o) => o.code === objective)?.name ?? "Elige el objetivo"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SCAFFOLD_OBJECTIVES.map((o) => (
                    <SelectItem key={o.code} value={o.code}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <ul className="flex flex-col gap-2">
            {placements.map((p, i) => (
              <li
                key={i}
                className={cn(
                  "flex flex-col gap-2 rounded-md border px-3 py-2.5",
                  p.include ? "border-border" : "border-dashed border-border opacity-55",
                )}
              >
                {/* ── cabecera: incluir + dónde va la serie principal ────── */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={p.include}
                    aria-label={`Incluir el entreno ${i + 1}`}
                    onClick={() =>
                      setPlacements((prev) =>
                        prev.map((x, j) => (j === i ? { ...x, include: !x.include } : x)),
                      )
                    }
                    className={cn(
                      "touch-target flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
                      p.include ? "border-accent bg-accent text-accent-foreground" : "border-border",
                    )}
                  >
                    {p.include && <Check aria-hidden="true" className="size-3.5" />}
                  </button>

                  <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {p.workout.lines.length === 1 ? "1 parte" : `${p.workout.lines.length} partes`}
                    {p.workout.title ? ` · ${p.workout.title}` : ""}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Nivel</span>
                    <Select
                      value={String(p.level)}
                      onValueChange={(v) =>
                        setPlacements((prev) =>
                          prev.map((x, j) => (j === i ? { ...x, level: Number(v) } : x)),
                        )
                      }
                    >
                      <SelectTrigger className="h-8 w-20" aria-label={`Nivel del entreno ${i + 1}`}>
                        <SelectValue>N{p.level}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {SCAFFOLD_LEVELS.map((l) => (
                          <SelectItem key={l} value={String(l)}>
                            N{l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Peldaño</span>
                    <Select
                      value={String(p.variation)}
                      onValueChange={(v) =>
                        setPlacements((prev) =>
                          prev.map((x, j) => (j === i ? { ...x, variation: Number(v) } : x)),
                        )
                      }
                    >
                      <SelectTrigger className="h-8 w-20" aria-label={`Peldaño del entreno ${i + 1}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
                          <SelectItem key={v} value={String(v)}>
                            {v}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/*
                  TODAS las partes, una fila cada una. El recuento es el recibo:
                  si pegó tres y ve tres, sabe que no se ha perdido nada aunque
                  no se entienda ninguna. Antes se pintaba SOLO la principal y
                  las otras se quedaban invisibles dentro del objeto.
                */}
                <ul className="flex flex-col gap-1 pl-8">
                  {p.workout.lines.map((l, k) => (
                    <li key={k} className="flex flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium",
                            l.isMain
                              ? "bg-accent text-accent-foreground"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {l.role ? ETIQUETA_ROL[l.role] : "Sin papel"}
                        </span>
                        <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                          {l.notation || l.raw}
                        </code>
                        <StatusChip status={l.parse.status} />
                        {l.isMain && (
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            va a la casilla
                          </span>
                        )}
                      </div>
                      {/*
                        Una línea que no se entiende dice DÓNDE se atascó. El
                        lector ya lo calculaba (`unparsedRemainder`) y no se
                        pintaba en ninguna parte.
                      */}
                      {l.parse.status !== "parsed" && l.stuckOn && (
                        <p className="text-[11px] text-muted-foreground">
                          se atascó en{" "}
                          <span className="font-mono text-destructive">«{l.stuckOn}»</span>
                          {l.parse.status === "unparsed"
                            ? " · se guarda tu texto igual, pero no se puede medir"
                            : " · queda fuera de la medida"}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>

                {/*
                  Los avisos cuelgan de la FILA, no de si está marcada. Antes
                  colgaban de las filas encendidas y una fila ilegible entraba
                  apagada: el aviso que explicaba el problema se calculaba y se
                  escondía justo en el caso en que hacía falta.
                */}
                {p.workout.warnings.length > 0 && (
                  <ul className="flex flex-col gap-1 pl-8">
                    {p.workout.warnings.map((w, k) => (
                      <li
                        key={k}
                        className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-500"
                      >
                        <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
                        {w}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>

          <div>
            <Button type="button" onClick={onBuild} disabled={building || !zone || !objective}>
              {building ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Sparkles aria-hidden="true" className="size-4" />
              )}
              Autocompletar la cuadrícula
            </Button>
          </div>
        </div>
      )}

      {/* ── Paso 3 y 4: la propuesta, y aprobarla casilla a casilla ────── */}
      {preview && (
        <div className="flex flex-col gap-3">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">
            3 · La propuesta — aprueba casilla a casilla
          </Label>

          {counts && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Legend confidence="ancla" n={counts.ancla} />
              <Legend confidence="propuesta" n={counts.propuesta} />
              <Legend confidence="dudosa" n={counts.dudosa} />
              <Legend confidence="vacia" n={counts.vacia} />
              {preview.siblingColumns > 0 && (
                <span className="text-muted-foreground">
                  · {preview.siblingColumns} columnas suyas ya guardadas han servido de referencia
                </span>
              )}
            </div>
          )}

          {preview.proposal.notes.map((n) => (
            <p
              key={n}
              className="flex gap-1.5 rounded-md border border-amber-600/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-400"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {n}
            </p>
          ))}

          <GridTable
            proposal={preview.proposal}
            approved={approved}
            onToggle={(c) =>
              setApproved((prev) => {
                const next = new Set(prev);
                const k = keyOf(c);
                if (next.has(k)) next.delete(k);
                else next.add(k);
                return next;
              })
            }
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={onSave} disabled={saving || approved.size === 0}>
              {saving ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Check aria-hidden="true" className="size-4" />
              )}
              Guardar las {approved.size} marcadas
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                setApproved(
                  new Set(
                    approvable.filter((c) => c.confidence === "propuesta").map((c) => keyOf(c)),
                  ),
                )
              }
              disabled={approvable.every((c) => c.confidence !== "propuesta")}
            >
              Marcar solo las de más confianza
            </Button>
            {approved.size === 0 && (
              <p className="text-xs text-muted-foreground">
                No hay nada marcado. Nada se guarda hasta que lo marques tú.
              </p>
            )}
            {savedCount !== null && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                {savedCount} casillas escritas en el catálogo.
              </p>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            Acierto medido a ciegas sobre su catálogo: lo verde sale idéntico a lo que él escribiría el{" "}
            {pct(MEASURED_ACCURACY.interpolacion.exact)} de las veces ({pct(MEASURED_ACCURACY.interpolacion.volume10)}{" "}
            con el volumen a ±10%). Lo ámbar, el {pct(MEASURED_ACCURACY["rampa-hermana"].exact)}. Todo lo demás
            sale en blanco a propósito.
          </p>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Piezas                                                                      */
/* -------------------------------------------------------------------------- */

function keyOf(c: { level: number; variation: number }): string {
  return `${c.level}|${c.variation}`;
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

/** Niveles repartidos, no seguidos: N1/N5/N10 para 3, N1/N4/N7/N10 para 4. */
function spreadLevels(n: number): number[] {
  if (n <= 1) return [1];
  if (n === 2) return [1, 10];
  if (n === 3) return [1, 5, 10];
  if (n === 4) return [1, 4, 7, 10];
  return Array.from({ length: n }, (_, i) => Math.min(10, 1 + Math.round((i * 9) / (n - 1))));
}

function StatusChip({ status }: { status: "parsed" | "partial" | "unparsed" }) {
  const map = {
    parsed: { label: "leído", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
    partial: { label: "a medias", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-500" },
    unparsed: { label: "no se entiende", cls: "bg-destructive/15 text-destructive" },
  } as const;
  const m = map[status];
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", m.cls)}>{m.label}</span>;
}

function Legend({ confidence, n }: { confidence: CellConfidence; n: number }) {
  const s = CONFIDENCE_STYLE[confidence];
  return (
    <span className={cn("rounded-full px-2 py-0.5 font-medium", s.chip)}>
      {s.label}: {n}
    </span>
  );
}

function GridTable({
  proposal,
  approved,
  onToggle,
}: {
  proposal: GridProposal;
  approved: Set<string>;
  onToggle: (c: GridCell) => void;
}) {
  const variations = [...new Set(proposal.cells.map((c) => c.variation))].sort((a, b) => a - b);
  const levels = [...new Set(proposal.cells.map((c) => c.level))].sort((a, b) => a - b);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">
          Cuadrícula propuesta: filas por nivel, columnas por peldaño. Cada casilla se aprueba por
          separado.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-12 text-left text-xs font-normal text-muted-foreground">
              Nivel
            </th>
            {variations.map((v) => (
              <th key={v} scope="col" className="text-left text-xs font-normal text-muted-foreground">
                Peldaño {v}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {levels.map((l) => (
            <tr key={l}>
              <th scope="row" className="text-left align-top text-xs font-medium text-muted-foreground">
                N{l}
              </th>
              {variations.map((v) => {
                const c = proposal.cells.find((x) => x.level === l && x.variation === v);
                if (!c) return <td key={v} />;
                return (
                  <td key={v} className="align-top">
                    <Cell cell={c} approved={approved.has(keyOf(c))} onToggle={() => onToggle(c)} />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  cell,
  approved,
  onToggle,
}: {
  cell: GridCell;
  approved: boolean;
  onToggle: () => void;
}) {
  const s = CONFIDENCE_STYLE[cell.confidence];
  const isAnchor = cell.confidence === "ancla";
  const isEmpty = cell.confidence === "vacia";

  const body = (
    <>
      <div className="flex items-center gap-1.5">
        <span className={cn("rounded-full px-1.5 py-0.5 text-xs font-medium", s.chip)}>{s.label}</span>
        {cell.isPlateau && (
          <span className="text-xs text-muted-foreground">repite el anterior</span>
        )}
        {approved && !isAnchor && !isEmpty && (
          <Check aria-hidden="true" className="ml-auto size-3.5 text-primary" />
        )}
      </div>
      {cell.description ? (
        <code className="block whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">
          {cell.description}
        </code>
      ) : (
        <span className="block text-xs italic leading-snug text-muted-foreground">
          {cell.reason}
        </span>
      )}
      {cell.description && cell.reason && (
        <span className="block text-xs leading-snug text-muted-foreground">{cell.reason}</span>
      )}
      {cell.warnings.map((w) => (
        <span
          key={w}
          className="flex gap-1 text-xs leading-snug text-amber-700 dark:text-amber-500"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-2.5 shrink-0" />
          {w}
        </span>
      ))}
    </>
  );

  if (isAnchor || isEmpty) {
    return (
      <div className={cn("flex min-h-16 flex-col gap-1 rounded-md border px-2 py-1.5", s.ring)}>{body}</div>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={approved}
      onClick={onToggle}
      className={cn(
        "flex min-h-16 w-full flex-col gap-1 rounded-md border px-2 py-1.5 text-left transition-all",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        s.ring,
        approved ? "ring-2 ring-accent" : "hover:bg-muted/40",
      )}
    >
      {body}
    </button>
  );
}
