import * as React from "react";
import Link from "next/link";
import {
  CircleDollarSign,
  Sparkles,
  TrendingDown,
  TrendingUp,
  LineChart as LineChartIcon,
} from "lucide-react";

import { requireUser } from "@/lib/auth";
import { formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
  return formatNumber(Math.round(value));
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
  const user = await requireUser();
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
        <h1 className="text-2xl font-semibold text-foreground">Consumo IA</h1>
        <Card>
          <CardContent className="p-6">
            <p className="text-sm text-destructive">
              No se pudo cargar el consumo: {error.message}
            </p>
          </CardContent>
        </Card>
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
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Consumo IA
          </h1>
          <p className="text-sm text-muted-foreground">
            Compara lo que estás gastando con GPT-5 frente a lo que costaría
            con {modelLabel(COMPARISON_MODEL)}.
          </p>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-12 text-center">
            <LineChartIcon
              className="size-10 text-muted-foreground"
              aria-hidden
            />
            <h2 className="text-base font-semibold text-foreground">
              Aún no hay datos
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Aún no has hecho consultas a la IA. Vuelve aquí tras usar el
              copiloto de la biblioteca o el dictado para ver tu consumo.
            </p>
            <div className="mt-2 flex gap-2">
              <Link
                href="/library"
                className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Ir a la biblioteca
              </Link>
            </div>
          </CardContent>
        </Card>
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

  // Cuánto del gasto sigue sin clasificar: si es alto, el desglose todavía no
  // dice mucho y conviene que el coach sepa por qué.
  const unclassified = taskMap.get("");
  const unclassifiedShare =
    unclassified && totalReal > 0
      ? (unclassified.cost_real / totalReal) * 100
      : 0;

  // La tarea más cara del periodo — el titular de "¿en qué se me va?".
  const topTask = [...breakdown]
    .filter((t) => t.task != null)
    .sort((a, b) => b.cost_real - a.cost_real)[0];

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
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Consumo IA
          </h1>
          <p className="text-sm text-muted-foreground">
            Últimos {days} días · {formatNumber(totalCalls)} llamadas
            registradas. Comparamos {modelLabel(ACTIVE_MODEL)} (activo) con{" "}
            {modelLabel(COMPARISON_MODEL)} (hipotético) sobre el mismo volumen
            de tokens.
          </p>
        </div>

        {/* Range selector */}
        <div
          className="inline-flex h-9 items-center rounded-md border border-border bg-card p-1 text-sm"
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
                    ? "touch-target rounded-sm bg-foreground px-3 py-1 font-medium text-background"
                    : "touch-target rounded-sm px-3 py-1 text-muted-foreground hover:text-foreground"
                }
              >
                {opt.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <UsageKpiCard
          label="Total del periodo"
          value={formatUsd(totalReal)}
          icon={<CircleDollarSign className="size-4 text-muted-foreground" aria-hidden />}
          hint={
            topTask
              ? `${formatNumber(totalCalls)} llamadas · lo más caro: ${taskLabel(topTask.task)}`
              : `${formatNumber(totalCalls)} llamadas en ${days} días`
          }
        />
        <UsageKpiCard
          label={`Hipotético · ${modelLabel(COMPARISON_MODEL)}`}
          value={formatUsd(totalSonnetIncomplete)}
          icon={<Sparkles className="size-4 text-muted-foreground" aria-hidden />}
          hint="Mismo volumen de tokens, otro modelo. Voz y embeddings no se comparan."
        />
        <UsageKpiCard
          label={isSaving ? "Ahorro" : "Sobre-coste"}
          value={formatUsd(Math.abs(saving))}
          tone={isSaving ? "positive" : saving < 0 ? "negative" : "neutral"}
          icon={isSaving ? <TrendingDown className="size-4 text-muted-foreground" aria-hidden /> : <TrendingUp className="size-4 text-muted-foreground" aria-hidden />}
          trailing={
            totalSonnetIncomplete > 0 ? formatPct(savingPct) : undefined
          }
          hint={
            isSaving
              ? `Cambiar a ${modelLabel(COMPARISON_MODEL)} habría costado más.`
              : saving < 0
                ? `Cambiar a ${modelLabel(COMPARISON_MODEL)} habría costado menos.`
                : "Sin diferencia significativa."
          }
        />
      </div>

      {/* Desglose por tarea — la pregunta "¿en qué se me va el dinero?" */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">En qué se gasta</CardTitle>
          <CardDescription>
            Cada línea es una cosa distinta que hace la IA. La voz se factura
            por minuto de audio (Whisper) y los embeddings por tokens de
            entrada; ninguno de los dos se compara con Sonnet.{" "}
            {/* Esta frase existe porque esta pantalla indujo un diagnóstico
                falso: se contaron las herramientas de aquí y se concluyó que el
                copiloto casi no llamaba a ninguna. Lo que pasa es que «chat» es
                UN coste por turno, aunque el turno use tres herramientas. */}
            <strong>«Chat» es un turno entero</strong>: cuando el copiloto usa
            herramientas que no piden nada a la IA (buscar en tu biblioteca,
            leer una ficha, hacer crecer una rejilla) su trabajo no se cobra
            aparte, va dentro del turno. Esto mide el dinero, no el número de
            cosas que hace.
            {unclassifiedShare > 0 ? (
              <>
                {" "}
                Un {formatNumber(unclassifiedShare)}% del gasto es anterior al
                desglose por tarea y aparece como &laquo;Sin desglose
                (histórico)&raquo;.
              </>
            ) : null}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UsageBreakdownTable
            rows={breakdown}
            formatUsd={formatUsd}
            formatInt={formatInt}
          />
        </CardContent>
      </Card>

      {/* Desglose por modelo */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Por modelo</CardTitle>
          <CardDescription>
            Qué motor ha atendido cada llamada y a qué tarifa. Cada tarea tiene
            asignado su modelo: no se elige por llamada.

            {/* Aquí se imprimía la RUTA DEL FICHERO FUENTE
                (`lib/ai/model-config.ts`). Al entrenador no le dice nada y no
                puede abrirla; y si el fichero se mueve, la pantalla miente. */}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UsageModelTable
            rows={modelBreakdown}
            formatUsd={formatUsd}
            formatInt={formatInt}
          />
        </CardContent>
      </Card>

      {/* Daily chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Coste diario</CardTitle>
          <CardDescription>
            Barra sólida = coste real. Línea punteada = coste hipotético
            Sonnet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UsageDailyChart
            points={dailyPoints}
            formatUsd={formatUsd}
            comparisonModelLabel={modelLabel(COMPARISON_MODEL)}
          />
        </CardContent>
      </Card>

      {/* Recent calls */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimas llamadas</CardTitle>
          <CardDescription>
            Detalle de las {recent.length} más recientes.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Cuando</th>
                  <th className="px-4 py-2 font-medium">Tarea</th>
                  <th className="px-4 py-2 font-medium">Modelo</th>
                  <th className="px-4 py-2 text-right font-medium">
                    Tokens
                  </th>
                  <th className="px-4 py-2 text-right font-medium">
                    Coste real
                  </th>
                  <th className="px-4 py-2 text-right font-medium">
                    Hip. Sonnet
                  </th>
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
                      className="border-b border-border last:border-b-0 hover:bg-muted/40"
                    >
                      <td className="px-4 py-2 font-mono tabular-nums text-muted-foreground">
                        {ts.toLocaleDateString("es-ES")}{" "}
                        {ts.toLocaleTimeString("es-ES", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-2">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-normal">
                            {taskLabel(r.task)}
                          </Badge>
                          {tool ? (
                            <span className="text-xs text-muted-foreground">
                              {tool}
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-foreground">
                        {modelLabel(r.model)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {isVoice
                          ? r.audio_duration_ms != null
                            ? `${formatNumber(r.audio_duration_ms / 1000, 1)}s`
                            : "—"
                          : formatInt(totalTok)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-foreground">
                        {formatUsd(Number(r.cost_usd ?? 0))}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-muted-foreground">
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
        </CardContent>
      </Card>
    </div>
  );
}
