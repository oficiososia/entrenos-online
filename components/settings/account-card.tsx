"use client";

import * as React from "react";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";

interface AccountCardProps {
  role: string;
  emailConfirmed: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  coach: "entrenador",
  admin: "administrador",
  athlete: "atleta",
};

export function AccountCard({ role, emailConfirmed }: AccountCardProps) {
  const roleLabel = ROLE_LABELS[role] ?? role;

  // TODO(logout-dedup): duplicado en user-menu.tsx, sidebar-user.tsx y
  // command-palette.tsx. Extraer a `lib/auth/logout-form.ts` o un hook.
  function handleLogout() {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/logout";
    document.body.appendChild(form);
    form.submit();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-foreground">
          Tu cuenta es de tipo{" "}
          <span className="font-medium">{roleLabel}</span>. Email confirmado:{" "}
          <span className="font-medium">{emailConfirmed ? "sí" : "no"}</span>.
        </p>
      </div>

      <div>
        <Button
          type="button"
          variant="destructive"
          onClick={handleLogout}
          className="gap-1.5"
        >
          <LogOut aria-hidden="true" className="size-4" />
          Cerrar sesión
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Para eliminar tu cuenta contacta con el administrador.
      </p>
    </div>
  );
}
