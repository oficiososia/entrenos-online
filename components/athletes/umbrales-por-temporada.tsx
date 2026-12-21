"use client";

/**
 * Los umbrales de cada temporada del histórico, en la ficha (pestaña Zonas,
 * debajo de «Umbrales»): una fila por temporada, una columna por umbral. Lo
 * calculado del histórico va marcado («hist.»); lo corregido a mano, sin
 * marca. Tocar una casilla la abre para corregirla (con su respaldo debajo);
 * «Calcular» rehace lo no corregido y recalcula el TSS.
 *
 * Táctil (iPad): casillas y botones de 44 px, sin hover. Lo pinta
 * `app/(app)/athletes/[id]/page.tsx`; los datos, `leerUmbralesPorTemporada`.
 */

import * as React from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mmssToSeconds, secondsToMmss } from "@/components/athletes/athlete-thresholds-card";
import { avisarUmbralGuardado } from "@/components/athletes/umbral-guardado-aviso";
import {
  calcularDelHistorico,
  corregirUmbralTemporada,
} from "@/app/(app)/athletes/[id]/umbrales-por-temporada-actions";
import { etiquetaDeTemporada, temporadaDe } from "@/lib/importacion-tp/temporada";
import type { ColumnaDelTss } from "@/lib/athletes/umbrales-con-fecha";
import type { FilaDeTemporada } from "@/lib/athletes/umbrales-por-temporada-queries";

const COLUMNAS: ReadonlyArray<{ col: ColumnaDelTss; titulo: string; ritmo: boolean }> = [
  { col: "ftp_watts", titulo: "FTP", ritmo: false },
  { col: "threshold_pace_s_per_km", titulo: "Ritmo", ritmo: true },
  { col: "css_swim_s_per_100m", titulo: "CSS", ritmo: true },
  { col: "threshold_hr", titulo: "FC umb", ritmo: false },
  { col: "max_hr", titulo: "FC máx", ritmo: false },
];

function texto(v: number | null, ritmo: boolean): string {
  if (v == null) return "—";
  return ritmo ? secondsToMmss(v) : String(v);
}

export function UmbralesPorTemporada({
  athleteId,
  temporadas,
}: {
  athleteId: string;
  temporadas: FilaDeTemporada[];
}) {
  const router = useRouter();
  const [calculando, setCalculando] = React.useState(false);
  const [abierta, setAbierta] = React.useState<{ desde: string; col: ColumnaDelTss } | null>(null);
  const [borrador, setBorrador] = React.useState("");
  const [guardando, setGuardando] = React.useState(false);

  async function calcular() {
    if (calculando) return;
    setCalculando(true);
    try {
      const r = await calcularDelHistorico({ athleteId });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      avisarUmbralGuardado(r.tss);
      if (r.hoy && r.hoy.rellenado.length > 0) {
        toast.success(`Umbrales de hoy rellenados con la ${r.hoy.temporada}: ${r.hoy.rellenado.join(", ")}. Revísalos en Umbrales.`);
      }
      for (const aviso of r.hoy?.avisos ?? []) toast.error(`Umbrales de hoy, ${aviso}`);
      if (r.errorHoy) toast.error(r.errorHoy);
      router.refresh();
    } finally {
      setCalculando(false);
    }
  }

  function abrir(t: FilaDeTemporada, col: ColumnaDelTss, ritmo: boolean) {
    setAbierta({ desde: t.desde, col });
    setBorrador(ritmo ? secondsToMmss(t.valores[col]) : t.valores[col] == null ? "" : String(t.valores[col]));
  }

  async function guardar(ritmo: boolean) {
    if (!abierta || guardando) return;
    const leido = ritmo ? mmssToSeconds(borrador) : borrador.trim() === "" ? null : Number(borrador.trim());
    if (leido === "invalid" || (typeof leido === "number" && !Number.isInteger(leido))) {
      toast.error(ritmo ? 'Usa "m:ss", p. ej. 3:10.' : "Usa un número entero.");
      return;
    }
    setGuardando(true);
    try {
      const r = await corregirUmbralTemporada({ athleteId, desde: abierta.desde, columna: abierta.col, valor: leido });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      avisarUmbralGuardado(r.tss);
      setAbierta(null);
      router.refresh();
    } finally {
      setGuardando(false);
    }
  }

  const fila = abierta ? temporadas.find((t) => t.desde === abierta.desde) : null;
  const colAbierta = abierta ? COLUMNAS.find((c) => c.col === abierta.col) : null;

  return (
    <div data-testid="umbrales-por-temporada" className="flex max-w-[680px] flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">Por temporada · del histórico</span>
        <Button type="button" variant="outline" size="sm" className="h-8 rounded-full px-3 pointer-coarse:h-11" onClick={() => void calcular()} disabled={calculando}>
          {calculando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
          Calcular
        </Button>
      </div>

      {temporadas.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] border-collapse text-sm tabular-nums">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="px-2 py-1 text-left font-medium">Temp.</th>
                {COLUMNAS.map((c) => (
                  <th key={c.col} className="px-2 py-1 text-right font-medium">
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {temporadas.map((t) => (
                <tr key={t.desde} className="border-t border-border">
                  <td className="px-2 py-0 whitespace-nowrap text-muted-foreground">
                    {etiquetaDeTemporada(t.desde, temporadaDe(t.desde).fin)}
                  </td>
                  {COLUMNAS.map((c) => {
                    const hist = !t.corregidos.includes(c.col) && t.valores[c.col] != null;
                    const activa = abierta?.desde === t.desde && abierta.col === c.col;
                    return (
                      <td key={c.col} className="p-0 text-right">
                        <button
                          type="button"
                          onClick={() => abrir(t, c.col, c.ritmo)}
                          aria-label={`${c.titulo} ${etiquetaDeTemporada(t.desde, temporadaDe(t.desde).fin)}${hist ? ", calculado del histórico" : ""}`}
                          aria-pressed={activa}
                          className={
                            "inline-flex h-9 w-full min-w-11 items-center justify-end gap-1.5 rounded-[8px] px-2 font-mono text-foreground transition-colors hover:bg-muted pointer-coarse:h-11 " +
                            (activa ? "bg-muted ring-1 ring-ring" : "")
                          }
                        >
                          {texto(t.valores[c.col], c.ritmo)}
                          {hist ? <span className="rounded-[4px] bg-muted px-1 py-px font-sans text-[10px] leading-none text-muted-foreground">hist.</span> : null}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {abierta && fila && colAbierta ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] bg-muted/60 p-2">
          <span className="text-sm">
            {colAbierta.titulo} {etiquetaDeTemporada(fila.desde, temporadaDe(fila.desde).fin)}
          </span>
          <Input
            value={borrador}
            onChange={(e) => setBorrador(e.target.value)}
            inputMode={colAbierta.ritmo ? "text" : "numeric"}
            placeholder={colAbierta.ritmo ? "m:ss" : ""}
            className="h-9 w-24 font-mono tabular-nums pointer-coarse:h-11"
            aria-label={`${colAbierta.titulo} de la temporada`}
            onKeyDown={(e) => {
              if (e.key === "Enter") void guardar(colAbierta.ritmo);
            }}
          />
          <Button type="button" className="h-9 rounded-full px-4 pointer-coarse:h-11" onClick={() => void guardar(colAbierta.ritmo)} disabled={guardando}>
            {guardando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Guardar
          </Button>
          <Button type="button" variant="ghost" className="h-9 rounded-full pointer-coarse:h-11" onClick={() => setAbierta(null)}>
            Cerrar
          </Button>
          {fila.respaldo[colAbierta.col] ? (
            <span className="basis-full text-xs text-muted-foreground">{fila.respaldo[colAbierta.col]}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
