# Importar el histórico de TrainingPeaks — guía paso a paso

> Para el entrenador (y para quien le ayude). El diseño y sus porqués están en
> [`specs/importador-tp-atletas/propuesta.md`](specs/importador-tp-atletas/propuesta.md);
> esto es solo lo que hay que hacer. Revisado el 20-oct-2026.

## Qué entra

| Fichero | Entra | Qué se saca |
|---|---|---|
| ZIP de «Export Data» con el **resumen de entrenos** (`workouts.csv`) | Sí | Lo HECHO → actividades del atleta (carga, CTL). Lo PLANIFICADO (título, tipo, descripción, día, duración y distancia planificadas) → su corpus y sus temporadas pasadas |
| ZIP con los **ficheros de actividad** (`.fit`, `.fit.gz`) | Sí | Solo la potencia máxima por duración (curva de potencia). Se leen en el navegador; no se suben |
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
  días extremos salen en el fichero. Una temporada de 1-nov a 31-oct son 365
  días (366 si lleva un 29 de febrero, como la 23/24): cabe. *No verificado*
  con una temporada bisiesta concreta; si TP la rechazase, partirla en dos
  (1 nov → 30 abr y 1 may → 31 oct).
- **El resumen (`workouts.csv`)**: un trozo por temporada basta (pesa 25-40 KB
  por año).
- **Los ficheros de actividad (.FIT)**: pesan cientos de MB por año y la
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
   (`WorkoutExport-<Apellido>-<Nombre>-<desde>-<hasta>.zip`) es lo que dice de
   quién es. En iPad, dejarlo en Archivos › Descargas sin tocarlo (si se toca,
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

## 5 · Temporadas ya guardadas con el corte viejo (1-jul) — para el dueño

Hasta el 20-oct-2026 el corte era el 1-jul. En producción hay **1 perfil con 3
temporadas** cortadas así (`2024-07-01→2025-06-30` y `2025-07-01→2026-06-30`
con resumen generado, veredicto pendiente, 0,106 $ y 0,103 $; y
`2026-07-01→2027-06-30` con 1 sola fila, pendiente) y 1.010 filas
planificadas. **Mientras sigan ahí, importar más días planificados de ESE
atleta se para** con un aviso («cortada con otra fecha… hay que recalcular»):
dos temporadas solapadas no se crean en silencio. Los demás atletas importan
sin problema. Deshacer sí funciona con ellas (busca por solape).

Recalcular = borrar esas filas de `corpus_temporadas` y crear las del corte
nuevo con las mismas filas planificadas (que no se tocan). **Los dos resúmenes
se pierden** (citan semanas de la temporada vieja y no se pueden trasladar): hay
que regenerarlos (≈ 0,10 $ cada uno). Su veredicto está pendiente, así que no
se pierde nada del entrenador. Con los datos de hoy saldrían 23/24 (180 filas,
solo jul-oct de 2024: **incompleta**), 24/25 (506 filas) y 25/26 (324 filas,
nov-2025 a jul-2026: incompleta hasta importar ago-oct de 2026).

```sql
-- 0 · Vista previa (solo lee): las temporadas que saldrían con el corte del 1-nov.
with s as (
  select perfil_id,
         case when (extract(month from workout_day), extract(day from workout_day)) >= (11, 1)
              then extract(year from workout_day)::int else extract(year from workout_day)::int - 1 end as a
  from public.corpus_sesiones)
select perfil_id, make_date(a, 11, 1) as desde, make_date(a + 1, 10, 31) as hasta, count(*) as filas
from s group by perfil_id, a order by perfil_id, a;

-- 1 · Recalcular (en el editor SQL, de una vez).
begin;

-- Copia de lo que se borra, fuera del esquema público (PostgREST no la expone).
create table private.corpus_temporadas_corte_1jul_20261020 as
  select * from public.corpus_temporadas
  where (extract(month from desde), extract(day from desde)) <> (11, 1);

delete from public.corpus_temporadas
  where (extract(month from desde), extract(day from desde)) <> (11, 1);

insert into public.corpus_temporadas (perfil_id, desde, hasta, perfil_entonces)
select s.perfil_id, make_date(s.a, 11, 1), make_date(s.a + 1, 10, 31),
       coalesce((select c.perfil_entonces from private.corpus_temporadas_corte_1jul_20261020 c
                 where c.perfil_id = s.perfil_id order by c.desde desc limit 1), '{}'::jsonb)
from (select distinct perfil_id,
             case when (extract(month from workout_day), extract(day from workout_day)) >= (11, 1)
                  then extract(year from workout_day)::int else extract(year from workout_day)::int - 1 end as a
      from public.corpus_sesiones) s
on conflict (perfil_id, desde) do nothing;

-- Comprobación: ninguna fila planificada sin temporada, ninguna temporada solapada.
select count(*) as filas_sin_temporada from public.corpus_sesiones s
  where not exists (select 1 from public.corpus_temporadas t
                    where t.perfil_id = s.perfil_id and s.workout_day between t.desde and t.hasta);
select count(*) as solapes from public.corpus_temporadas a join public.corpus_temporadas b
  on a.perfil_id = b.perfil_id and a.id < b.id and a.desde <= b.hasta and b.desde <= a.hasta;

commit;  -- o rollback; si alguna de las dos cuentas no es 0
```

La copia `private.corpus_temporadas_corte_1jul_20261020` se puede borrar
cuando estén regenerados los resúmenes (`drop table …`). Tras aplicarlo: en la
ficha del atleta, «Generar resumen» de nuevo en la 24/25 (completa); las
incompletas, mejor después de importar lo que les falta.

Nada más guarda la temporada en la base: el resto del código (la pasada en
seco, la curva de potencia, «Temporada actual/anterior») la calcula al vuelo y
ya usa el corte nuevo.
