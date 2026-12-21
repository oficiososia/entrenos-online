/**
 * Chip de color del deporte de una carrera del catálogo (barrido de estilo,
 * 21-dic-2026). Carrera a pie, ciclismo y natación llevan el chip de su
 * disciplina; el triatlón, el de la marca; duatlón y «otro», gris.
 *
 * Lo usa `components/competiciones/catalogo.tsx`.
 */
import { DisciplineBadge, type DisciplineCode } from "@/components/domain/discipline-badge";
import { nombreDelDeporte } from "@/lib/preparacion-carrera/ficha-del-catalogo";
import { cn } from "@/lib/utils";

const DISCIPLINA: Partial<Record<string, DisciplineCode>> = { run: "carrera", bike: "ciclismo", swim: "natacion" };

export function ChipDelDeporte({ deporte }: { deporte: string }) {
  const nombre = nombreDelDeporte(deporte);
  const disciplina = DISCIPLINA[deporte];
  if (disciplina) return <DisciplineBadge code={disciplina} size="sm" label={nombre} />;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        deporte === "triathlon" ? "bg-primary/12 text-primary dark:bg-primary/20" : "bg-secondary text-secondary-foreground",
      )}
    >
      {nombre}
    </span>
  );
}
