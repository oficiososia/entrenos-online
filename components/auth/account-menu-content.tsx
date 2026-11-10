"use client";

import * as React from "react";
import Link from "next/link";
import { FileText, LogOut, Settings as SettingsIcon, User as UserIcon } from "lucide-react";

import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { TEXTOS_LEGALES } from "@/components/legal/enlaces-legales";
import { submitLogoutForm } from "@/lib/auth/logout-form";

interface AccountMenuContentProps {
  displayName: string;
  email: string;
  /** Alineación/lado del popover: hacia arriba con el lateral desplegado,
   * hacia la derecha en el carril de iconos. */
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  /**
   * `profiles.role` de la cuenta. Decide a DÓNDE lleva el ítem de cuenta (ver
   * el bloque de abajo). Una cuenta de atleta no tiene fila en `profiles`, así
   * que aquí llega `null`/`undefined` — el mismo criterio que ya usa
   * `sidebar-content.tsx` para filtrar los ítems de navegación por rol.
   */
  role?: string | null;
}

/** Los roles que tienen ficha propia en `profiles` (no son atletas): incluye el rol de prueba, que entra como entrenador. */
const ROLES_DE_COACH = new Set(["coach", "admin", "prueba"]);

/**
 * Contenido del menú de cuenta (nombre+email, «Tu cuenta»/«Tu perfil»,
 * Privacidad · Términos · Aviso legal, «Cerrar sesión»). Lo abre un único botón: la cuenta al pie del lateral
 * (`components/layout/sidebar-user.tsx`), desplegado o como iniciales en el
 * carril de iconos. Hubo un segundo botón en la barra superior, que repetía
 * lo mismo arriba a la derecha; se fue con ella.
 *
 * EL ÍTEM DE CUENTA DEPENDE DEL ROL, y no por gusto: "Mi perfil" llevaba
 * SIEMPRE a `/perfil`, que es la superficie del ATLETA. Un entrenador que lo
 * pulsaba aterrizaba en una pantalla sin un solo control que le decía
 * «contacta con tu entrenador para que te vincule» — la app mandando al
 * entrenador a hablar con su entrenador. Su sitio es `/settings`, que tiene la
 * tarjeta «Perfil» donde edita su nombre. El atleta (sin fila en `profiles`)
 * sigue yendo a `/perfil`, que es suya.
 */
export function AccountMenuContent({
  displayName,
  email,
  align = "end",
  side,
  role,
}: AccountMenuContentProps) {
  const esCoach = ROLES_DE_COACH.has(role ?? "");
  return (
    <DropdownMenuContent align={align} side={side} className="min-w-56">
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <div className="flex flex-col">
            <span className="text-sm font-medium text-foreground">
              {displayName}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {email}
            </span>
          </div>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      {esCoach ? (
        <DropdownMenuItem render={<Link href="/settings" />}>
          <SettingsIcon className="size-4" />
          Tu cuenta
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem render={<Link href="/perfil" />}>
          <UserIcon className="size-4" />
          Tu perfil
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      {/* Privacidad, términos y aviso legal (auditoría 10-nov-2026, R-08):
          redirigen a los textos de Nexo, el único sitio donde viven. */}
      <DropdownMenuGroup>
        {TEXTOS_LEGALES.map((t) => (
          <DropdownMenuItem key={t.href} render={<a href={t.href} />}>
            <FileText className="size-4" />
            {t.texto}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={submitLogoutForm}>
        <LogOut className="size-4" />
        Cerrar sesión
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
