import * as React from "react";
import Link from "next/link";

import { requireCoachPage } from "@/lib/auth";
import { formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_MODEL, COMPARISON_MODEL } from "@/lib/ai/pricing";
import { modelLabel, taskLabel, toolLabel } from "@/lib/ai/usage-labels";
import { isMissingColumnError } from "@/lib/ai/usage-recorder";

import { UsageKpiCard } from "@/components/usage/usage-kpi-card";
import {
  UsageBreakdownTable,
  type UsageBreakdownRow,
} from "@/components/usage/usage-breakdown-table";
import {
  UsageModelTable,
  type UsageModelRow,
} from "@/components/usage/usage-model-table";
import {
  UsageDailyChart,
  type UsageDailyPoint,
} from "@/components/usage/usage-daily-chart";

export const metadata = {
  title: "Consumo IA",
};

const RANGE_OPTIONS = [
  { value: "7d", label: "7 días", days: 7 },
  { value: "30d", label: "30 días", days: 30 },
  { value: "90d", label: "90 días", days: 90 },
] as const;
type RangeValue = (typeof RANGE_OPTIONS)[number]["value"];

interface UsageRowDetail {
  id: string;
  kind: string;
  task: string | null;
  tool: string | null;
  cost_usd: number | null;
  cost_sonnet_usd: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  created_at: string;
  model: string;
  audio_duration_ms: number | null;
}

/**
 * Columnas que ya existían antes del desglose por tarea. `task` y `tool` las
 * añade `20260804120000_ai_usage_task_tool.sql`; se piden aparte para poder
 * degradar si la migración todavía no está aplicada (ver la consulta abajo).
 */
const BASE_COLUMNS =
  "id, kind, cost_usd, cost_sonnet_usd, prompt_tokens, completion_tokens, created_at, model, audio_duration_ms";

/**
 * Inicio de la ventana temporal. Vive fuera del componente porque
 * `react-hooks/purity` (React Compiler) marca `Date.now()` llamado durante el
 * render: aquí es inofensivo — es un Server Component asíncrono que se ejecuta
 * una vez por request — pero sacarlo deja la regla contenta sin trucos.
 */
function rangeStartIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Un importe. La CIFRA va en castellano (coma decimal, `formatNumber`) aunque
 * la moneda sea el dólar: esta pantalla la lee el entrenador, no la API.
 *
 * Antes escribía `$5.35` con punto inglés y quedaba en la MISMA FILA que los
 * `480.275` tokens de `formatInt`, que ya usaba el punto como separador de
 * MILLAR español. Dos sistemas en una línea: el peor de los casos, porque el
 * mismo signo significaba dos cosas distintas a cinco centímetros.
 */
function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return `$${formatNumber(0, 4)}`;
  return `$${formatNumber(value, Math.abs(value) >= 1 ? 2 : 4)}`;
}

function formatInt(value: number): string {
  // Con separador de millar SIEMPRE: en es-ES el navegador no agrupa los de 4
  // cifras («5156» junto a «207.625»), y en la misma columna se leen como dos sistemas.
  return Math.round(value).toLocaleString("es-ES", { useGrouping: "always" });
}

/**
 * Formatea un porcentaje CON signo convencional: un valor positivo se muestra
 * con "+" y uno negativo con "−". Se usa en la tarjeta de "Ahorro / Sobre-coste"
 * con `savingPct`, donde positivo = ahorro real (coherente con la etiqueta verde
 * y el icono TrendingDown) y negativo = sobre-coste.
 */
function formatPct(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(value), 1)}%`;
}

interface PageProps {
  searchParams: Promise<{ range?: string }>;
}

export default async function UsagePage({ searchParams }: PageProps) {
  const user = await requireCoachPage();
  const supabase = await createClient();

  const sp = await searchParams;
  const range: RangeValue =
    sp.range === "7d" || sp.range === "30d" || sp.range === "90d"
      ? sp.range
      : "30d";
  const rangeDef = RANGE_OPTIONS.find((r) => r.value === range)!;
  const days = rangeDef.days;
  const fromIso = rangeStartIso(days);

  const baseQuery = (columns: string) =>
    supabase
      .from("ai_usage")
      .select(columns)
      .eq("user_id", user.id)
      .gte("created_at", fromIso)
      .order("created_at", { ascending: false })
      .limit(2000);

  /**
   * DEFENSIVO (patrón 42703 del proyecto): si la migración del desglose aún no
   * está aplicada, pedir `task`/`tool` devuelve `undefined_column` y la página
   * entera se caería. En ese caso repetimos la consulta sin ellas: se sigue
   * viendo el total, el corte por modelo y el diario, y todo el desglose por
   * tarea cae honestamente en "Sin desglose (histórico)".
   */
  let { data, error } = await baseQuery(`${BASE_COLUMNS}, task, tool`);
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await baseQuery(BASE_COLUMNS));
  }

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 px-6 py-6">
        <h1 className="text-[28px] font-bold tracking-[-0.025em] text-foreground">
          Consumo IA
        </h1>
        <p className="border-t border-border pt-4 text-sm text-destructive">
          No se pudo cargar el consumo: {error.message}
        </p>
      </div>
    );
  }

  const rows = ((data ?? []) as unknown as Partial<UsageRowDetail>[]).map(
    (r): UsageRowDetail => ({
      id: String(r.id),
      kind: r.kind ?? "",
      task: r.task ?? null,
      tool: r.tool ?? null,
      cost_usd: r.cost_usd ?? null,
      cost_sonnet_usd: r.cost_sonnet_usd ?? null,
      prompt_tokens: r.prompt_tokens ?? null,
      completion_tokens: r.completion_tokens ?? null,
      created_at: r.created_at ?? new Date().toISOString(),
      model: r.model ?? "",
      audio_duration_ms: r.audio_duration_ms ?? null,
    }),
  );
  const totalCalls = rows.length;

  // Empty state ------------------------------------------------------------
  if (totalCalls === 0) {
    return (
      <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 px-6 py-6">
        <h1 className="text-[28px] font-bold tracking-[-0.025em] text-foreground">
          Consumo IA
        </h1>
        <div className="flex flex-col items-start gap-3 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">
            Aún no hay consultas a la IA en este periodo.
          </p>
          <Link
            href="/library"
            className="touch-target inline-flex items-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            Ir a la biblioteca
          </Link>
        </div>
      </div>
    );
  }

  // Aggregations -----------------------------------------------------------
  let totalReal = 0;
  let totalSonnetIncomplete = 0; // suma solo lo que tiene comparable
  let totalSonnetMatchedReal = 0; // coste real correspondiente a filas comparables
  // Clave `""` = filas sin `task` (históricas). Ojo: la agregación anterior
  // filtraba por un `kind` de tres valores y DESCARTABA en silencio cualquier
  // otra fila — parte de por qué la tabla "solo mostraba chat".
  const taskMap = new Map<string, UsageBreakdownRow>();
  const modelMap = new Map<string, UsageModelRow>();
  const dailyMap = new Map<string, UsageDailyPoint>();

  for (const r of rows) {
    const realCost = Number(r.cost_usd ?? 0);
    const sonnetCost =
      r.cost_sonnet_usd == null ? null : Number(r.cost_sonnet_usd);
    const promptTok = r.prompt_tokens ?? 0;
    const compTok = r.completion_tokens ?? 0;

    totalReal += realCost;
    if (sonnetCost != null) {
      totalSonnetIncomplete += sonnetCost;
      totalSonnetMatchedReal += realCost;
    }

    // ── Desglose por TAREA ────────────────────────────────────────────────
    const taskKey = r.task ?? "";
    const taskRow = taskMap.get(taskKey) ?? {
      task: r.task ?? null,
      calls: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_real: 0,
      cost_sonnet: null,
    };
    taskRow.calls += 1;
    taskRow.prompt_tokens += promptTok;
    taskRow.completion_tokens += compTok;
    taskRow.cost_real += realCost;
    if (sonnetCost != null) {
      taskRow.cost_sonnet = (taskRow.cost_sonnet ?? 0) + sonnetCost;
    }
    taskMap.set(taskKey, taskRow);

    // ── Desglose por MODELO ───────────────────────────────────────────────
    const modelKey = r.model || "desconocido";
    const modelRow = modelMap.get(modelKey) ?? {
      model: modelKey,
      calls: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_real: 0,
    };
    modelRow.calls += 1;
    modelRow.prompt_tokens += promptTok;
    modelRow.completion_tokens += compTok;
    modelRow.cost_real += realCost;
    modelMap.set(modelKey, modelRow);

    // ── Serie diaria ──────────────────────────────────────────────────────
    const day = r.created_at.slice(0, 10);
    const dayBucket = dailyMap.get(day) ?? {
      day,
      real_cost: 0,
      sonnet_cost: 0,
    };
    dayBucket.real_cost += realCost;
    dayBucket.sonnet_cost += sonnetCost ?? 0;
    dailyMap.set(day, dayBucket);
  }

  const breakdown = Array.from(taskMap.values());
  const modelBreakdown = Array.from(modelMap.values());

  // Construir array diario completo (rellenando huecos con 0).
  const dailyPoints: UsageDailyPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyPoints.push(
      dailyMap.get(key) ?? { day: key, real_cost: 0, sonnet_cost: 0 },
    );
  }

  // Ahorro: comparamos el coste real (de las llamadas comparables) frente al
  // coste hipotético Sonnet (mismas filas). El total real incluye voz y
  // embeddings, pero para el ahorro usamos solo lo que genera texto.
  const saving = totalSonnetIncomplete - totalSonnetMatchedReal;
  const savingPct =
    totalSonnetIncomplete > 0
      ? (saving / totalSonnetIncomplete) * 100
      : 0;
  const isSaving = saving > 0;

  // Recent calls (últimas 12).
  const recent = rows.slice(0, 12);

  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-8 px-6 py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-[28px] font-bold tracking-[-0.025em] text-foreground">
          Consumo IA
        </h1>

        {/* Range selector */}
        <div
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1 text-sm"
          role="tablist"
          aria-label="Rango temporal"
        >
          {RANGE_OPTIONS.map((opt) => {
            const isActive = opt.value === range;
            return (
              <Link
                key={opt.value}
                href={`/usage?range=${opt.value}`}
                role="tab"
                aria-selected={isActive}
                className={
                  isActive
                    ? "touch-target inline-flex items-center rounded-md bg-foreground px-4 font-medium text-background"
                    : "touch-target inline-flex items-center rounded-md px-4 text-muted-foreground"
                }
              >
                {opt.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* KPI: una sola banda, sin tarjetas sueltas */}
      <div className="grid grid-cols-1 divide-y divide-border rounded-[10px] border border-border bg-card md:grid-cols-3 md:divide-x md:divide-y-0">
        <UsageKpiCard label="Total del periodo" value={formatUsd(totalReal)} />
        <UsageKpiCard
          label={`Si fuera con ${modelLabel(COMPARISON_MODEL)}`}
          value={formatUsd(totalSonnetIncomplete)}
        />
        <UsageKpiCard
          label={isSaving ? "Ahorro" : "Sobre-coste"}
          value={formatUsd(Math.abs(saving))}
          tone={isSaving ? "positive" : saving < 0 ? "negative" : "neutral"}
          trailing={
            totalSonnetIncomplete > 0 ? formatPct(savingPct) : undefined
          }
        />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-foreground">En qué se gasta</h2>
        <UsageBreakdownTable
          rows={breakdown}
          formatUsd={formatUsd}
          formatInt={formatInt}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-foreground">Por modelo</h2>
        <UsageModelTable
          rows={modelBreakdown}
          formatUsd={formatUsd}
          formatInt={formatInt}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-foreground">Coste diario</h2>
        <UsageDailyChart
          points={dailyPoints}
          formatUsd={formatUsd}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-foreground">Últimas llamadas</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-sm text-muted-foreground">
                <th className="px-2 py-2 font-medium">Cuándo</th>
                <th className="px-2 py-2 font-medium">Tarea</th>
                <th className="px-2 py-2 font-medium">Modelo</th>
                <th className="px-2 py-2 text-right font-medium">Tokens</th>
                <th className="px-2 py-2 text-right font-medium">Coste real</th>
                <th className="px-2 py-2 text-right font-medium">Hip. Sonnet</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => {
                const ts = new Date(r.created_at);
                const promptTok = r.prompt_tokens ?? 0;
                const compTok = r.completion_tokens ?? 0;
                const totalTok = promptTok + compTok;
                const tool = toolLabel(r.tool);
                const isVoice =
                  r.task === "voice_transcription" || r.kind === "voice";
                return (
                  <tr
                    key={r.id}
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="whitespace-nowrap px-2 py-2.5 font-mono tabular-nums text-muted-foreground">
                      {ts.toLocaleDateString("es-ES", { day: "numeric", month: "short" })}{" "}
                      {ts.toLocaleTimeString("es-ES", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-2 py-2.5 text-foreground">
                      {taskLabel(r.task)}
                      {tool ? (
                        <span className="text-muted-foreground"> · {tool}</span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-foreground">
                      {modelLabel(r.model)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                      {isVoice
                        ? r.audio_duration_ms != null
                          ? `${formatNumber(r.audio_duration_ms / 1000, 1)}s`
                          : "—"
                        : formatInt(totalTok)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-foreground">
                      {formatUsd(Number(r.cost_usd ?? 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                      {r.cost_sonnet_usd == null
                        ? "—"
                        : formatUsd(Number(r.cost_sonnet_usd))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
