/**
 * Tests para el layout de la app del coach (layout.tsx) — la puerta de rol
 * (auditoría oct-2026, A3; antes era un banner, review 3 §2.3).
 *
 * El layout es un Server Component async — no se renderiza con Testing
 * Library (mismo criterio que perfil/page.test.ts): se invoca la función y se
 * inspecciona el árbol React devuelto. `@/lib/auth` es el REAL; solo se
 * finge Supabase (sesión y fila de `profiles`).
 *
 * Contrato:
 *  - sin sesión → redirect("/login").
 *  - perfil coach/admin/prueba → pinta la app.
 *  - sin perfil (el caso REAL del atleta: handle_new_user no crea fila en
 *    profiles) o con un rol que no es de entrenador → redirect("/sin-acceso"),
 *    que vive fuera de (app) y de (auth): sin bucle.
 */

import { describe, it, expect, vi, beforeEach } from "vitest"

const redirectMock = vi.fn((path: string) => {
  // Emula el control de flujo real de next/navigation: redirect() lanza.
  throw new Error(`REDIRECT:${path}`)
})
vi.mock("next/navigation", () => ({
  redirect: (path: string) => redirectMock(path),
}))

// Preferencia del lateral (cookie): sin cookie, estado `auto`.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}))

// CommandPalette entra por next/dynamic; con el stub no se importa nada.
vi.mock("next/dynamic", () => ({
  default: () => {
    const DynamicStub = () => null
    return DynamicStub
  },
}))

const sb = vi.hoisted(() => ({
  user: null as { id: string; email: string } | null,
  perfil: null as Record<string, unknown> | null,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      // La sesión sale del JWT verificado en local (`getClaims`, lib/auth.ts).
      getClaims: async () =>
        sb.user
          ? { data: { claims: { sub: sb.user.id, email: sb.user.email, aud: "authenticated" } }, error: null }
          : { data: null, error: null },
      getUser: async () => ({ data: { user: sb.user } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: sb.perfil, error: null }) }),
      }),
    }),
  }),
}))

// Componentes cliente (arrastran base-ui, providers, etc.): stubs
// server-friendly que conservan children en props para poder recorrerlos.
vi.mock("@/components/layout/app-shell", () => ({
  AppShell: (props: Record<string, unknown>) => ({ type: "AppShell", props }),
}))

import AppLayout from "./layout"

const USER = { id: "user-1", email: "miguel@entrenos.test" }
const perfil = (role: string | null) => ({
  id: "user-1",
  display_name: "Miguel",
  role,
  voice_provider: "openai",
  created_at: "2026-01-01",
})

beforeEach(() => {
  vi.clearAllMocks()
  sb.user = USER
  sb.perfil = perfil("coach")
})

function collectText(node: unknown): string {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(collectText).join(" ")
  if (typeof node === "object") {
    const obj = node as { props?: { children?: unknown } }
    return collectText(obj.props?.children)
  }
  return ""
}

const renderLayout = () => AppLayout({ children: "CONTENIDO" })

describe("AppLayout — solo cuentas de entrenador", () => {
  it.each(["coach", "admin", "prueba"])("perfil %s: pinta la app", async (role) => {
    sb.perfil = perfil(role)
    const tree = await renderLayout()
    expect(collectText(tree)).toContain("CONTENIDO")
    expect(redirectMock).not.toHaveBeenCalled()
  })

  it("sin sesión: a /login", async () => {
    sb.user = null
    await expect(renderLayout()).rejects.toThrow("REDIRECT:/login")
  })

  it("sin perfil (cuenta de atleta): a /sin-acceso, sin pintar nada de la app", async () => {
    sb.perfil = null
    await expect(renderLayout()).rejects.toThrow("REDIRECT:/sin-acceso")
  })

  it("rol que no es de entrenador: a /sin-acceso", async () => {
    sb.perfil = perfil("athlete")
    await expect(renderLayout()).rejects.toThrow("REDIRECT:/sin-acceso")
  })
})
