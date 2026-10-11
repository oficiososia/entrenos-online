/**
 * Resuelve la ficha de atleta (`athletes.id`) del usuario autenticado, para las
 * pantallas de la app del propio atleta.
 *
 * Lo llaman `app/(app)/layout.tsx`, `app/(app)/perfil/page.tsx` y
 * `app/(app)/perfil/messages-actions.ts`.
 */
import "server-only"

import { cache } from "react"

import { requireUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"

/**
 * Resuelve el athlete asociado al user autenticado (vínculo `athletes.user_id =
 * auth.uid()`). Devuelve `null` si el user no tiene perfil de atleta — esto pasa
 * cuando el user es coach o todavía no ha sido vinculado a una ficha por su
 * entrenador.
 *
 * Memoizado con `React.cache` para no repetir la query entre layout/page/
 * componentes server en el mismo request.
 */
export const fetchCurrentAthlete = cache(
  async (): Promise<{ id: string } | null> => {
    const user = await requireUser()
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("athletes")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle()

    if (error) {
      console.error("[fetchCurrentAthlete]", error)
      return null
    }
    return data ? { id: data.id } : null
  },
)
