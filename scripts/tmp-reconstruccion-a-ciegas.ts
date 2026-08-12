/**
 * FASE 3 — PRUEBA DE RECONSTRUCCIÓN A CIEGAS. SOLO LECTURA (0 escrituras).
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/tmp-reconstruccion-a-ciegas.ts
 *
 * Coge escaleras COMPLETAS del entrenador (10 peldaños), le da al motor solo 3
 * peldaños, le pide los otros 7, y compara contra lo que él escribió.
 *
 * PROCEDENCIA: solo los 2 lotes de origen documentado (2026-05-24 siembra desde
 * su Excel; 2026-08-03 reimportación de carrera MD5-verificada). El filtro es
 * por FILA (`workouts.created_at`), no por bloque — así se caen también las
 * columnas re-sembradas dentro de bloques antiguos (p.ej. carrera Z3, cuyas
 * filas se reescribieron el 2026-08-01/04).
 *
 * DOS PROTOCOLOS, porque no dan lo mismo:
 *   A · interpolación  — anclas N1, N5, N10 (reparte la escalera)
 *   B · extrapolación  — anclas N1, N2, N3 (lo que pidió literalmente el coach)
 *
 * TRAMPAS QUE SE CONTROLAN:
 *   · Un peldaño reconstruido que es COPIA de un ancla y cuya verdad también lo
 *     es no prueba nada: se cuenta aparte como `trivial`.
 *   · No se valida contra contenido generado (ver PROCEDENCIA).
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import {
  buildLadder,
  readShape,
  locateRung,
  LADDER_DOCTRINE,
  type KnownRung,
} from "@/lib/workouts/ladder-grammar";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const DISC: Record<number, DisciplineCode> = { 1: "natacion", 2: "ciclismo", 3: "carrera" };
const ZONE: Record<number, string> = {
  1: "Z1", 2: "Z1", 3: "Z1", 4: "Z2", 5: "Z2", 6: "Z2", 7: "Z3", 8: "Z3", 9: "Z3",
  10: "Z4", 11: "Z4", 12: "Z4", 13: "Z5", 14: "Z5", 15: "Z5", 16: "Z6", 17: "Z6",
  18: "Z6", 19: "Z7", 20: "Z7", 21: "Z7", 22: "Z8", 23: "Z8", 24: "Z8",
};
const TRUSTED = new Set(["2026-05-24", "2026-08-03"]);

interface Rung {
  level: number;
  description: string;
  zoneAmount: number | null;
}
interface Ladder {
  key: string;
  disc: DisciplineCode;
  zone: string;
  obj: number;
  vi: number;
  rungs: Rung[];
}

async function load(): Promise<Ladder[]> {
  const { data: blocks, error } = await db
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, objective_id, level_id");
  if (error) throw error;
  const byId = new Map((blocks ?? []).map((b) => [b.id, b]));
  const map = new Map<string, Rung[]>();
  const meta = new Map<string, { disc: DisciplineCode; zone: string; obj: number; vi: number }>();
  const ids = [...byId.keys()];
  for (let i = 0; i < ids.length; i += 60) {
    const { data: ws, error: e2 } = await db
      .from("workouts")
      .select("block_id, variation_index, description, zone_amount, created_at")
      .in("block_id", ids.slice(i, i + 60));
    if (e2) throw e2;
    for (const w of ws ?? []) {
      if (!TRUSTED.has(String(w.created_at).slice(0, 10))) continue;
      const b = byId.get(w.block_id)!;
      const disc = DISC[b.discipline_id];
      const zone = ZONE[b.zone_id];
      const k = `${disc}|${zone}|o${b.objective_id}|v${w.variation_index}`;
      if (!map.has(k)) {
        map.set(k, []);
        meta.set(k, { disc, zone, obj: b.objective_id, vi: w.variation_index ?? 0 });
      }
      map.get(k)!.push({
        level: b.level_id ?? 0,
        description: w.description ?? "",
        zoneAmount: w.zone_amount === null ? null : Number(w.zone_amount),
      });
    }
  }
  const out: Ladder[] = [];
  for (const [k, rs] of map) {
    rs.sort((a, b) => a.level - b.level);
    if (rs.length !== 10 || rs[0].level !== 1 || rs[9].level !== 10) continue;
    if (rs.some((r) => !r.description.trim())) continue;
    out.push({ key: k, ...meta.get(k)!, rungs: rs });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

/* ── Puntuación ──────────────────────────────────────────────────────────── */

type Verdict = "identico" | "plausible" | "mal" | "abstiene";

function volumeOf(desc: string, disc: DisciplineCode, zone: string): number | null {
  try {
    const p = parseWorkoutDescription(desc, disc);
    const m = measureLevelVolume(p.structure, { cellZone: zone });
    return m.measurable ? m.workAmount : null;
  } catch {
    return null;
  }
}

function judge(
  got: string | null,
  truth: string,
  disc: DisciplineCode,
  zone: string,
): { verdict: Verdict; detail: string } {
  if (got === null) return { verdict: "abstiene", detail: "sin propuesta" };
  const a = readShape(got);
  const b = readShape(truth);
  if (a.text === b.text) return { verdict: "identico", detail: "" };
  if (a.shapeKey !== b.shapeKey) return { verdict: "mal", detail: "forma distinta" };
  if (a.slots.length !== b.slots.length) return { verdict: "mal", detail: "nº de números distinto" };
  // Una muesca de tolerancia por palanca (la rejilla en la que él escribe).
  let offBy = 0;
  const diffs: string[] = [];
  for (let i = 0; i < a.slots.length; i++) {
    const va = a.slots[i].value;
    const vb = b.slots[i].value;
    if (va === vb) continue;
    const q =
      a.slots[i].lever === "nReps" || a.slots[i].lever === "series"
        ? 1
        : a.slots[i].isTime
          ? 15
          : 25;
    diffs.push(`${a.slots[i].lever} ${va}≠${vb}`);
    if (Math.abs(va - vb) > q) offBy += 2;
    else offBy += 1;
  }
  const vA = volumeOf(got, disc, zone);
  const vB = volumeOf(truth, disc, zone);
  const volOk = vA !== null && vB !== null && vB > 0 ? Math.abs(vA / vB - 1) <= 0.1 : false;
  if (offBy <= 2 && volOk) return { verdict: "plausible", detail: diffs.join(", ") };
  return { verdict: "mal", detail: diffs.join(", ") };
}

/* ── Protocolos ──────────────────────────────────────────────────────────── */

type Proto = "A" | "A4" | "B";

interface Result {
  ladder: string;
  protocol: Proto;
  level: number;
  verdict: Verdict;
  trivial: boolean;
  got: string | null;
  truth: string;
  detail: string;
  /** |vol_propuesto / vol_real − 1|; null si alguno no es medible. */
  volErr: number | null;
}

/** ¿Acierta el REPERTORIO de formas, aunque las reparta en otras casillas? */
interface FormScore {
  ladder: string;
  protocol: Proto;
  truthForms: number;
  hitForms: number;
}

function formScore(l: Ladder, anchorLevels: number[], protocol: Proto): FormScore {
  const anchors: KnownRung[] = anchorLevels.map((lv) => ({
    level: lv,
    description: l.rungs.find((r) => r.level === lv)!.description,
  }));
  const built = buildLadder(anchors, {
    levels: { from: 1, to: 10 },
    discipline: l.disc,
    cellZone: l.zone,
  });
  const truthForms = new Set(l.rungs.map((r) => readShape(r.description).text));
  const gotForms = new Set(
    built.map((b) => (b.description === null ? "" : readShape(b.description).text)).filter(Boolean),
  );
  let hit = 0;
  for (const f of truthForms) if (gotForms.has(f)) hit++;
  return { ladder: l.key, protocol, truthForms: truthForms.size, hitForms: hit };
}

function run(l: Ladder, anchorLevels: number[], protocol: Proto): Result[] {
  const anchors: KnownRung[] = anchorLevels.map((lv) => ({
    level: lv,
    description: l.rungs.find((r) => r.level === lv)!.description,
  }));
  const workByLevel: Record<number, number> = {};
  for (const lv of anchorLevels) {
    const za = l.rungs.find((r) => r.level === lv)!.zoneAmount;
    if (za) workByLevel[lv] = za;
  }
  const built = buildLadder(anchors, {
    levels: { from: 1, to: 10 },
    workByLevel,
    discipline: l.disc,
    cellZone: l.zone,
  });
  const anchorTexts = new Set(anchors.map((a) => readShape(a.description).text));
  const out: Result[] = [];
  for (const b of built) {
    if (b.isAnchor) continue;
    const truth = l.rungs.find((r) => r.level === b.level)!.description;
    const { verdict, detail } = judge(b.description, truth, l.disc, l.zone);
    const truthText = readShape(truth).text;
    const trivial = verdict === "identico" && anchorTexts.has(truthText);
    const vG = b.description === null ? null : volumeOf(b.description, l.disc, l.zone);
    const vT = volumeOf(truth, l.disc, l.zone);
    out.push({
      ladder: l.key,
      protocol,
      level: b.level,
      verdict,
      trivial,
      got: b.description,
      truth: truthText,
      detail,
      volErr: vG !== null && vT !== null && vT > 0 ? Math.abs(vG / vT - 1) : null,
    });
  }
  return out;
}

/* ── Informe ─────────────────────────────────────────────────────────────── */

function pct(n: number, d: number) {
  return d === 0 ? "—" : `${((100 * n) / d).toFixed(0)}%`;
}

function tally(rs: Result[]) {
  const t = { identico: 0, plausible: 0, mal: 0, abstiene: 0 };
  for (const r of rs) t[r.verdict]++;
  return t;
}

async function main() {
  const ladders = await load();
  const L: string[] = [];
  const say = (s = "") => L.push(s);

  say(`# Reconstrucción a ciegas — 3 peldaños dados, 7 pedidos`);
  say();
  say(`Escaleras completas de origen documentado: **${ladders.length}**`);
  say(`Doctrina usada: volumeStepRatio=${LADDER_DOCTRINE.volumeStepRatio}, orden=[${LADDER_DOCTRINE.leverOrder.join(", ")}]`);
  say();

  const PROTOS: Array<{ p: Proto; anchors: number[]; label: string }> = [
    { p: "A", anchors: [1, 5, 10], label: "N1, N5, N10 — 3 anclas repartidas (interpolación)" },
    { p: "A4", anchors: [1, 4, 7, 10], label: "N1, N4, N7, N10 — 4 anclas (cuánto ayuda una más)" },
    { p: "B", anchors: [1, 2, 3], label: "N1, N2, N3 — los 3 primeros (extrapolación; el literal del coach)" },
  ];
  const all: Result[] = [];
  const forms: FormScore[] = [];
  for (const l of ladders)
    for (const { p, anchors } of PROTOS) {
      all.push(...run(l, anchors, p));
      forms.push(formScore(l, anchors, p));
    }

  for (const { p, anchors, label } of PROTOS) {
    const rs = all.filter((r) => r.protocol === p);
    const nonTrivial = rs.filter((r) => !r.trivial);
    const t = tally(rs);
    const tn = tally(nonTrivial);
    say(`## Protocolo ${p} — ${label}`);
    say();
    say(`Peldaños pedidos: **${rs.length}** (${ladders.length} escaleras × ${10 - anchors.length})`);
    say();
    say(`| | idénticos | plausibles | mal | se abstiene |`);
    say(`|---|---|---|---|---|`);
    say(`| **todos** | ${t.identico} (${pct(t.identico, rs.length)}) | ${t.plausible} (${pct(t.plausible, rs.length)}) | ${t.mal} (${pct(t.mal, rs.length)}) | ${t.abstiene} (${pct(t.abstiene, rs.length)}) |`);
    say(`| **sin los triviales** (${nonTrivial.length}) | ${tn.identico} (${pct(tn.identico, nonTrivial.length)}) | ${tn.plausible} (${pct(tn.plausible, nonTrivial.length)}) | ${tn.mal} (${pct(tn.mal, nonTrivial.length)}) | ${tn.abstiene} (${pct(tn.abstiene, nonTrivial.length)}) |`);
    say();
    say(`Triviales descontados (acierto por copiar un ancla que la verdad también repetía): **${rs.length - nonTrivial.length}** (${pct(rs.length - nonTrivial.length, rs.length)}).`);
    say();

    // Repertorio de formas y error de volumen — las dos preguntas del coach
    const fs = forms.filter((f) => f.protocol === p);
    const totTruth = fs.reduce((a, f) => a + f.truthForms, 0);
    const totHit = fs.reduce((a, f) => a + f.hitForms, 0);
    say(
      `**Repertorio de formas** (¿produce las mismas formas aunque las reparta en otra casilla?): ${totHit}/${totTruth} = **${pct(totHit, totTruth)}** de las formas que él escribió aparecen en la escalera propuesta.`,
    );
    const errs = rs.map((r) => r.volErr).filter((x): x is number => x !== null).sort((a, b) => a - b);
    const q = (f: number) => (errs.length ? errs[Math.floor(f * (errs.length - 1))] : NaN);
    say(
      `**Volumen en zona** de lo propuesto vs lo real (${errs.length} peldaños medibles): error mediano **${(100 * q(0.5)).toFixed(1)}%** · p75 ${(100 * q(0.75)).toFixed(1)}% · p90 ${(100 * q(0.9)).toFixed(1)}% · dentro de ±10%: **${pct(errs.filter((e) => e <= 0.1).length, errs.length)}**`,
    );
    say();

    // Por peldaño
    say(`| peldaño | idént. | plaus. | mal | abst. |`);
    say(`|---|---|---|---|---|`);
    for (let lv = 1; lv <= 10; lv++) {
      const s = nonTrivial.filter((r) => r.level === lv);
      if (s.length === 0) continue;
      const x = tally(s);
      say(`| N${lv} (${s.length}) | ${pct(x.identico, s.length)} | ${pct(x.plausible, s.length)} | ${pct(x.mal, s.length)} | ${pct(x.abstiene, s.length)} |`);
    }
    say();

    // Por disciplina y zona
    say(`| celda | pedidos (no triviales) | idént. | plaus. | idént+plaus | mal | abst. |`);
    say(`|---|---|---|---|---|---|---|`);
    const cells = new Map<string, Result[]>();
    for (const r of nonTrivial) {
      const [disc, zone] = r.ladder.split("|");
      const k = `${disc} ${zone}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k)!.push(r);
    }
    for (const [k, rs2] of [...cells].sort()) {
      const x = tally(rs2);
      say(
        `| ${k} | ${rs2.length} | ${pct(x.identico, rs2.length)} | ${pct(x.plausible, rs2.length)} | **${pct(x.identico + x.plausible, rs2.length)}** | ${pct(x.mal, rs2.length)} | ${pct(x.abstiene, rs2.length)} |`,
      );
    }
    say();
  }

  /* Muestra cualitativa: la familia de referencia del coach */
  say(`## La familia de referencia del coach, peldaño a peldaño (protocolo A)`);
  const ref = ladders.find((l) => l.key === "natacion|Z6|o3|v1");
  if (ref) {
    const anchors: KnownRung[] = [1, 5, 10].map((lv) => ({
      level: lv,
      description: ref.rungs.find((r) => r.level === lv)!.description,
    }));
    const built = buildLadder(anchors, {
      levels: { from: 1, to: 10 },
      workByLevel: Object.fromEntries(ref.rungs.map((r) => [r.level, r.zoneAmount ?? 0])),
      discipline: ref.disc,
      cellZone: ref.zone,
    });
    say();
    say(`| N | dado / propuesto | ÉL escribió | veredicto |`);
    say(`|---|---|---|---|`);
    for (const b of built) {
      const truth = readShape(ref.rungs.find((r) => r.level === b.level)!.description).text;
      if (b.isAnchor) {
        say(`| N${b.level} | _(ancla)_ \`${b.description}\` | \`${truth}\` | — |`);
        continue;
      }
      const j = judge(b.description, truth, ref.disc, ref.zone);
      say(`| N${b.level} | \`${b.description ?? "—"}\`${b.moved.length ? ` _(${b.moved.join(",")})_` : b.isPlateau ? " _(repite)_" : ""} | \`${truth}\` | **${j.verdict}** ${j.detail} |`);
    }
    say();
    // Paso 2 en vivo: situar un peldaño desconocido
    const probe = ref.rungs.find((r) => r.level === 7)!;
    const placement = locateRung(probe.description, anchors, { discipline: ref.disc, cellZone: ref.zone });
    say(`### Paso 2 en vivo — situar \`${readShape(probe.description).text}\` sabiendo solo N1/N5/N10`);
    say(
      `dureza=${placement.hardness?.toFixed(4) ?? "—"} · volumen-entre-niveles=${placement.levelVolume?.toFixed(4) ?? "—"} · trabajo=${placement.workAmount ?? "—"} · nivel estimado=**N${placement.estimatedLevel ?? "?"}** (real: N7) · entre N${placement.between.below ?? "?"} y N${placement.between.above ?? "?"} · notas: ${placement.notes.join("; ") || "—"}`,
    );
    say();
  }

  /* Los peores casos, para no maquillar */
  say(`## Muestra de fallos (protocolo A, no triviales)`);
  say();
  say(`| escalera | N | propuesto | ÉL escribió | por qué |`);
  say(`|---|---|---|---|---|`);
  for (const r of all.filter((x) => x.protocol === "A" && x.verdict === "mal").slice(0, 25))
    say(`| ${r.ladder} | N${r.level} | \`${r.got ?? "—"}\` | \`${r.truth}\` | ${r.detail} |`);
  say();

  const out = L.join("\n");
  writeFileSync("scripts/_tmp-reconstruccion-a-ciegas.md", out, "utf8");
  console.log(out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
