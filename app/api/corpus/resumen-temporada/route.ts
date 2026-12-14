/**
 * POST /api/corpus/resumen-temporada `{ temporadaId }`: genera (o regenera) el
 * resumen de UNA temporada pasada del corpus con IA y lo guarda en
 * `corpus_temporadas`. Una temporada por llamada (`maxDuration = 300`: la
 * llamada a gpt-5 tiene 240 s de presupuesto y el resto es leer y escribir).
 *
 * Fina a propósito: valida el borde y delega en `generarResumenDeTemporada`
 * (lib/corpus/resumen-core.ts), que lee con la RLS del entrenador, borra los
 * nombres del roster antes de enviar, registra el uso SIEMPRE (también al
 * fallar) y guarda el resultado. Responde como `suggest-methodology`: un fallo
 * de la IA es un 502 con `{ error, message }` ya traducido para el entrenador.
 *
 * Lo llama por fetch components/athletes/temporadas-pasadas/tabla-temporadas-pasadas.tsx.
 */

import { z } from "zod";

import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import { mensajeDeFormulario } from "@/lib/errores";
import { generarResumenDeTemporada } from "@/lib/corpus/resumen-core";

export const maxDuration = 300;

const Entrada = z.object({ temporadaId: z.string().uuid() });

export async function POST(req: Request) {
  // Solo entrenadores (auditoría oct-2026, A3): 403 a una cuenta de atleta.
  const puerta = await coachDeLaRuta({ sinSesion: "login" });
  if (puerta.respuesta) return puerta.respuesta;
  const user = puerta.user;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "entrada", message: "JSON inválido." }, { status: 400 });
  }
  const parsed = Entrada.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "entrada", message: mensajeDeFormulario(parsed.error) }, { status: 400 });
  }

  const supabase = await createClient();
  // Cuota PERSISTENTE por entrenador (auditoría ronda 2, R2-M2). Con
  // `message`, que es lo que pinta la tabla de temporadas pasadas.
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return Response.json({ error: "cuota", message: cuota }, { status: 429 });

  const r = await generarResumenDeTemporada(supabase, {
    temporadaId: parsed.data.temporadaId,
    coachId: user.id,
  });

  if (r.ok) {
    return Response.json({ ok: true, resumen: r.resumen, coste_usd: r.costeUsd, modelo: r.modelo });
  }
  return Response.json({ error: r.codigo, message: r.mensaje, coste_usd: r.costeUsd }, { status: r.status });
}
