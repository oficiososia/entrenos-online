/**
 * Los consentimientos del atleta, en SOLO LECTURA para su entrenador (los da y
 * retira el atleta en Nexo: pantalla al entrar y Ajustes › Privacidad). Va
 * en su propia tarjeta «Consentimientos» de la ficha (antes iba dentro de Lesiones): es lo
 * que dice si puede tratar esos datos y si la IA los ve
 * (lib/consentimientos/ia-salud.ts).
 *
 * Una ficha creada a mano no tiene ninguno: sale «Pendiente» hasta que el
 * atleta entra en Nexo (auditoría 10-nov, R-03). Server Component, sin estado.
 */
import {
  NOMBRE_CONSENTIMIENTO,
  TIPOS_DE_CONSENTIMIENTO,
  VERSIONES,
  type EstadoDeConsentimientos,
  type TipoDeConsentimiento,
} from "@/lib/consentimientos/textos";

const FECHA = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" });

function celdas(tipo: TipoDeConsentimiento, e: EstadoDeConsentimientos[TipoDeConsentimiento]): { estado: string; tono: string; fecha: string } {
  if (!e) return { estado: tipo === "ia_salud" ? "Sin responder" : "Pendiente", tono: tipo === "ia_salud" ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400", fecha: "—" };
  const fecha = e.en ? FECHA.format(new Date(e.en)) : "—";
  if (!e.otorgado) return { estado: tipo === "ia_salud" ? "No" : "Retirado", tono: tipo === "ia_salud" ? "text-muted-foreground" : "text-destructive", fecha };
  const viejo = e.version !== VERSIONES[tipo];
  return { estado: viejo ? "Sí (texto anterior)" : "Sí", tono: viejo ? "text-amber-700 dark:text-amber-400" : "text-foreground", fecha };
}

export function ConsentimientosDelAtleta({ estado }: { estado: EstadoDeConsentimientos | null }) {
  if (!estado) {
    return <p className="text-sm text-muted-foreground">Consentimientos: no se han podido comprobar.</p>;
  }
  const pendiente = !estado.salud || !estado.terminos;
  return (
    <div className="flex flex-col gap-1.5">
      <table className="w-full text-sm" aria-label="Consentimientos del atleta">
        <thead className="sr-only">
          <tr>
            <th scope="col">Consentimiento</th>
            <th scope="col">Estado</th>
            <th scope="col">Fecha</th>
          </tr>
        </thead>
        <tbody>
          {TIPOS_DE_CONSENTIMIENTO.map((t) => {
            const c = celdas(t, estado[t]);
            return (
              <tr key={t} className="border-b border-border/60 last:border-0">
                <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted-foreground">
                  {NOMBRE_CONSENTIMIENTO[t]}
                </th>
                <td className={`py-1.5 pr-3 font-medium ${c.tono}`}>{c.estado}</td>
                <td className="py-1.5 text-right tabular-nums text-muted-foreground">{c.fecha}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pendiente ? (
        <p className="text-xs text-muted-foreground">Pendiente de consentimiento: se lo pide Nexo al entrar.</p>
      ) : null}
    </div>
  );
}
