# Guía: no pasarse del presupuesto de disco de Supabase (plan FREE, NANO)

Proyecto `nlxoxzvtykvjuzbwkubs`. Plan FREE, computación NANO (~0,5 GB de RAM, CPU compartida). El **Disk IO Budget**
se gasta leyendo y escribiendo bloques de disco; al agotarse el disco baja a 5 MB/s y todo se vuelve lento
(los `57014 statement timeout` de Nexo). Regla: gratis primero; esto es lo que hay que mirar para no tener que pagar.

## Qué mirar en el panel (una vez por semana, 2 minutos)

1. **Reports → Database**: la gráfica **Disk IO % consumed** (y **Disk IO bandwidth**). La que importa es la primera.
2. **Reports → Database**: **CPU** y **Memory**. Una CPU pegada al 100 % con el disco bajo es otro problema (consultas lentas, no IO).
3. **Observability → Query Performance** (o *Database → Query Performance*): ordena por **Total time** y por **Rows read**.
   Si una consulta que lee `intervals_activity_details`, `trainingpeaks_activities` o `trainingpeaks_mmp` sale arriba, es la sospechosa.
4. **Settings → Infrastructure → Disk**: tamaño usado (el FREE da 500 MB de base; hoy son ~25 MB, no es el problema).

## Umbrales

| Señal | Verde | Amarillo (mirar esta semana) | Rojo (actuar hoy) |
|---|---|---|---|
| Disk IO % consumed (media diaria) | < 30 % | 30–60 % | > 60 % o el aviso «about to deplete» |
| Disk IO % consumed (picos) | < 70 % | picos de 70–90 % a diario | 100 % sostenido más de 10 min |
| Timeouts `57014` en los logs de Nexo | 0 | alguno suelto | varios al día |

El presupuesto se recarga solo cuando baja el consumo: un día malo no es un problema, tres seguidos sí.

## Si vuelve el aviso «about to deplete its Disk IO Budget»

1. **No pagar todavía.** Primero mirar quién gasta (punto 3 de arriba). Casi siempre es UNA lectura repetida en cada visita.
2. Comprobar que están aplicadas **8-rendimiento.sql** y **9-picos.sql** (`docs/entregables/aplicar-en-supabase/`). Sin la 9, Nexo vuelve a leer
   todo el histórico con streams en cada visita a Analítica y Actividades. Se comprueba con:
   `select to_regclass('public.athlete_picos'), to_regclass('public.activity_sparklines');` (si sale `null`, falta aplicarla).
3. Mirar si hay una **importación masiva** de TrainingPeaks o un **recálculo** (escrituras) a esa hora: las escrituras grandes también gastan IO.
   Dejarlo para la noche o hacerlo por trozos.
4. Si es solo un pico de uso (muchos atletas a la vez a primera hora), esperar: el presupuesto se recupera. Avisar a los atletas de que la
   primera visita del día a Analítica tarda un poco más (calcula y guarda; las siguientes son instantáneas).
5. Si aun así sube de forma sostenida: pasar el dato (la consulta de *Query Performance* con su «Total time») a quien mantiene el código.
   La opción de pago (subir la computación a Micro) es el **último** recurso y la decide el dueño.

## Qué lecturas son las más caras (medido el 9-nov, atleta más pesado: 131 salidas + 1.388 sesiones de TrainingPeaks)

| Lectura | Dónde | Bloques de 8 kB | Tiempo en la base | Estado |
|---|---|---|---|---|
| Histórico con streams para las curvas de picos (intervals) | Analítica → Picos y potencia de carrera | ~750 (los streams están en TOAST, ~50 kB por salida) | ~570 ms | **Arreglada con 9** (una fila guardada) |
| Sesiones de TrainingPeaks del histórico (1.388 filas) | Analítica, Calendario, PMC | ~1.360 (acceso aleatorio al montón) | ~350 ms | Mitigada con 8 (índice y RLS), y con 9 ya no se lee para Analítica |
| Streams de las 30 últimas actividades (miniaturas) | Actividades (feed) | ~690 | ~490 ms | **Arreglada con 9** (`activity_sparklines`) |
| Zonas agregadas (`hr_zone_buckets`, `power_zone_buckets`) | Analítica → Zonas | ~40 | ~8 ms | Barata, nada que hacer |
| Clave de invalidación de los picos | Cada visita a Analítica (con 9) | ~220 | decenas de ms | Es lo que queda: ~10× menos que antes |

Reglas para que no vuelva a pasar (para quien toque el código):

- **Nunca** traer `intervals_activity_details.streams` salvo en el detalle de UNA actividad o para calcular algo que se va a GUARDAR.
- Todo lo que se calcule sobre el histórico completo se **guarda** (como `athlete_picos`) con una clave de invalidación barata; no se recalcula por visita.
- Una caché en memoria de la función sirve poco en Vercel (cada instancia tiene la suya y se apagan): no cuenta como solución.
- Las policies de las tablas grandes no pueden llamar a funciones **por fila**: usar `athlete_id = any ((select fn_mis_atletas_ids())::uuid[])` (patrón de la 8).

## Cuántos atletas aguanta

Con 9 aplicada, una visita normal a Analítica lee ~220 bloques (~1,7 MB) y a Actividades unas decenas; una visita sin 9, ~2.100 y ~700.
Es decir, unas **10 veces menos IO por visita**: lo que antes agotaba el presupuesto con un par de atletas abriendo la pestaña a la vez
da ahora para decenas. Lo único caro que queda es el **primer cálculo del día** de cada atleta (una vez; el «90 días» cambia con el día)
y las importaciones masivas.
