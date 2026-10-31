/**
 * GET /api/export/trainingpeaks: descarga la exportación de una periodización, un
 * microciclo o una sesión (`type`) en el formato de TrainingPeaks, delegando en
 * lib/export.
 *
 * Lo llama components/export/export-buttons.tsx (URL con query string).
 */

import { NextResponse } from "next/server";

import { coachDeLaRuta } from "@/lib/auth";
import {
  getMicrocycleExport,
  getPeriodizationExport,
  getSessionExport,
  type ExportResult,
} from "@/lib/export/export-queries";

type ExportType = "periodization" | "microcycle" | "session";

function isExportType(v: string | null): v is ExportType {
  return v === "periodization" || v === "microcycle" || v === "session";
}

/**
 * GET /api/export/trainingpeaks?type=<periodization|microcycle|session>&id=<periodizationId>[&microcycle=<id>][&assignment=<id>]
 *
 * `id` es SIEMPRE el id de la periodización (ancla de ownership: la lectura
 * pasa por `fetchPeriodizationById`, que está cubierto por RLS del coach).
 * Para `microcycle` se pasa además `microcycle=<microcycleId>`; para `session`
 * se pasa `assignment=<assignmentId>`.
 */
export async function GET(request: Request): Promise<Response> {
  // Solo entrenadores (auditoría oct-2026, A3): 401 sin sesión, 403 a un atleta.
  const puerta = await coachDeLaRuta();
  if (puerta.respuesta) return puerta.respuesta;

  const url = new URL(request.url);
  const type = url.searchParams.get("type");
  const periodizationId = url.searchParams.get("id");

  if (!isExportType(type)) {
    return NextResponse.json(
      { error: "Parámetro 'type' inválido." },
      { status: 400 },
    );
  }
  if (!periodizationId) {
    return NextResponse.json(
      { error: "Falta el parámetro 'id'." },
      { status: 400 },
    );
  }

  let result: ExportResult | null = null;

  if (type === "periodization") {
    result = await getPeriodizationExport(periodizationId);
  } else if (type === "microcycle") {
    const microcycleId = url.searchParams.get("microcycle");
    if (!microcycleId) {
      return NextResponse.json(
        { error: "Falta el parámetro 'microcycle'." },
        { status: 400 },
      );
    }
    result = await getMicrocycleExport(periodizationId, microcycleId);
  } else {
    const assignmentId = url.searchParams.get("assignment");
    if (!assignmentId) {
      return NextResponse.json(
        { error: "Falta el parámetro 'assignment'." },
        { status: 400 },
      );
    }
    result = await getSessionExport(periodizationId, assignmentId);
  }

  if (!result) {
    // RLS o id inexistente → 404 (no revelar existencia ajena).
    return NextResponse.json(
      { error: "No encontrado." },
      { status: 404 },
    );
  }

  // BOM UTF-8 para que Excel/TP interpreten acentos correctamente.
  const body = `﻿${result.csv}`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
