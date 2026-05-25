import * as React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Términos de servicio — Entrenos Online",
};

export default function TermsPage() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        Términos de servicio
      </h1>
      <p className="text-sm text-muted-foreground">
        Pendiente de redactar. Este documento contendrá las condiciones de uso
        de Entrenos Online.
      </p>
    </div>
  );
}
