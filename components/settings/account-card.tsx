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
      <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted-foreground">Tipo de cuenta</dt>
        <dd className="font-medium capitalize text-foreground">{roleLabel}</dd>
        <dt className="text-muted-foreground">Email confirmado</dt>
        <dd className="font-medium text-foreground">{emailConfirmed ? "Sí" : "No"}</dd>
      </dl>

      <div>
        <Button
          type="button"
          variant="destructive"
          onClick={submitLogoutForm}
          className="min-h-11 gap-1.5"
        >
          <LogOut aria-hidden="true" className="size-4" />
          Cerrar sesión
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">
        Para eliminar tu cuenta contacta con el administrador.
      </p>
    </div>
  );
}
