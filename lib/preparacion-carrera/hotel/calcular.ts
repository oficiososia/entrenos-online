import "server-only";

/**
 * «MI HOTEL», LA PARTE CON RED: una consulta a Overpass (OpenStreetMap) con la
 * ZONA del hotel y de la carrera (`cajaDelHotel`: agrandada a ~1 km, nunca el
 * punto ni nada de la persona) y las cuentas puras de `rutas-a-pie.ts`.
 *
 * Lo llama `motor/servidor.ts` AL GENERAR una versión con `respuestas.hotel`,
 * y SOLO si la versión anterior no lo tenía ya calculado para el mismo punto y
 * la misma logística (`datosDelHotelReaprovechados`): se pide una vez, no en
 * cada vista ni en cada versión.
 *
 * Overpass: el servidor, la pausa, el tiempo y el User-Agent obligatorio (sin
 * él, 406) son los de `entorno.ts` por `overpass-por-lotes.ts`; el User-Agent
 * dice qué programa llama, sin datos de nadie. Datos ODbL: el informe lleva la
 * atribución. Si falla, el informe sale sin el bloque del hotel (nunca se
 * para una versión por esto).
 */

import { fechaDeLosDatos } from "../entorno";
import type { EntradaDelCatalogo } from "../modelo";
import { preguntaAOverpass, type PreguntaAOverpass } from "../overpass-por-lotes";
import { soloLosDatos, type DatosDelHotel } from "./hotel-del-informe";
import type { HotelDeLaRespuesta } from "./respuesta";
import { mismoPunto } from "./respuesta";
import { cajaDelHotel, consultaDelHotel, destinosDeLaCarrera, mismosDestinos, rutasDesdeElHotel } from "./rutas-a-pie";

export type CalcularElHotel = (hotel: HotelDeLaRespuesta, carrera: Pick<EntradaDelCatalogo, "logistica">, hoy: string) => Promise<DatosDelHotel | null>;

/** Lo calculado antes, si sigue valiendo: el mismo punto y la misma salida, consigna y meta. */
export function datosDelHotelReaprovechados(antes: DatosDelHotel | null | undefined, hotel: HotelDeLaRespuesta, carrera: Pick<EntradaDelCatalogo, "logistica">): DatosDelHotel | null {
  if (!antes || !mismoPunto(antes.punto, hotel)) return null;
  return mismosDestinos(antes, destinosDeLaCarrera(carrera.logistica)) ? soloLosDatos(antes) : null;
}

export function calculadorDelHotel(o: { pregunta?: PreguntaAOverpass } = {}): CalcularElHotel {
  return async (hotel, carrera, hoy) => {
    const destinos = destinosDeLaCarrera(carrera.logistica);
    const caja = cajaDelHotel(hotel, destinos);
    const json = await (o.pregunta ?? preguntaAOverpass())(consultaDelHotel(caja));
    return rutasDesdeElHotel(json, hotel, destinos, { hoy, datosOsm: fechaDeLosDatos(json), conLaCarrera: caja.conLaCarrera });
  };
}
