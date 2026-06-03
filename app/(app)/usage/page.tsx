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

import { UsageKpiCard } from "@/components/usage/usage-kpi-card";
import {
  UsageBreakdownTable,
  type UsageBreakdownRow,
  type UsageKind,
} from "@/components/usage/usage-breakdown-table";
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

interface UsageRow {
  kind: string;
  cost_usd: number | null;
  cost_sonnet_usd: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  created_at: string;
  model: string;
  audio_duration_ms: number | null;
}

interface UsageRowDetail extends UsageRow {
  id: string;
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0.0000";
  if (Math.abs(value) >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toFixed(4)}`;
}

function formatInt(value: number): string {
  return Math.round(value).toLocaleString("es-ES");
}

function formatPct(value: number): string {
  const sign = value > 0 ? "−" : value < 0 ? "+" : "";
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

function modelLabel(key: string): string {
  if (key === "openai/gpt-5") return "GPT-5";
  if (key === "openai/gpt-5-mini") return "GPT-5 mini";
  if (key === "anthropic/claude-sonnet-4-6") return "Claude Sonnet 4.6";
  if (key === "anthropic/claude-sonnet-4-7") return "Claude Sonnet 4.7";
  if (key === "anthropic/claude-haiku-4-5") return "Claude Haiku 4.5";
  if (key === "whisper-1") return "Whisper";
  return key;
}

function isKind(value: string): value is UsageKind {
  return value === "chat" || value === "plan" || value === "voice";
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
  const fromIso = new Date(
    Date.now() - days * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data, error } = await supabase
    .from("ai_usage")
    .select(
      "id, kind, cost_usd, cost_sonnet_usd, prompt_tokens, completion_tokens, created_at, model, audio_duration_ms",
    )
    .eq("user_id", user.id)
    .gte("created_at", fromIso)
    .order("created_at", { ascending: false })
    .limit(2000);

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

  const rows = (data ?? []) as UsageRowDetail[];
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
            con Sonnet 4.6.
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
              chat o el dictado para ver tu consumo.
            </p>
            <div className="mt-2 flex gap-2">
              <Link
                href="/chat"
                className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Ir al chat IA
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
  const breakdownMap = new Map<UsageKind, UsageBreakdownRow>();
  const dailyMap = new Map<string, UsageDailyPoint>();

  for (const r of rows) {
    if (!isKind(r.kind)) continue;
    const realCost = Number(r.cost_usd ?? 0);
    const sonnetCost =
      r.cost_sonnet_usd == null ? null : Number(r.cost_sonnet_usd);

    totalReal += realCost;
    if (sonnetCost != null) {
      totalSonnetIncomplete += sonnetCost;
      totalSonnetMatchedReal += realCost;
    }

    // breakdown
    const existing = breakdownMap.get(r.kind) ?? {
      kind: r.kind,
      calls: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_real: 0,
      cost_sonnet: r.kind === "voice" ? null : 0,
    };
    existing.calls += 1;
    existing.prompt_tokens += r.prompt_tokens ?? 0;
    existing.completion_tokens += r.completion_tokens ?? 0;
    existing.cost_real += realCost;
    if (r.kind !== "voice" && existing.cost_sonnet != null) {
      existing.cost_sonnet += sonnetCost ?? 0;
    }
    breakdownMap.set(r.kind, existing);

    // daily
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

  const breakdown = Array.from(breakdownMap.values());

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
  // coste hipotético Sonnet (mismas filas). El total real incluye voz, pero
  // para el ahorro usamos solo lo comparable (chat/plan).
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
            Últimos {days} días · {totalCalls.toLocaleString("es-ES")} llamadas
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
                    ? "rounded-sm bg-foreground px-3 py-1 font-medium text-background"
                    : "rounded-sm px-3 py-1 text-muted-foreground hover:text-foreground"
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
          label={`Real · ${modelLabel(ACTIVE_MODEL)}`}
          value={formatUsd(totalReal)}
          icon={<CircleDollarSign className="size-4 text-muted-foreground" aria-hidden />}
          hint={`${totalCalls.toLocaleString("es-ES")} llamadas en ${days} días`}
        />
        <UsageKpiCard
          label={`Hipotético · ${modelLabel(COMPARISON_MODEL)}`}
          value={formatUsd(totalSonnetIncomplete)}
          icon={<Sparkles className="size-4 text-muted-foreground" aria-hidden />}
          hint="Mismo volumen de tokens, otro modelo. Voz no se compara."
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

      {/* Breakdown table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Por tipo de uso</CardTitle>
          <CardDescription>
            Voz se factura por minuto de audio (Whisper) y no se compara con
            Sonnet.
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

      {/* Daily chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Coste diario</CardTitle>
          <CardDescription>
            Barra sólida = coste real GPT-5. Línea punteada = coste hipotético
            Sonnet 4.6.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UsageDailyChart points={dailyPoints} formatUsd={formatUsd} />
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
                  <th className="px-4 py-2 font-medium">Tipo</th>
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
                        <Badge variant="outline" className="font-normal">
                          {r.kind}
                        </Badge>
                      </td>
                      <td className="px-4 py-2 text-foreground">
                        {modelLabel(r.model)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {r.kind === "voice"
                          ? r.audio_duration_ms != null
                            ? `${(r.audio_duration_ms / 1000).toFixed(1)}s`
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
