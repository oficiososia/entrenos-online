/**
 * report.ts — Markdown report generator for D4.3 eval.
 *
 * Writes to reports/eval-d4.3-{YYYY-MM-DD-HHmm}.md
 */

import fs from "node:fs";
import path from "node:path";
import type { HardCheckResult } from "./validators/hard-checks";
import type { JudgeResult } from "./validators/llm-judge";
import type { CleanupResult } from "./cleanup";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ScenarioResult {
  id: string;
  mode: "micro" | "meso" | "macro";
  description: string;
  tags: string[];
  input: unknown;
  output: unknown;
  hard_checks: HardCheckResult;
  judge: JudgeResult | null;
  latency_ms: number;
  tokens_in: number;
  tokens_out: number;
  error?: string;
  expected_error?: string;
  /** true if scenario expected an error and got it correctly */
  error_scenario_passed?: boolean;
}

export interface EvalSummary {
  timestamp: string;
  scenarios: ScenarioResult[];
  total_latency_ms: number;
  total_tokens_in: number;
  total_tokens_out: number;
  cleanup: CleanupResult;
}

// ─── Report writer ────────────────────────────────────────────────────────────

export function writeReport(summary: EvalSummary): string {
  const lines: string[] = [];
  const ts = summary.timestamp;

  // ── Header ────────────────────────────────────────────────────────────────
  lines.push(`# Eval D4.3 — ${ts}`);
  lines.push("");

  // ── Executive summary ─────────────────────────────────────────────────────
  const total = summary.scenarios.length;
  const hardPassCount = summary.scenarios.filter(
    (s) => s.hard_checks.passed || s.error_scenario_passed,
  ).length;
  const judgeResults = summary.scenarios
    .filter((s) => s.judge !== null)
    .map((s) => s.judge!.overall);
  const judgeAvg =
    judgeResults.length > 0
      ? (judgeResults.reduce((a, b) => a + b, 0) / judgeResults.length).toFixed(1)
      : "N/A";

  const totalLatencySec = (summary.total_latency_ms / 1000).toFixed(1);

  lines.push("## Resumen ejecutivo");
  lines.push("");
  lines.push(`- Scenarios ejecutados: **${total}**`);
  lines.push(
    `- Hard validators PASS: **${hardPassCount}/${total}** (${((hardPassCount / total) * 100).toFixed(0)}%)`,
  );
  lines.push(`- Judge overall promedio: **${judgeAvg}/10** (${judgeResults.length} evaluados)`);
  lines.push(`- Latencia total: **${totalLatencySec}s**`);
  lines.push(
    `- Tokens totales: **${summary.total_tokens_in.toLocaleString()} in / ${summary.total_tokens_out.toLocaleString()} out**`,
  );
  lines.push("");

  // Top issues
  const allFailures = summary.scenarios.flatMap((s) => s.hard_checks.failures);
  if (allFailures.length > 0) {
    lines.push("**Top issues detectados (hard checks):**");
    const failureCounts = new Map<string, number>();
    for (const f of allFailures) {
      const key = f.split(":")[0] ?? f;
      failureCounts.set(key, (failureCounts.get(key) ?? 0) + 1);
    }
    const sorted = [...failureCounts.entries()].sort((a, b) => b[1] - a[1]);
    for (const [key, count] of sorted.slice(0, 5)) {
      lines.push(`- ${key} (${count}x)`);
    }
  } else {
    lines.push("**Hard checks: todos pasaron.**");
  }
  lines.push("");

  // ── Summary table ─────────────────────────────────────────────────────────
  lines.push("## Tabla resumen");
  lines.push("");
  lines.push("| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |");
  lines.push("|---|---|---|---|---|---|---|");

  for (const s of summary.scenarios) {
    const hardIcon = s.error_scenario_passed
      ? "PASS (err)"
      : s.hard_checks.passed
        ? "PASS"
        : `FAIL (${s.hard_checks.failures.length})`;
    const judgeScore = s.judge ? `${s.judge.overall}/10` : s.error ? "skip" : "N/A";
    const lat = `${(s.latency_ms / 1000).toFixed(1)}s`;
    const tok = `${(s.tokens_in + s.tokens_out).toLocaleString()}`;
    const tags = s.tags.slice(0, 3).join(", ");
    lines.push(
      `| ${s.id} | ${s.mode} | ${hardIcon} | ${judgeScore} | ${lat} | ${tok} | ${tags} |`,
    );
  }
  lines.push("");

  // ── Detail per scenario ───────────────────────────────────────────────────
  lines.push("## Detalle por scenario");
  lines.push("");

  for (const s of summary.scenarios) {
    lines.push(`### ${s.id} — ${s.description}`);
    lines.push("");
    lines.push(`**Tags**: ${s.tags.join(", ")}`);
    lines.push(`**Modo**: ${s.mode} | **Latencia**: ${(s.latency_ms / 1000).toFixed(1)}s | **Tokens**: ${s.tokens_in}in / ${s.tokens_out}out`);
    lines.push("");

    lines.push("**Input** (compacto):");
    lines.push("```json");
    lines.push(JSON.stringify(s.input, null, 2).slice(0, 600) + (JSON.stringify(s.input).length > 600 ? "\n..." : ""));
    lines.push("```");
    lines.push("");

    if (s.error) {
      lines.push(`**Error**: \`${s.error}\``);
      if (s.expected_error) {
        lines.push(`**Esperado**: OrchestrateError('${s.expected_error}')`);
        lines.push(
          s.error_scenario_passed
            ? "**Resultado**: CORRECTO — error esperado recibido"
            : "**Resultado**: INCORRECTO — error no coincide",
        );
      }
    } else {
      lines.push("**Output** (compacto):");
      lines.push("```json");
      const outStr = s.output != null ? JSON.stringify(s.output, null, 2) : "(no output)";
      lines.push(outStr.slice(0, 1000) + (outStr.length > 1000 ? "\n..." : ""));
      lines.push("```");
    }
    lines.push("");

    // Hard checks
    lines.push("**Hard checks**:");
    if (s.error_scenario_passed) {
      lines.push("- PASS — error esperado recibido correctamente");
    } else if (s.hard_checks.passed) {
      lines.push(`- PASS — ${s.hard_checks.checks_run.length} checks ejecutados`);
    } else {
      lines.push(`- FAIL — ${s.hard_checks.failures.length} fallo(s):`);
      for (const f of s.hard_checks.failures) {
        lines.push(`  - \`${f}\``);
      }
    }
    lines.push("");

    // LLM judge
    if (s.judge) {
      const j = s.judge;
      lines.push("**Judge**:");
      lines.push(`- Coherencia: **${j.coherencia.score}/10** — "${j.coherencia.comentario}"`);
      lines.push(`- Metodología: **${j.metodologia.score}/10** — "${j.metodologia.comentario}"`);
      lines.push(`- Apropiado: **${j.apropiado.score}/10** — "${j.apropiado.comentario}"`);
      lines.push(`- Rationale: **${j.rationale.score}/10** — "${j.rationale.comentario}"`);
      lines.push(`- **Overall: ${j.overall}/10**`);
      lines.push(`- Punto fuerte: ${j.punto_fuerte}`);
      lines.push(`- Punto débil: ${j.punto_debil}`);
      lines.push(`- **Qué pulir**: ${j.que_pulir}`);
    } else if (!s.expected_error) {
      lines.push("**Judge**: no disponible (fallo o timeout)");
    }
    lines.push("");
    lines.push("---");
    lines.push("");
  }

  // ── Top 5 things to improve ───────────────────────────────────────────────
  lines.push("## Top 5 cosas a pulir (agregado de los `que_pulir`)");
  lines.push("");
  const quePulirList = summary.scenarios
    .filter((s) => s.judge !== null)
    .map((s, i) => `**[${s.id}]** ${s.judge!.que_pulir}`);

  if (quePulirList.length === 0) {
    lines.push("_No hay evaluaciones de LLM-judge disponibles._");
  } else {
    for (const item of quePulirList.slice(0, 5)) {
      lines.push(`${item}`);
      lines.push("");
    }
  }
  lines.push("");

  // ── Failure patterns ──────────────────────────────────────────────────────
  lines.push("## Patrones de fallo");
  lines.push("");
  const failedScenarios = summary.scenarios.filter(
    (s) => !s.hard_checks.passed && !s.error_scenario_passed,
  );
  if (failedScenarios.length === 0) {
    lines.push("_Ningún hard check fallido._");
  } else {
    // Group by failure prefix
    const patterns = new Map<string, string[]>();
    for (const s of failedScenarios) {
      for (const f of s.hard_checks.failures) {
        const prefix = f.split(":")[0] ?? f;
        if (!patterns.has(prefix)) patterns.set(prefix, []);
        patterns.get(prefix)!.push(s.id);
      }
    }
    for (const [pattern, ids] of patterns) {
      lines.push(`- **${pattern}** afecta a: ${ids.join(", ")}`);
    }
  }
  lines.push("");

  // ── Cleanup ───────────────────────────────────────────────────────────────
  lines.push("## Cleanup");
  lines.push("");
  lines.push(`- Periodizaciones borradas: ${summary.cleanup.periodizations_deleted}`);
  lines.push(`- Mesociclos borrados: ${summary.cleanup.mesocycles_deleted}`);
  lines.push(`- Microciclos borrados: ${summary.cleanup.microcycles_deleted}`);
  lines.push(`- Assignments borrados: ${summary.cleanup.assignments_deleted}`);
  lines.push(`- Proposals borradas: ${summary.cleanup.proposals_deleted}`);
  if (summary.cleanup.skipped_unknown_ids.length > 0) {
    lines.push(`- **IDs omitidos (fuera del contexto del harness)**: ${summary.cleanup.skipped_unknown_ids.join(", ")}`);
  }
  if (summary.cleanup.errors.length > 0) {
    lines.push(`- **Errores de cleanup**: ${summary.cleanup.errors.join("; ")}`);
  }
  lines.push("");
  lines.push(`_Generado: ${ts}_`);

  return lines.join("\n");
}

// ─── File writer ──────────────────────────────────────────────────────────────

export function saveReport(content: string, timestamp: string): string {
  const reportsDir = path.resolve(process.cwd(), "reports");
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }
  // Sanitize timestamp for filename
  const slug = timestamp.replace(/[: ]/g, "-").replace(/[^a-zA-Z0-9-]/g, "");
  const filename = `eval-d4.3-${slug}.md`;
  const filepath = path.join(reportsDir, filename);
  fs.writeFileSync(filepath, content, "utf-8");
  return filepath;
}
