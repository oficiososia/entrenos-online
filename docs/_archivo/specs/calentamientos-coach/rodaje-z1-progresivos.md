# Rodaje Z1 con progresivos — forma de sesión confirmada, SEMBRADA

**Estado**: extraída y confirmada por el coach (2026-08-05) y **sembrada dos días
después**.

> ✅ **Corregido el 2026-08-18.** Esta cabecera decía «**NO sembrada aún**» y la
> §"Por qué no está sembrada" planteaba una decisión abierta entre «familia
> nueva» y «bloque propio». **Se eligió la familia nueva y se aplicó**:
> `supabase/migrations/20260807062706_seed_familia_rodaje_z1_progresivos.sql`
> («Familia nueva: rodaje Z1 con progresivos (carrera)»), que inserta en
> `workout_families`, `workout_blocks` y `workouts` para N1–N10. Las cifras de
> «24 sesiones / 19,7%» de aquí coinciden con la cabecera de esa migración.
> Todo lo que este documento presente como pendiente de decidir, ya está
> decidido.
>
> Dos afirmaciones sueltas que además eran falsas:
> - «`workout_blocks` exige … × **familia**» — `family_id` es **nullable**
>   (`lib/database.types.ts:2821`, opcional en Insert `:2849`). Las otras cuatro
>   coordenadas sí son NOT NULL.
> - «Las formas reales (**21 sesiones**)» no cuadra con su propia tabla, cuyas
>   16 filas suman **20**. Sin verificar cuál de los dos números es el bueno: no
>   se toca ninguno.

## Qué es

Forma de sesión de carrera detectada en la temporada 2025-26: **24 sesiones (el
19,7% de la carrera)** con los tres actos y ningún bloque principal. El coach la
confirma: es un **tipo de rodaje** — Z1 por función, con progresivos cortos como
activación interna "por no hacer todo continuo".

Esqueleto único con dosis variable (regla del relleno, r=0,98 en el histórico):

```
N' suaves  +  Mx40-60" progresivos  +  P' suaves
```

- preparación: 10-40' (mediana 20-30')
- progresivos: 4-8 reps, casi siempre 40" — **6x40" domina**
- cierre: 5-10'

## Las formas reales (21 sesiones; 3 sueltas sin rodaje alrededor, excluidas)

| Frec. | Literal |
|---|---|
| 2 | `20' suaves + 6x40" progresivos + 10' suaves` |
| 2 | `20' suaves + 6x60" progresivos + 10' suaves` |
| 2 | `30' suaves + 8x40" progresivos + 5' suaves` |
| 2 | `20' suaves + 6x40" progresivos + 5' suaves` |
| 1 | `30' Z1 + 6x40" progresivos + 8' muy suaves` |
| 1 | `30' z1 + 6x30" prog a z5 + 5' z1` |
| 1 | `30' suaves + 5x40" progresivos + 10' suaves` |
| 1 | `20' suaves + 4x60" progresivos + 10' suaves` |
| 1 | `30' suaves + 6x40" progresivos + 5' suaves` |
| 1 | `30' suaves + 6x40" progresivos + 10' suaves` |
| 1 | `15' suaves + 6x40" progresivos + 5' suaves` |
| 1 | `10' suaves + 6x40" progresivos + 5' suaves` |
| 1 | `10' suaves + 4x40" progresivos + 5' suaves` |
| 1 | `40' suaves + 4x40" progresivos + 5' suaves` |
| 1 | `25' suaves + 6x40" progresivos + 5' suaves` |
| 1 | `40' suaves + 6x40" progresivos + 5' suaves` |

Fuente auditable (fuera del repo, datos de atletas):
`C:\Users\migue\Desktop\historico-tp\extraccion\y2526\calentamientos.json`,
registros con `hay_bloque_principal_en_sesion: false`.

## Por qué no está sembrada

> [!WARNING]
> **Este apartado y el siguiente están CADUCADOS: la familia SÍ se sembró**, con la opción 1
> (familia nueva), en `20260807062706_seed_familia_rodaje_z1_progresivos.sql`. La «decisión
> pendiente» de abajo **ya se tomó**. Se deja el texto porque explica el porqué de la opción
> elegida. *Anotado el 2026-08-24; el aviso de la cabecera ya lo decía, este es para quien
> entre directo por aquí.*

`workouts.block_id` es NOT NULL y `workout_blocks` exige disciplina × zona ×
objetivo × nivel × familia — con la propagación N1-N10 que **se aborta si falta
la regla de escalado** y la escalera curada (104 peldaños, `peldano_locked`).
Sembrar 16 entrenos sueltos sin decidir su encaje corrompería esos invariantes.

**Decisión pendiente (del coach), una de dos:**

1. **Familia nueva** "rodaje Z1 con progresivos" (carrera, Z1) con regla de
   escalado por duración de la preparación — la dosis de progresivos es casi
   invariante (6x40"), así que la escalera natural es 10'→40' de rodaje.
2. **Bloque propio del coach** (`workout_blocks.owner_user_id`) fuera de la
   escalera, con estas 16 formas como variaciones literales sin propagación.

La opción 1 encaja con el sistema; la 2 preserva el literal sin diseñar nada.
El multi-zona NO bloquea esto: la sesión es Z1 por función (doctrina Cejuela) y
los progresivos viven en la estructura/descripción, no en la zona del bloque.
