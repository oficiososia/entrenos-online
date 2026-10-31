/**
 * GET /api/export/trainingpeaks/zwo: descarga en formato `.zwo` (o `.txt` si no hay
 * estructura) una sesión, o un `.zip` de un microciclo o una periodización, delegando
 * en lib/export/zwo-export.
 *
 * Lo llama components/export/export-buttons.tsx (URL con query string).
 */

import { NextResponse } from "next/server";

import { coachDeLaRuta } from "@/lib/auth";
import {
  getAssignmentZwo,
  getMicrocycleZwoZip,
  getPeriodizationZwoZip,
} from "@/lib/export/zwo-export";

type ExportType = "periodization" | "microcycle" | "session";

function isExportType(v: string | null): v is ExportType {
  return v === "periodization" || v === "microcycle" || v === "session";
}

/** Sanea un nombre de fichero para la cabecera Content-Disposition. */
function safeFilename(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_");
}

/**
 * GET /api/export/trainingpeaks/zwo?type=<periodization|microcycle|session>&id=<periodizationId>[&microcycle=<id>][&assignment=<id>]
 *
 * Descarga `.zwo` (estructura para importar a la Workout Library de TP) con
 * degradado a texto cuando no hay estructura (natación, libres, sin parsear):
 *  - `session`       → un fichero: `.zwo` o, si se degrada, `.txt`.
 *  - `microcycle`    → un `.zip` con la semana entera (varios `.zwo`/`.txt`).
 *  - `periodization` → un `.zip` con toda la periodización.
 *
 * `id` es SIEMPRE la periodización (ancla de ownership: la lectura pasa por
 * `fetchPeriodizationById`, cubierto por RLS del coach).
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
    return NextResponse.json({ error: "Falta el parámetro 'id'." }, { status: 400 });
  }

  // Sesión suelta: un fichero (.zwo o .txt degradado).
  if (type === "session") {
    const assignmentId = url.searchParams.get("assignment");
    if (!assignmentId) {
      return NextResponse.json(
        { error: "Falta el parámetro 'assignment'." },
        { status: 400 },
      );
    }
    const result = await getAssignmentZwo(periodizationId, assignmentId);
    if (!result) {
      return NextResponse.json({ error: "No encontrado." }, { status: 404 });
    }
    return new NextResponse(result.file.content, {
      status: 200,
      headers: {
        "Content-Type": result.file.contentType,
        "Content-Disposition": `attachment; filename="${safeFilename(result.file.filename)}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // Lote: un .zip.
  const batch =
    type === "microcycle"
      ? await (async () => {
          const microcycleId = url.searchParams.get("microcycle");
          if (!microcycleId) return "missing-microcycle" as const;
          return getMicrocycleZwoZip(periodizationId, microcycleId);
        })()
      : await getPeriodizationZwoZip(periodizationId);

  if (batch === "missing-microcycle") {
    return NextResponse.json(
      { error: "Falta el parámetro 'microcycle'." },
      { status: 400 },
    );
  }
  if (!batch) {
    return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  }

  // Uint8Array como cuerpo binario del zip.
  return new NextResponse(batch.zip as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeFilename(batch.filename)}"`,
      "Cache-Control": "no-store",
    },
  });
}
