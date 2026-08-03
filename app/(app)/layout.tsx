import { redirect } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { fetchCurrentAthlete } from "@/lib/athletes/current-athlete";
import { AppShell } from "@/components/layout/app-shell";
import { Header } from "@/components/layout/header";

const CommandPalette = dynamic(
  () => import("@/components/layout/command-palette"),
);

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();

  // Aviso de rol (review 3 §2.3): una cuenta de ATLETA que entra aquí ve toda
  // la superficie de coach y confunde ("la biblioteca vacía era sesión de
  // atleta demo"). La detección sigue el modelo REAL de cuentas (verificado
  // contra la BD): los atletas NO tienen fila en `profiles` — el trigger
  // handle_new_user() los vincula al `athletes` preexistente por email y sale
  // sin crear perfil, así que `profiles.role` nunca vale "athlete" (en BD solo
  // existe 'coach', default 'coach'; los guards de la app aceptan
  // 'coach'/'admin'). Señales, por orden: rol explícito de atleta (por si
  // algún entorno lo sembrara) o SIN perfil pero CON vínculo en athletes
  // (policy athletes_self_read; fetchCurrentAthlete ya cachea la query por
  // request). Un perfil existente con rol null/raro NO dispara el banner.
  // BANNER y no redirect: /perfil cuelga de ESTE mismo layout, así que
  // redirigir crearía un loop.
  const isAthleteAccount =
    profile?.role === "athlete" ||
    (profile === null && (await fetchCurrentAthlete()) !== null);

  const displayName =
    profile?.display_name?.trim() ||
    user.email?.split("@")[0] ||
    "Coach";
  const email = user.email ?? "";

  return (
    <div className="flex min-h-svh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:text-foreground focus:px-3 focus:py-2 focus:rounded-md focus:ring-2 focus:ring-ring"
      >
        Ir al contenido
      </a>

      <AppShell
        displayName={displayName}
        email={email}
        role={profile?.role}
        header={<Header displayName={displayName} email={email} role={profile?.role} />}
      >
        {isAthleteAccount ? (
          // Sticky justo bajo el header (h = --header-height, z-30): visible
          // arriba del contenido aunque se haga scroll, sin taparlo. Capa
          // exterior con bg-background sólido para que el tinte ámbar
          // translúcido no deje leer el contenido a través al hacer scroll.
          <div className="sticky top-[var(--header-height)] z-20 border-b border-amber-500/30 bg-background">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-amber-500/10 px-4 py-2 text-[13px] leading-snug text-amber-700 dark:text-amber-300 lg:px-6">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Estás viendo la app del entrenador con una cuenta de atleta:
                solo verás tus propios datos y las acciones de coach no
                funcionarán.
              </span>
              <Link
                href="/perfil"
                className="font-medium underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-100"
              >
                Ir a mi perfil
              </Link>
            </div>
          </div>
        ) : null}
        {children}
      </AppShell>

      <CommandPalette />
    </div>
  );
}
