/**
 * POR QUÉ UNA SESIÓN NO TIENE TSS — la causa en palabras del entrenador cuando
 * `computeTSS` (lib/actividades/metrics.ts) no saca TSS con los umbrales del atleta.
 *
 * Lo llaman `cruce.ts` (la pasada en seco: «de las que entran solas, cuántas
 * tendrán carga y cuántas no, y por qué») y `carga-core.ts` (lo mismo con lo ya
 * guardado). No decide nada de carga: LEE la misma cadena de bases que
 * `computeTSS` y, cuando esta falla, dice qué umbral del atleta la habría
 * hecho posible. Así el aviso nunca discrepa de la cuenta (UN concepto, UN
 * sitio): si cambia la cadena en `metrics.ts`, hay que cambiarla aquí, y el
 * test lo comprueba contra `computeTSS` en cada caso.
 *
 * | Disciplina | Bases en orden            | Umbral que falta                   |
 * |------------|---------------------------|------------------------------------|
 * | Bici       | potencia → pulso          | FTP · FC umbral                    |
 * | Carrera    | ritmo → pulso             | ritmo umbral · FC umbral           |
 * | Nado       | ritmo (CSS) → pulso       | CSS · FC umbral                    |
 * | El resto   | pulso                     | FC umbral                          |
 *
 * Una base cuenta como «posible» si la SESIÓN trae su dato (potencia, distancia
 * o pulso medio) y solo falta el umbral del atleta. Si hay varias, se dicen
 * todas («falta FTP o FC umbral»: con cualquiera de las dos habría TSS). Si la
 * sesión no trae el dato de ninguna base, el motivo es de la sesión, no del
 * atleta: «la sesión no trae pulso ni potencia».
 *
 * Puro.
 */

import { computeTSS, type ActivityForTss, type PhysiologyThresholds } from "@/lib/actividades/metrics";
import { sportToDiscipline } from "@/lib/actividades/discipline";

const positivo = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n > 0;

interface Base {
  /** Lo que le falta al ATLETA para usar esta base. */
  falta: string;
  tieneUmbral: boolean;
  /** ¿La SESIÓN trae el dato que esta base necesita? */
  tieneDato: boolean;
}

function basesDe(a: ActivityForTss, t: PhysiologyThresholds): Base[] {
  const tiempo = positivo(a.movingTimeS);
  const pulso: Base = { falta: "FC umbral", tieneUmbral: positivo(t.thresholdHr), tieneDato: tiempo && positivo(a.averageHeartrate) };
  switch (sportToDiscipline(a.sportType)) {
    case "ciclismo":
      return [
        {
          falta: "FTP",
          tieneUmbral: positivo(t.ftpWatts),
          tieneDato: tiempo && (positivo(a.weightedAverageWatts) || positivo(a.averageWatts)),
        },
        pulso,
      ];
    case "carrera":
      return [
        {
          falta: "ritmo umbral",
          tieneUmbral: positivo(t.thresholdPaceSPerKm),
          tieneDato: tiempo && positivo(a.distanceM) && a.distanceM >= 100,
        },
        pulso,
      ];
    case "natacion":
      return [
        {
          falta: "CSS (ritmo umbral de nado)",
          tieneUmbral: positivo(t.cssSwimSPer100m),
          tieneDato: tiempo && positivo(a.distanceM) && a.distanceM >= 50,
        },
        pulso,
      ];
    default:
      return [pulso];
  }
}

/** Lo que dice cuando la sesión no trae el dato de NINGUNA base. */
function sinDatos(a: ActivityForTss): string {
  if (!positivo(a.movingTimeS)) return "la sesión no trae duración";
  switch (sportToDiscipline(a.sportType)) {
    case "ciclismo":
      return "la sesión no trae pulso ni potencia";
    case "carrera":
    case "natacion":
      return "la sesión no trae pulso ni distancia";
    default:
      return "la sesión no trae pulso";
  }
}

/**
 * El motivo por el que `computeTSS` no da TSS, o `null` si SÍ lo da (no falta
 * nada). Con umbrales todos a `null` (un atleta sin umbrales) sale «falta …»
 * para cualquier sesión que traiga datos.
 */
export function motivoSinTss(a: ActivityForTss, t: PhysiologyThresholds): string | null {
  if (computeTSS(a, t).tss != null) return null;
  const posibles = basesDe(a, t).filter((b) => b.tieneDato && !b.tieneUmbral);
  if (posibles.length > 0) return `falta ${posibles.map((b) => b.falta).join(" o ")}`;
  return sinDatos(a);
}
