/**
 * EL GUARDADO DE UN UMBRAL por disciplina (natación, ciclismo, carrera): el
 * ÚNICO camino, lo use la tarjeta «Umbrales» (`upsertAthleteThreshold`, vía
 * adoptar una propuesta del atleta incluida) o el relleno de los umbrales de
 * hoy desde el histórico (`rellenar-hoy-del-historico.ts`). Una sola
 * escritura alimenta a los DOS consumidores del mismo concepto (Hallazgo #8):
 *
 *   1. `athlete_thresholds` (por disciplina) → zonas Z1-Z8.
 *   2. `athlete_physiology` (fila única) → TSS/PMC, por el espejo
 *      `buildPhysiologyMirror` (`threshold-sync.ts`).
 *
 * Y, con el espejo escrito, deja la foto con fecha (`fecharUmbral`) y recalcula
 * el TSS (`recalcularTssDelAtleta`), salvo que quien llama lo vaya a hacer él
 * al final (`recalcular: false`: el relleno del histórico guarda varios
 * umbrales seguidos y recalcula UNA vez). El espejo solo escribe valores NO
 * nulos: nunca borra un dato de TSS que ya existiera.
 *
 * LA BICI ES UN VALOR EN VATIOS (decisión del entrenador, 21-oct):
 * `athlete_physiology.ftp_watts` es EL FTP —el TSS y las zonas lo leen—. Si
 * el guardado trae vatios y no trae W/kg (atleta sin peso), solo se escribe
 * ese valor (`guardarFtpSoloVatios`): `athlete_thresholds` guarda el W/kg
 * derivado y sin peso no hay con qué calcularlo, así que no se inventa. Las
 * zonas salen igualmente, en vatios.
 *
 * Recibe el cliente. Lo llaman `app/(app)/athletes/actions.ts`
 * (`upsertAthleteThreshold`) y `lib/athletes/rellenar-hoy-del-historico.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { DISCIPLINE_KIND_BY_ID } from "@/lib/zones";
import { recalcularTssDelAtleta } from "./recalcular-tss";
import {
  buildPhysiologyMirror,
  type PhysiologyMirrorPatch,
  type TssRecalculo,
} from "./threshold-sync";
import { esColumnaDelTss, mensajeSinFechar } from "./umbrales-con-fecha";
import { fecharUmbral } from "./umbrales-con-fecha-core";

export interface UmbralAGuardar {
  athleteId: string;
  disciplineId: number;
  thresholdPaceSeconds: number | null;
  thresholdCyclingDecimal: number | null;
  /** Ciclismo: FTP en vatios (si falta se deriva de W/kg × peso). */
  cyclingWatts: number | null;
  notes: string | null;
  /** Quien escribe (`athlete_physiology.updated_by`). */
  userId: string | null;
  /** Desde qué día vale (YYYY-MM-DD, ya validado). Ausente = hoy. */
  vigenteDesde?: string | null;
  /** `false` = no recalcular el TSS (lo hará quien llama). Por defecto sí. */
  recalcular?: boolean;
}

export type ResultadoGuardarUmbral =
  | { ok: true; tss: TssRecalculo }
  | { ok: false; error: string };

const TSS_NO_RECALCULADO: TssRecalculo = {
  estado: "sin_cambio",
  motivo: "el recálculo lo hace quien guarda, al final.",
};

/** El espejo a `athlete_physiology`, la foto con fecha y el recálculo del TSS. */
async function espejarYRecalcular(
  supabase: SupabaseClient<Database>,
  e: { athleteId: string; userId: string | null; patch: PhysiologyMirrorPatch; vigenteDesde?: string | null; recalcular?: boolean; motivo: string },
): Promise<ResultadoGuardarUmbral> {
  const { error: mirrorErr } = await supabase.from("athlete_physiology").upsert(
    {
      athlete_id: e.athleteId,
      ...e.patch,
      updated_at: new Date().toISOString(),
      ...(e.userId ? { updated_by: e.userId } : {}),
    },
    { onConflict: "athlete_id" },
  );
  if (mirrorErr) {
    console.error("[guardarUmbral:mirror]", mirrorErr);
    return {
      ok: false,
      error:
        "El umbral se guardó, pero no hemos podido sincronizarlo para TSS/PMC. Guarda de nuevo para reintentar.",
    };
  }

  const fechada = await fecharUmbral(supabase, e.athleteId, e.vigenteDesde, Object.keys(e.patch).filter(esColumnaDelTss));
  if (!fechada.ok) {
    return { ok: false, error: mensajeSinFechar("El umbral", e.vigenteDesde as string) };
  }

  if (e.recalcular === false) return { ok: true, tss: TSS_NO_RECALCULADO };
  return { ok: true, tss: await recalcularTssDelAtleta(supabase, e.athleteId, e.motivo) };
}

export async function guardarUmbral(
  supabase: SupabaseClient<Database>,
  u: UmbralAGuardar,
): Promise<ResultadoGuardarUmbral> {
  // Bici en vatios y sin W/kg: el FTP es solo el valor en vatios.
  if (
    DISCIPLINE_KIND_BY_ID[u.disciplineId] === "ciclismo" &&
    u.thresholdCyclingDecimal == null &&
    u.cyclingWatts != null
  ) {
    return guardarFtpSoloVatios(supabase, {
      athleteId: u.athleteId,
      watts: u.cyclingWatts,
      userId: u.userId,
      vigenteDesde: u.vigenteDesde,
      recalcular: u.recalcular,
    });
  }

  const { error } = await supabase.from("athlete_thresholds").upsert(
    {
      athlete_id: u.athleteId,
      discipline_id: u.disciplineId,
      threshold_pace_seconds: u.thresholdPaceSeconds,
      threshold_cycling_decimal: u.thresholdCyclingDecimal,
      notes: u.notes,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "athlete_id,discipline_id" },
  );
  if (error) {
    console.error("[guardarUmbral]", error);
    return { ok: false, error: "No hemos podido guardar el umbral." };
  }

  const code = DISCIPLINE_KIND_BY_ID[u.disciplineId];
  if (!code) {
    return { ok: true, tss: { estado: "sin_cambio", motivo: "esta disciplina no alimenta el TSS." } };
  }

  // El peso solo hace falta para derivar vatios cuando no llegan explícitos.
  let bodyWeightKg: number | null = null;
  if (code === "ciclismo" && u.cyclingWatts == null) {
    const { data: athleteRow } = await supabase
      .from("athletes")
      .select("body_weight_kg")
      .eq("id", u.athleteId)
      .maybeSingle();
    bodyWeightKg = athleteRow?.body_weight_kg ?? null;
  }

  const patch = buildPhysiologyMirror({
    code,
    thresholdPaceSeconds: u.thresholdPaceSeconds,
    thresholdCyclingDecimal: u.thresholdCyclingDecimal,
    cyclingWatts: u.cyclingWatts,
    bodyWeightKg,
  });
  if ((Object.values(patch)[0] ?? null) == null) {
    return {
      ok: true,
      tss: {
        estado: "sin_cambio",
        motivo: "falta el peso del atleta para pasar los W/kg a vatios. Ponle peso o escribe el FTP en vatios.",
      },
    };
  }
  return espejarYRecalcular(supabase, {
    athleteId: u.athleteId,
    userId: u.userId,
    patch,
    vigenteDesde: u.vigenteDesde,
    recalcular: u.recalcular,
    motivo: "upsertAthleteThreshold",
  });
}

/** El FTP en vatios, solo en el espejo del TSS (sin W/kg: atleta sin peso). */
export async function guardarFtpSoloVatios(
  supabase: SupabaseClient<Database>,
  e: { athleteId: string; watts: number; userId: string | null; vigenteDesde?: string | null; recalcular?: boolean },
): Promise<ResultadoGuardarUmbral> {
  return espejarYRecalcular(supabase, {
    athleteId: e.athleteId,
    userId: e.userId,
    patch: { ftp_watts: e.watts },
    vigenteDesde: e.vigenteDesde,
    recalcular: e.recalcular,
    motivo: "guardarFtpSoloVatios",
  });
}
