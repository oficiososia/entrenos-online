/**
 * DE QUÉ ES LA CARRERA Y CUÁNTO MIDE, leído de su foto del catálogo:
 * `disciplinaDe` (maratón, media, 10k, 5k, triatlón u otra) y
 * `distanciaDeLaCarrera` («42,195 km», «21,1 km», «3,8 + 180 + 42,2 km»).
 *
 * Puro y ligero, aparte del motor para que el pintor del informe personal
 * (`components/preparacion-carrera/informe-carrera.tsx`, que se copia tal
 * cual a la app del atleta) no arrastre la redacción. Lo leen también la
 * redacción del motor (`motor/redaccion.ts`, `motor/preparar.ts`), la guía
 * (`guia-carrera.ts`) y el correo (`correo-html.ts`).
 */
import type { DisciplinaDeLaGuia, EntradaDelCatalogo } from "./modelo";
import { fmtDistanciaOficial } from "./rango";
import { distanciaDelMotor, ES_TRIATLON, METROS_DE_CARRERA } from "./reglas";

const coma = (x: number, dec = 0) => x.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec });

export function disciplinaDe(e: Pick<EntradaDelCatalogo, "distancia" | "deporte">): DisciplinaDeLaGuia {
  const d = distanciaDelMotor(e.distancia);
  if (d === "marathon") return "maraton";
  if (d === "half_marathon") return "media";
  if (d === "10k") return "10k";
  if (d === "5k") return "5k";
  if (d && ES_TRIATLON[d]) return "triatlon";
  return e.deporte === "triathlon" ? "triatlon" : "otra";
}

/** «42,195 km», «21,1 km» (la media, sin precisión falsa: `fmtDistanciaOficial`); en triatlón, «3,8 + 180 + 42,2 km». */
export function distanciaDeLaCarrera(e: Pick<EntradaDelCatalogo, "distancia" | "recorrido" | "deporte">): { texto: string | null; km: number | null } {
  const d = distanciaDelMotor(e.distancia);
  const r = e.recorrido;
  if (d && ES_TRIATLON[d]) {
    const partes = [r.natacion?.distancia_m, r.bici?.distancia_m, r.carrera?.distancia_m];
    if (partes.every((x) => typeof x === "number" && x > 0)) {
      return { texto: `${partes.map((x) => coma(x! / 1000, 1)).join(" + ")} km`, km: partes.reduce((a, b) => a! + b!, 0)! / 1000 };
    }
    return { texto: null, km: null };
  }
  const m = r.carrera?.distancia_m ?? (d ? METROS_DE_CARRERA[d] : null) ?? null;
  return m ? { texto: fmtDistanciaOficial(m), km: m / 1000 } : { texto: null, km: null };
}
