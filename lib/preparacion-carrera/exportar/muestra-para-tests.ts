/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/muestra-para-tests.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * UNA FILA DE MUESTRA para los tests de `exportar/`: una maratón llana de 42,195 km con
 * salida por oleadas, pasos cada 5 km, siete tomas propias (dos con cafeína) y doce
 * puestos, con la forma de `cifras` de una versión entregada. Datos de la carrera y de
 * los productos, ninguno de la persona. Solo la usan los tests. Y la Media de Sevilla
 * (`filaDeSevilla`), pasada por el motor, con la toma de antes de la salida.
 */
import { planDelInforme } from "../plan";
import type { ProductoDelPlan } from "../productos";
import type { EntradaDeLasReglas } from "../reglas";
import type { FilaParaLlevar } from "./plan-para-llevar";

const paso = (km: number, tipo: "km" | "media" | "meta", rapido: number, lento: number, desde: string, hasta: string) => ({ km, tipo, tiempo_s: { rapido, lento }, hora: { desde, hasta } });
const toma = (km: number, producto: number, cafeina_mg: number, min: number) => ({
  min: { min, max: min + 5 },
  km,
  km_publicado: km.toLocaleString("es-ES", { maximumFractionDigits: 1 }),
  tramo: "carrera" as const,
  producto,
  de: "propio" as const,
  g: 25,
  cafeina_mg,
  agua: { km, km_publicado: km.toLocaleString("es-ES", { maximumFractionDigits: 1 }) },
});
const producto = (nombre: string, cafeina_mg: number) => ({
  origen: "catalogo" as const,
  producto_id: null,
  marca: "Maurten",
  nombre,
  producto: nombre,
  sabor: null,
  tipo: "gel" as const,
  unidad_ml: null,
  unidad_g: 40,
  hidratos_g: 25,
  cafeina_mg,
  sodio_mg: 20,
  sodio_origen: "derivado_de_sal" as const,
  verificado: true,
  fuente_url: null,
  verificado_at: null,
  certeza: null,
});
const puesto = (km: number, clases: string[]) => ({ km, da: clases, clases, hueco_km: 0 });

export function filaDeMuestra(): FilaParaLlevar {
  return {
    fecha_carrera: "2026-12-06",
    entradas: { carrera: { nombre: "Maratón de Muestra", fecha: "2026-12-06" } as never },
    cifras: {
      dia_d: null,
      avituallamientos: [
        {
          tramo: "carrera",
          distancia_km: 42.195,
          sin_km: [],
          puestos: [
            puesto(5.5, ["agua", "isotonica"]),
            puesto(10, ["agua", "isotonica"]),
            puesto(14.5, ["agua", "isotonica"]),
            puesto(16.2, ["gel"]),
            puesto(18.7, ["agua", "isotonica"]),
            puesto(23, ["agua", "isotonica", "solido"]),
            puesto(25.8, ["gel"]),
            puesto(28.3, ["agua", "isotonica", "solido"]),
            puesto(33.1, ["agua", "isotonica", "solido"]),
            puesto(34, ["gel"]),
            puesto(37.1, ["agua", "isotonica", "solido"]),
            puesto(40.4, ["agua", "isotonica", "solido"]),
          ],
        },
      ],
      plan: {
        triatlon: false,
        ritmo: { aplica: true, tiempo_s: { rapido: 14112, lento: 14688 }, tramos: [{ hasta_km: 42.195 }] },
        salida: { hora: "09:25", oficial: "08:15", oleada: { n: 8, hora: "09:25" }, por: "objetivo", tiempo_s: 14400, oleadas: [] },
        pasos: [
          paso(5, "km", 1672, 1740, "09:53", "09:54"),
          paso(10, "km", 3344, 3481, "10:21", "10:23"),
          paso(15, "km", 5016, 5221, "10:49", "10:52"),
          paso(20, "km", 6688, 6961, "11:16", "11:21"),
          paso(21.1, "media", 7056, 7344, "11:23", "11:27"),
          paso(25, "km", 8360, 8701, "11:44", "11:50"),
          paso(30, "km", 10032, 10442, "12:12", "12:19"),
          paso(35, "km", 11704, 12182, "12:40", "12:48"),
          paso(40, "km", 13376, 13922, "13:08", "13:17"),
          paso(42.2, "meta", 14112, 14688, "13:20", "13:30"),
        ],
        tomas: {
          productos: [producto("Gel 100", 0), producto("Gel 100 CAF 100", 100)],
          tramos: [
            {
              tramo: "carrera",
              tomas: [toma(5.5, 0, 0, 30), toma(10, 0, 0, 55), toma(14.5, 0, 0, 80), toma(23, 1, 100, 125), toma(28.3, 1, 100, 160), toma(33.1, 0, 0, 185), toma(37.1, 0, 0, 210)],
            },
          ],
        },
      },
    } as never,
  };
}

/** Un tramo del plan de ritmo de muestra (`cifras.plan.ritmo_por_tramos`). */
const tramo = (desde_km: number, hasta_km: number, tipo: "llano" | "subida" | "bajada", viento: "cara" | "favor" | "lado" | "flojo", desde_s: number, s_km: number) => ({
  desde_km,
  hasta_km,
  tipo,
  pendiente_pct: tipo === "subida" ? 2.5 : 0,
  desnivel_m: tipo === "subida" ? 88 : 0,
  viento,
  viento_kmh: 14,
  de_cara_kmh: viento === "cara" ? 12 : viento === "favor" ? -12 : 0,
  hora: null,
  coste_relativo: 1,
  viento_s_km: viento === "cara" ? 6 : viento === "favor" ? -3 : 0,
  desde_s,
  tiempo_s: Math.round(s_km * (hasta_km - desde_km)),
  s_km,
});

/** La misma fila con el PLAN DE RITMO (pc-reglas-1.3): tres tramos, uno de subida con viento de cara. */
export function filaConTramos(): FilaParaLlevar {
  const f = filaDeMuestra();
  const tramos = [tramo(0, 12, "llano", "flojo", 0, 336), tramo(12, 15.5, "subida", "cara", 4032, 364), tramo(15.5, 42.195, "llano", "favor", 5306, 341)];
  (f.cifras!.plan as unknown as Record<string, unknown>).ritmo_por_tramos = {
    aplica: true,
    motivo: null,
    con_perfil: true,
    llano: false,
    viento: "prevision",
    distancia_km: 42.195,
    objetivo_s: 14409,
    banda_s: 60,
    tramos,
    modelo: [],
    regla: "RD",
    grado: "baja",
  };
  return f;
}

/**
 * La misma fila con el PLAN DE RITMO, su DÍA D (oleada 8 a las 09:25, desayuno 06:25–06:55)
 * y «mi hotel» a 1.560 m por calles de la salida: lo que pinta la ficha del día (`manana.ts`).
 */
export function filaConManana(): FilaParaLlevar {
  const f = filaConTramos();
  const regla = { tipo: "regla", regla: "R4", grado: "baja" };
  (f.cifras as unknown as Record<string, unknown>).dia_d = {
    hora_salida: "09:25",
    hora_oficial: "08:15",
    oleada: { n: 8, hora: "09:25" },
    oleadas: [],
    segun_oleada: false,
    filas: [
      { clave: "despertador", modo: "antes_de", hora: "06:25", hasta: null, origen: regla },
      { clave: "desayuno", modo: "entre", hora: "06:25", hasta: "06:55", origen: regla },
      { clave: "salida", modo: "a_las", hora: "09:25", hasta: null, origen: { tipo: "oficial", url: null } },
    ],
  };
  (f.entradas as unknown as Record<string, unknown>).entorno = {
    lugares: [],
    hotel: {
      punto: { lat: 39.46, lon: -0.35 },
      trayectos: [{ destinos: ["salida", "meta"], lat: 39.46, lon: -0.34, linea_m: 1200, calles_m: 1560 }],
      tiendas: [],
      calculado: "2026-12-01",
      datos_osm: null,
      trote: null,
    },
  };
  return f;
}

/**
 * LA MEDIA DE SEVILLA (6-dic) con el MOTOR de verdad (`planDelInforme`): 3 h, salida a las
 * 09:00, agua en los km 5, 10, 15 y 18,5 y cuatro geles de 50 g (dos con 80 mg de cafeína):
 * el caso de `tomas.test.ts`, con la toma de antes de la salida (gel a −0:10). Con
 * `tiempo_min` por debajo de `TM.toma_previa_desde_duracion_min`, sin ella.
 */
export function filaDeSevilla(tiempo_min = 180): FilaParaLlevar {
  const gel = (n: number, cafeina_mg: number): ProductoDelPlan => ({ ...producto(`Gel ${n}`, cafeina_mg), marca: "Marca", unidad_g: null, unidad_ml: 60, hidratos_g: 50, sodio_mg: 3 });
  const e: EntradaDeLasReglas = {
    distancia: "half_marathon",
    deporte: "run",
    fecha: "2026-12-13",
    hora_salida: "09:00",
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [{ tramo: "carrera", km: "5; 10; 15; 18,5", da: ["agua"] }],
    respuestas: { tiempo_objetivo_min: tiempo_min, hidratos_entreno_g_h: "mas_de_60", cafeina_quiere: "si", cafeina_probada: "si" } as EntradaDeLasReglas["respuestas"],
    productos: [gel(1, 0), gel(2, 0), gel(3, 80), gel(4, 80)],
    clima: null,
    adulto: true,
    hoy: "2026-12-06",
  };
  return {
    fecha_carrera: "2026-12-13",
    entradas: { carrera: { nombre: "Medio Maratón de Sevilla", fecha: "2026-12-13" } as never },
    cifras: { dia_d: null, avituallamientos: [], plan: planDelInforme(e) } as never,
  };
}
