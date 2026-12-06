/**
 * LA TARJETA «MAÑANA», arriba del día D del informe personal (mejoras del día de la carrera,
 * 4-dic, «Si yo fuera corredor» 4): despertarse → desayuno → salir del hotel → en el cajón →
 * salida, cada paso con su hora en grande. Las horas son las de `lib/preparacion-carrera/manana.ts`
 * (el día D de la versión, el camino a pie ya medido del hotel y el margen de cajón de SUS
 * parámetros); aquí solo se pintan. Sin hotel, sin la fila del hotel (lo decide `manana.ts`).
 * Con menos de dos pasos, nada.
 *
 * NACE AQUÍ (6-dic, pintor único) y la app del atleta la copia tal cual con el pintor
 * (`informe-carrera.tsx`, que es quien la pinta). Sin CSS propio: sus clases planas
 * (`manana`, `manana-…`) están en `informe-carrera.css`, dentro de `@scope (.informe)`:
 * Noche, latón y 900; en estrecho, en columna; con sitio, en fila; al imprimir, en claro.
 * Un `div` (no una `section`: va DENTRO de la sección del día D) y las cifras pegadas a su
 * unidad (`unidadesPegadas`), como el resto del papel. Gancho: `data-bloque="manana"`.
 */
import { textoDelPaso, type FilaDeLaManana, type Manana } from "@/lib/preparacion-carrera/manana";
import { unidadesPegadas } from "@/lib/preparacion-carrera/rango";

export function MananaDelDiaD({ manana }: { manana: Manana | null | undefined }) {
  if (!manana || manana.filas.length < 2) return null;
  return (
    <div role="group" className="manana" aria-labelledby="manana-titulo" data-manana="" data-bloque="manana">
      <h3 id="manana-titulo" className="manana-titulo">
        La mañana
      </h3>
      <ol className="manana-pasos">
        {manana.filas.map((f) => (
          <li key={f.clave} className={f.clave === "salida" ? "manana-paso manana-salida" : "manana-paso"} data-paso={f.clave}>
            <Hora f={f} />
            <span className="manana-que">{textoDelPaso(f, manana.triatlon)}</span>
            {f.detalle ? <span className="manana-detalle">{unidadesPegadas(f.detalle)}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** «antes de» en pequeño encima de la hora; un «entre», las dos horas. */
function Hora({ f }: { f: FilaDeLaManana }) {
  return (
    <span className="manana-hora">
      {f.modo === "antes_de" ? <span className="manana-antes">antes de</span> : null}
      <strong>{f.modo === "entre" && f.hasta && f.hasta !== f.hora ? `${f.hora}–${f.hasta}` : f.hora}</strong>
    </span>
  );
}
