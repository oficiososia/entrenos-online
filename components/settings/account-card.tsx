"use client";

import * as React from "react";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { submitLogoutForm } from "@/lib/auth/logout-form";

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
          onClick={submitLogoutForm}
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
