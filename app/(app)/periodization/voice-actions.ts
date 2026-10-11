"use server";

/**
 * Server action que devuelve (o crea) la conversación de IA dedicada al drawer de
 * voz de una periodización (getOrCreateScratchConversation), reutilizando por título
 * para no acumular filas en `ai_conversations`.
 *
 * La llama components/periodization/periodization-voice-drawer.tsx.
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Conversación dedicada para el drawer de voz inline de una periodización.
 *
 * Buscamos (user_id, title) una conversación existente con el título
 * "Periodización · <athleteName>" para reutilizarla y NO acumular filas en
 * `ai_conversations` con cada uso del FAB. Si no existe, la creamos.
 */

const inputSchema = z.object({
  athleteName: z.string().trim().min(1).max(120),
});

export type GetOrCreateScratchResult =
  | { ok: true; conversation_id: string }
  | { ok: false; error: string };

export async function getOrCreateScratchConversation(input: {
  athleteName: string;
}): Promise<GetOrCreateScratchResult> {
  const user = await requireUser();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos no válidos." };
  }

  const title = `Periodización · ${parsed.data.athleteName}`;
  const supabase = await createClient();

  const { data: existing, error: lookupErr } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("user_id", user.id)
    .eq("title", title)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lookupErr) {
    console.error("[getOrCreateScratchConversation] lookup", lookupErr);
    return { ok: false, error: "No hemos podido leer la conversación." };
  }

  if (existing) {
    return { ok: true, conversation_id: existing.id };
  }

  const { data: created, error: insertErr } = await supabase
    .from("ai_conversations")
    .insert({ user_id: user.id, title })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[getOrCreateScratchConversation] insert", insertErr);
    return { ok: false, error: "No hemos podido crear la conversación." };
  }

  return { ok: true, conversation_id: created.id };
}
