"use client";

import * as React from "react";
import { LogOut } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { FilaDeLista, ListaAgrupada } from "@/components/ui/lista-agrupada";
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

  // La lista agrupada de iOS (barrido de estilo, 21-dic-2026): los datos de
  // la cuenta en una tarjeta y «Cerrar sesión» como fila roja en la suya.
  return (
    <div className="flex flex-col gap-5">
      <ListaAgrupada titulo="Cuenta">
        <FilaDeLista etiqueta="Tipo de cuenta" valor={<span className="capitalize">{roleLabel}</span>} />
        <FilaDeLista
          etiqueta="Email confirmado"
          valor={<Badge variant={emailConfirmed ? "exito" : "aviso"}>{emailConfirmed ? "Sí" : "No"}</Badge>}
        />
      </ListaAgrupada>

      <ListaAgrupada pie="Para eliminar tu cuenta contacta con el administrador.">
        <button
          type="button"
          onClick={submitLogoutForm}
          className="foco flex min-h-[50px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-destructive transition-colors hover:bg-destructive/10"
        >
          <LogOut aria-hidden="true" className="size-4" />
          Cerrar sesión
        </button>
      </ListaAgrupada>
    </div>
  );
}
