/**
 * consentimientos.tsx — QUIÉN COMPARTE en el grupo (`grupo_consentimientos`):
 * los tres interruptores de cada atleta, desde cuándo y con qué versión del
 * texto. Solo lectura: el entrenador no puede cambiarlos (no hay RPC para
 * eso, a propósito). Los menores de 16 salen marcados: no pueden compartir.
 */

import { Badge } from "@/components/ui/badge";
import type { FilaConsentimiento } from "@/lib/grupo-social/contrato";
import { formatearMomento } from "@/lib/grupo-social/comunidad";

function Marca({ si }: { si: boolean }) {
  return si ? <span aria-label="Sí">✓</span> : <span aria-label="No" className="text-muted-foreground">—</span>;
}

export function Consentimientos({ filas }: { filas: FilaConsentimiento[] }) {
  if (filas.length === 0) return <p className="text-sm text-muted-foreground">—</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">Atleta</th>
            <th className="py-1.5 pr-3 text-center font-medium">Entrenos</th>
            <th className="py-1.5 pr-3 text-center font-medium">Insignias</th>
            <th className="py-1.5 pr-3 text-center font-medium">Rankings</th>
            <th className="py-1.5 pr-3 font-medium">Desde</th>
            <th className="py-1.5 font-medium">Versión</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.athlete_id} className="border-b border-border last:border-0">
              <td className="py-2 pr-3 font-medium whitespace-nowrap">
                {f.nombre}
                {f.es_menor ? (
                  <Badge variant="outline" className="ml-1.5 text-[11px]">
                    −16
                  </Badge>
                ) : null}
              </td>
              <td className="py-2 pr-3 text-center">
                <Marca si={f.comparte_entrenos} />
              </td>
              <td className="py-2 pr-3 text-center">
                <Marca si={f.comparte_insignias} />
              </td>
              <td className="py-2 pr-3 text-center">
                <Marca si={f.en_rankings} />
              </td>
              <td className="py-2 pr-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {formatearMomento(f.consentido_en) || "—"}
              </td>
              <td className="py-2 font-mono text-xs text-muted-foreground">{f.consentimiento_version ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
