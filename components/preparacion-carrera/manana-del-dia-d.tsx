// ESPEJO de entrenos-atleta/components/preparacion-carrera/manana-del-dia-d.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión. Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR): un arreglo en un lado se lleva al otro en el mismo paso.
// ORIGINAL; entrenos-online/components/preparacion-carrera/manana-del-dia-d.tsx es su ESPEJO idéntico (`COPIAS_EN_EL_ENTRENADOR`, `npm run espejo:check`): la pestaña «Nexo» de la revisión del entrenador lo pinta tal cual.
import { textoDelPaso, type FilaDeLaManana, type Manana } from "@/lib/preparacion-carrera/manana";
import { unidadesPegadas } from "@/lib/preparacion-carrera/rango";

import s from "./manana-del-dia-d.module.css";

/**
 * LA TARJETA «MAÑANA», arriba del día D (mejoras del día de la carrera, 4-dic, «Si yo fuera
 * corredor» 4): despertarse → desayuno → salir del hotel → en el cajón → salida, cada paso con
 * su hora en grande. Las horas son las de `manana.ts` (el día D de la versión, el camino a pie
 * ya medido del hotel y el margen de cajón de SUS parámetros); aquí solo se pintan.
 * Sin hotel, sin la fila del hotel (lo decide `manana.ts`). Con menos de dos pasos, nada.
 * El estilo del rediseño: Noche, latón y 900. En el móvil, en columna; con sitio (la tarjeta a 680 px
 * o más), en fila, como una línea de tiempo. Al imprimir, en claro (tinta y latón sobre el papel).
 * Un `div` (no una `section`: va DENTRO de la sección del día D) y las cifras pegadas a su
 * unidad (`unidadesPegadas`), como el resto del papel. Lo pinta `BloqueDiaD` (`informe-impreso-bloques.tsx`).
 */
export function MananaDelDiaD({ manana }: { manana: Manana | null | undefined }) {
  if (!manana || manana.filas.length < 2) return null;
  return (
    <div role="group" className={s.manana} aria-labelledby="manana-titulo" data-manana="">
      <h3 id="manana-titulo" className={s.titulo}>
        La mañana
      </h3>
      <ol className={s.pasos}>
        {manana.filas.map((f) => (
          <li key={f.clave} className={f.clave === "salida" ? `${s.paso} ${s.salida}` : s.paso} data-paso={f.clave}>
            <Hora f={f} />
            <span className={s.que}>{textoDelPaso(f, manana.triatlon)}</span>
            {f.detalle ? <span className={s.detalle}>{unidadesPegadas(f.detalle)}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** «antes de» en pequeño encima de la hora; un «entre», las dos horas. */
function Hora({ f }: { f: FilaDeLaManana }) {
  return (
    <span className={s.hora}>
      {f.modo === "antes_de" ? <span className={s.antes}>antes de</span> : null}
      <strong>{f.modo === "entre" && f.hasta && f.hasta !== f.hora ? `${f.hora}–${f.hasta}` : f.hora}</strong>
    </span>
  );
}
