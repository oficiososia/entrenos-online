import Link from "next/link";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FILTROS, fechaHora, leerFiltro } from "@/lib/sugerencias/sugerencias";
import { MAX_FILAS, leerSugerenciasDeMisAtletas } from "@/lib/sugerencias/sugerencias-queries";
import { cn } from "@/lib/utils";

export const metadata = { title: "Mejoras de los atletas" };

/**
 * TEMPORAL — «Mejoras de los atletas» (QUITAR-SUGERENCIAS.md): los fallos e
 * ideas que mandan desde Nexo. Solo lectura, tabla densa, filtro por tipo.
 */
export default async function SugerenciasPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  await requireCoachPage();
  const filtro = leerFiltro((await searchParams).tipo);
  const supabase = await createClient();
  const lectura = await leerSugerenciasDeMisAtletas(supabase, filtro);

  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-4">
        <h1 className="text-[28px] font-bold tracking-[-0.025em] text-foreground">Mejoras de los atletas</h1>
        <nav aria-label="Tipo" className="flex gap-1">
          {FILTROS.map((f) => (
            <Link
              key={f.id}
              href={f.id === "todas" ? "/sugerencias" : `/sugerencias?tipo=${f.id}`}
              aria-current={filtro === f.id ? "page" : undefined}
              className={cn(
                "touch-target inline-flex items-center rounded-md px-3 text-sm font-medium transition-colors",
                filtro === f.id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {f.etiqueta}
            </Link>
          ))}
        </nav>
      </div>

      {!lectura.ok ? (
        <p className="text-sm text-destructive">
          {lectura.sinTabla ? "Falta aplicar la migración 20261109100000_nexo_sugerencias." : "No se han podido cargar."}
        </p>
      ) : lectura.filas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ninguna.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Fecha</th>
                <th className="py-2 pr-3 font-medium">Atleta</th>
                <th className="py-2 pr-3 font-medium">Tipo</th>
                <th className="py-2 pr-3 font-medium">Pantalla</th>
                <th className="py-2 font-medium">Texto</th>
              </tr>
            </thead>
            <tbody>
              {lectura.filas.map((s) => (
                <tr key={s.id} className="border-b border-border/60 align-top">
                  <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-muted-foreground">{fechaHora(s.createdAt)}</td>
                  <td className="whitespace-nowrap py-2 pr-3 font-medium text-foreground">{s.atleta}</td>
                  <td
                    className={cn(
                      "whitespace-nowrap py-2 pr-3 font-medium",
                      s.tipo === "fallo" ? "text-destructive" : "text-sky-700 dark:text-sky-400",
                    )}
                  >
                    {s.tipo === "fallo" ? "Fallo" : "Idea"}
                  </td>
                  <td className="max-w-[220px] py-2 pr-3 text-muted-foreground [overflow-wrap:anywhere]">{s.pantalla}</td>
                  <td className="whitespace-pre-line py-2 text-foreground [overflow-wrap:anywhere]">{s.texto}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lectura.filas.length === MAX_FILAS ? (
            <p className="pt-2 text-xs text-muted-foreground">Las {MAX_FILAS} últimas.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
