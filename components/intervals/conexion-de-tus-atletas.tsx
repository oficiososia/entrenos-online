/**
 * Ajustes › Integraciones, para el entrenador que no administra Nexo: una línea
 * que dice si sus atletas pueden conectar intervals.icu y, si no, qué hacer
 * mientras. El registro de Nexo y sus datos son de `IntegracionesCard`, que solo
 * ve el super admin.
 */
import { ListaAgrupada } from "@/components/ui/lista-agrupada";

export function ConexionDeTusAtletas({ disponible }: { disponible: boolean }) {
  return (
    <ListaAgrupada titulo="Conectar intervals.icu">
      <p className="m-0 px-4 py-3 text-[15px] leading-snug text-foreground">
        {disponible
          ? "Cada atleta conecta su cuenta en su app: Integraciones → «Conectar intervals.icu»."
          : "Aún no está disponible. Mientras tanto, tus atletas pueden subir sus .FIT desde su app: Actividades → Subir actividad."}
      </p>
    </ListaAgrupada>
  );
}
