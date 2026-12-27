"use server";

/**
 * «Ocultar 7 días» del aviso «No entran las actividades de…» de Inicio
 * (`components/intervals/aviso-de-importacion.tsx`). Guarda en una cookie qué
 * vio el entrenador; la regla de cuándo vuelve está en
 * `lib/intervals/estado-de-la-traida.ts` (`sinLoOculto`). Al poner la cookie,
 * Next vuelve a pintar la página y el menú, ya sin él.
 */

import { cookies } from "next/headers";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { COOKIE_AVISO_OCULTO, DIAS_OCULTO, valorDeLoOculto } from "@/lib/intervals/estado-de-la-traida";

const clavesSchema = z.array(z.string().max(20)).min(1).max(500);

export async function ocultarAvisoDeImportacion(claves: string[]): Promise<{ ok: boolean }> {
  const user = await requireCoach();
  const leidas = clavesSchema.safeParse(claves);
  if (!leidas.success) return { ok: false };
  (await cookies()).set(COOKIE_AVISO_OCULTO, valorDeLoOculto(user.id, leidas.data), {
    maxAge: DIAS_OCULTO * 86_400,
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true };
}
