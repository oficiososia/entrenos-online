import * as React from "react";
import Link from "next/link";

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <Link
        href="/"
        className="touch-target text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        ← Volver al inicio
      </Link>
      {children}
    </div>
  );
}
