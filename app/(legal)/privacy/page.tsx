import * as React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Política de privacidad — Entrenos Online",
};

export default function PrivacyPage() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        Política de privacidad
      </h1>
      <p className="text-sm text-muted-foreground">
        Pendiente de redactar. Este documento describirá cómo se recogen, usan
        y protegen los datos personales de los usuarios de Entrenos Online.
      </p>
    </div>
  );
}
