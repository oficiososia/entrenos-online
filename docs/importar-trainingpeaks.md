# Importar el histórico de TrainingPeaks — guía paso a paso

> Para el entrenador (y para quien le ayude). El diseño y sus porqués están en
> [`specs/importador-tp-atletas/propuesta.md`](specs/importador-tp-atletas/propuesta.md);
> esto es solo lo que hay que hacer. Revisado el 20-oct-2026.

## Qué entra

| Fichero | Entra | Qué se saca |
|---|---|---|
| ZIP de «Export Data» con el **resumen de entrenos** (`workouts.csv`) | Sí | Lo HECHO → actividades del atleta (carga, CTL). Lo PLANIFICADO (título, tipo, descripción, día, duración y distancia planificadas) → su corpus y sus temporadas pasadas |
| ZIP con los **ficheros de actividad** (`.fit`, `.fit.gz`) | Sí | La potencia máxima por duración (curva de potencia), el detalle (mapa, perfil, parciales) y, desde el 19-nov-2026, el **recorrido** de las salidas de bici y carrera al aire libre (la traza resumida, con la que se miden los segmentos; no en rodillo, cinta ni triatlones de un solo fichero). Se leen en el navegador; los ficheros no se suben. **Volver a soltar un ZIP ya importado** no duplica nada y añade lo que falte (el detalle y el recorrido de las sesiones de antes del 25-oct). Diseño: [`specs/mis-rutas/REIMPORTAR-FIT-TP.md`](specs/mis-rutas/REIMPORTAR-FIT-TP.md) |
| `workouts.csv` suelto (fuera del ZIP) | Sí, eligiendo el atleta a mano | Lo mismo que el ZIP |
| `.tcx`, `.pwx`, `.gpx` | No (se cuentan como «no se leen») | — |
| `metrics.csv` (peso, sueño, VFC) | No | El peso se pone a mano en la ficha |

Ni zonas ni umbrales de TrainingPeaks: el TSS se recalcula con los umbrales
de la app. Los minutos por zona de TP se guardan crudos y no se usan.

## 1 · En TrainingPeaks: qué fechas poner

**La temporada va del 1 de noviembre al 31 de octubre** (`CORTE_DE_TEMPORADA`
en `lib/importacion-tp/temporada.ts`; es un parámetro: si un día cambia, se
cambia allí). **Una descarga por atleta y temporada**, con estas fechas
exactas:

| Temporada | Desde | Hasta |
|---|---|---|
| 23/24 | 1 nov 2023 | 31 oct 2024 |
| 24/25 | 1 nov 2024 | 31 oct 2025 |
| 25/26 | 1 nov 2025 | 31 oct 2026 (o hoy, si aún no ha acabado) |

Para **dos temporadas completas** (23/24 y 24/25): dos descargas, *1 nov 2023 →
31 oct 2024* y *1 nov 2024 → 31 oct 2025*. Para tres, añadir la 25/26.

- **Límite de TrainingPeaks: 12 meses por descarga.** Lo dice su ayuda («Data
  Export»: el resumen de entrenos admite «12 meses o menos») y lo verificamos
  con sus propias descargas: TP aceptó *2024-07-01 → 2025-07-01* y
  *2025-07-01 → 2026-07-01* (366 días contando los dos extremos) y los dos
  días extremos salen en el fichero. Y el 20-oct-2026 TP aceptó dos
  temporadas de 1-nov a 31-oct (*2024-11-01 → 2025-10-31* y
  *2025-11-01 → 2026-10-31*, 365 días cada una), tanto del resumen como de los
  ficheros de actividad. La 23/24 trae un 29 de febrero (366 días): son los
  mismos 366 que ya aceptó en julio; si aun así la rechazase, partirla en dos
  (1 nov → 30 abr y 1 may → 31 oct).
- **El resumen (`workouts.csv`)**: un trozo por temporada basta (pesa 25-40 KB
  por año).
- **Los ficheros de actividad (.FIT)**: van en un ZIP aparte,
  `WorkoutFileExport-<Apellido(s)>-<Nombre>-<desde>-<hasta>.zip`, con un
  `.FIT.gz` por sesión (medido el 20-oct: 40-46 MB y ~380-400 ficheros por
  temporada de un triatleta). Pueden pesar cientos de MB por año y la
  ayuda de TP avisa de que exportar mucho de una vez puede cortar el
  navegador. Si la descarga de 12 meses falla, pedirlos por **trimestres**
  (nov-ene, feb-abr, may-jul, ago-oct). Pueden ir en ZIP distintos del
  resumen.
- Solapar fechas entre descargas **no duplica nada** (cada fila lleva su
  huella): repetir un día frontera o descargar dos veces lo mismo es seguro.

Pasos en TP (atleta por atleta: TP no exporta el roster entero):

1. Entrar en la cuenta del atleta → *Settings* → *Export Data*.
2. Poner las fechas de la tabla de arriba.
3. Marcar **el resumen de entrenos** y, si se quiere la curva de potencia,
   también **los ficheros de actividad**.
4. Descargar. **No renombrar ni abrir el ZIP**: su nombre
   (`WorkoutExport-<Apellido>-<Nombre>-<desde>-<hasta>.zip` el del resumen,
   `WorkoutFileExport-…` el de los ficheros de actividad; con dos apellidos TP
   los separa con un espacio: `WorkoutExport-<Apellido1> <Apellido2>-<Nombre>-…`)
   es lo que dice de quién es, y los dos ZIP de la misma persona van al mismo
   atleta. En iPad, dejarlo en Archivos › Descargas sin tocarlo (si se toca,
   Archivos lo descomprime y el `workouts.csv` suelto ya no dice de quién es).
   Las copias «… (1).zip» no molestan.

## 2 · En la app: Atletas → «Importar de TrainingPeaks»

1. **Atletas** (se salta si ya existen): una línea por atleta, columnas
   separadas por tabulador o `;` — *Nombre · Apellidos · Email · Grupo* (email y
   grupo opcionales). «Rellenar con los nombres de los ZIP» propone las líneas
   si ya has elegido los ficheros.
2. **Ficheros**: «Elegir ZIP…» (en iPad deja marcar varios) o soltarlos. Cada
   ZIP se empareja con su atleta por el nombre del fichero; si sale en blanco o
   con dos candidatos, elige el atleta en el desplegable (ese ZIP no entra hasta
   que lo hagas).
3. **Pasada en seco** (no escribe nada): una tarjeta por atleta con lo que
   entra, lo que ya estaba, lo repetido entre ZIP, lo que se funde con Strava o
   intervals.icu, las temporadas que salen y cuántas sesiones tendrán TSS (y por
   qué no las demás: «falta FC umbral»…).
   Además: las **sesiones duplicadas** (la misma en dos filas: mismo día,
   deporte, duración y distancia; entra una) y las **competiciones probables**
   (con los ficheros de actividad: cadena multideporte y carrera a pie rápida
   sin planificar). Las de confianza alta se guardan solas al importar; las
   demás, solo si marcas su casilla. Entran en sus carreras con prioridad C y
   no se repiten las que ya tenga ese día (`lib/importacion-tp/competiciones.ts`).
4. Marcar la casilla del **consentimiento** y pulsar **Importar**. Va atleta a
   atleta y trozo a trozo; si algo falla se para y dice dónde: **Reanudar** no
   duplica nada.
5. **Deshacer**: en la misma pantalla o en «Importaciones anteriores». Borra lo
   que entró con esa importación y los atletas que creó si siguen sin cuenta.

## 3 · Atletas que aún no tienen cuenta

Se crean como ficha sin cuenta; todo su histórico se importa igual. **El email
es su puerta**: cuando se registre en la app del atleta con ese mismo email, la
ficha se le enlaza sola (y verá su histórico importado). Dos atletas no pueden
compartir email. Sin email también se importa; el email se puede poner luego en
la ficha.

## 4 · Después de importar

1. **Ficha del atleta → umbrales**: si no tiene FC umbral, la tarjeta propone la
   del histórico; «Usar» la guarda y recalcula el TSS de lo importado.
2. **Ficha → Periodizaciones → Temporadas pasadas**: cada temporada con sus días
   planificados; «Generar resumen» cuesta ≈ 0,10 $ por temporada (lo enseña
   antes). Con menos de 28 días planificados no se ofrece. Lee el resumen y pon
   tu veredicto (confirmado / corregido): sin él, es una interpretación, no tu
   doctrina.

## 4 bis · Lectura periódica de lo hecho (cada semana o cada mes)

Mientras no hay Garmin directo ni intervals.icu (Strava se retira, 24-oct-2026),
lo HECHO de los atletas entra por aquí: exportarlo de TP cada cierto tiempo y
subirlo. Repetir días no duplica nada (la huella), así que no hay que afinar.

1. **En la app, Atletas → «Importar de TrainingPeaks» → «Qué falta por importar».**
   Una fila por atleta (los que tienen algo importado de TP o plan en las últimas
   12 semanas, `SEMANAS_MIRADAS` en `lib/importacion-tp/cobertura.ts`):
   *Última de TP* (el último día importado), *Semanas sin hecho* (semanas con
   entrenos planificados ya pasados y ni una actividad de ninguna fuente ni un
   entreno marcado como hecho) y **Exporta en TP: desde → hasta**, las fechas
   exactas que hay que poner. *Desde* es el día de la última importada (o el
   lunes de la primera semana sin hecho, si es anterior); *hasta*, hoy. Sin nada
   importado y sin huecos, desde el 1-nov de la temporada en curso. Si el rango
   pasa de 12 meses sale partido en varias líneas: una descarga por línea.
2. **En TP, atleta por atleta**: *Settings* → *Export Data* → esas fechas →
   marcar **el resumen de entrenos** (y los **ficheros de actividad** si quieres
   la potencia) → descargar. No renombrar ni abrir los ZIP.
3. **Subirlos todos de una vez** en el paso 2 («Elegir ZIP…» deja marcar varios,
   de varios atletas): cada ZIP va a su atleta por el nombre que le pone TP. Un
   fichero renombrado («Ana Muestra.zip», «workouts-ana-muestra.csv») también se
   empareja si su nombre es el del atleta palabra por palabra; si solo se parece,
   se sugiere y no entra hasta que lo eliges en el desplegable.
4. **Importar.** Al terminar, la tabla por atleta dice cuántas sesiones son
   **nuevas**, cuántas **ya estaban** (de una importación anterior: no se tocan),
   cuántas filas eran **duplicadas** en los propios ficheros (la misma fila en
   dos ZIP o la misma sesión dos veces: entra una) y cuántas se han
   **actualizado** (sesiones que ya estaban a las que sus .FIT les completaron
   NP, ritmo o la curva de potencia; «—» si no subiste .FIT).

## 5 · El histórico es una línea continua (y las temporadas del 1-jul)

**El modelo, en tres líneas.** Lo planificado de cada atleta es UNA LÍNEA
CONTINUA de días (cada fila cuelga del atleta y de su fecha, no de una
temporada). La temporada es solo una VENTANA de fechas para resumir: nunca
para una importación ni parte datos. Con cada importación nueva se ve cómo
quedan las cosas sobre esa línea; no hay nada que recalcular.

Al importar, cada día planificado va a la temporada guardada que ya lo
contiene, con el corte que tenga; un día que no cae en ninguna va a la del
corte de hoy (1-nov) **recortada** para no pisar las guardadas. Ninguna fila
se queda fuera ni se duplica (la huella), y dos temporadas del mismo atleta no
se solapan nunca. Las fronteras entre temporadas («Temporadas pasadas») se
calculan sobre sus fechas reales: valen igual con cortes mezclados y con
huecos.

**Lo que hay hoy en producción** (comprobado el 20-oct-2026, solo lectura): 1
perfil con 3 temporadas cortadas el 1-jul (`2024-07-01→2025-06-30`, 541 filas,
y `2025-07-01→2026-06-30`, 468 filas, con resumen generado y veredicto
pendiente; `2026-07-01→2027-06-30`, 1 fila, pendiente) y 0 filas sin
temporada. **Se quedan como están.** Si a ese atleta se le importa una
descarga de noviembre a octubre, sus días entran en esas tres y solo se crean
los trozos de fuera (p. ej. `2023-11-01→2024-06-30` antes, o
`2027-07-01→2027-10-31` después). Las que reciben días nuevos vuelven a
«pendiente» (su resumen ya no describe lo que hay): «Generar resumen» de
nuevo cuando esté lo que les falta.

*Opción no recomendada:* volver a cortar las del 1-jul por el 1-nov. No hace
falta para nada, y se perderían los dos resúmenes generados (citan semanas de
la temporada vieja). Si un día se quisiera, es borrar esas filas de
`corpus_temporadas` (las filas planificadas no se tocan) y volver a crearlas
con el corte de hoy; no se deja el SQL aquí a propósito, para que no parezca
un paso de la guía.

Nada más guarda la temporada en la base: el resto del código (la pasada en
seco, la curva de potencia, «Temporada actual/anterior») la calcula al vuelo
con el corte de hoy. La pasada en seco enseña las temporadas que salen con
ese corte, aunque el atleta tenga guardadas otras: es una vista previa.
