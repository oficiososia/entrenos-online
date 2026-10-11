# Semántica de progresiones — catálogo completo (322 celdas sembradas)

> **Estado**: sembrado en BD el 2026-08-05 con `origen='agente'` en el 100 % de las
> celdas — el lápiz rojo del coach corrige encima (ese es el circuito pactado).
> Contrato y estilo: los del piloto
> ([`semantica-progresiones-piloto.md`](../../../specs/autoria-directa-entrenador/semantica-progresiones-piloto.md)) — las 45
> celdas del piloto van sembradas **tal cual** (con la señal recalculada a hoy), las
> 16 de los cierres Z3 con la semántica de sus docs
> ([activar](cierre-columna-z3-activar.md) §5, [mantenimiento](cierre-columna-z3-mantenimiento.md) §5),
> y las 261 restantes de lectura nueva, entreno a entreno (~2.600 descripciones).
> La `linealidad` de las 322 la computó Postgres en el propio UPDATE
> (`corr(variation_index, hardness/zone_amount)` sobre la espina), no se transcribió.
> Blocks 10 y 20: `sin_cerrar` + confianza baja, sin tercer enum (respuesta del coach
> a Q1, 2026-08-04). Backup previo:
> `C:\Users\migue\entrenos-backups\semantica-catalogo-2026-08-05.jsonl`
> (rollback = `SET progression_semantics = NULL WHERE id IN (…)`).

## 1. Censo

| Tramo | Bloques | Qué se hizo |
|---|---:|---|
| **Semantizadas** (≥8 entrenos en la espina) | **322** | `progression_semantics` v1 completo |
| Parciales (2–7 en espina) — fuera de alcance | 16 | nado Z3 · Activar N1–N10 (ids 524–532, 512; 2 entrenos cada una) y nado Z8 · Mantenimiento N5–N10 (261–266; 3 cada una) |
| Foto única (1 en espina) | 90 | sin escalera que leer |
| Sin espina (0) | 34 | sin contenido |
| **Total** | **462** | |

## 2. Reparto dirección × volumen por disciplina

| Disciplina | → continuo · constante | → continuo · creciente | ⟳ rotación · constante | ⟳ rotación · creciente | Total |
|---|---:|---:|---:|---:|---:|
| Carrera | 144 | 42 | — | — | 186 |
| Ciclismo | 32 | 11 | 20 | 10 | 73 |
| Natación | 26 | 10 | 27 | — | 63 |
| **Total** | **249** | **63** | **47** | **10** | **322** |

El patrón del piloto ("carrera = rampas, nado Z6 = rotaciones") se sostiene y se
afina: **la rotación vive en nado Z5/Z6 y en bici Z6-habilidad/Z7**; carrera es
rampa en las 186 celdas. La combinación `rotacion · creciente` — legal en el
dictado del coach pero ausente del piloto — existe: es bici Z7 · Mantenimiento
(225–234), que cicla la mini-rampa 40″→45″→50″ y suma repeticiones en la tercera
vuelta.

## 3. Cola de revisión del coach (62 celdas, ordenada)

Primero las 2 bajas, luego las 60 medias agrupadas por familia (dentro de cada
familia, por nivel). Los flags son los persistidos.

| # | Celdas | Familia | Conf | Flags | Por qué está en la cola |
|---|---|---|---|---|---|
| 1 | **10, 20** | carrera Z3 · Activar/Mant N10 | **baja** | `sin_cerrar` `sobre_fijo` `desvio_repertorio` `sin_medir_parcial` | columna sin cerrar por doctrina (Q1); `creciente` provisional |
| 2 | 21 | bici Z4 · Activar N10 | media | `h_falsos_parser` | dureza plana medida (texto libre "subiendo puerto"); dos escaleras de 5 empaquetadas |
| 3 | 69–72 | nado Z5 · Habilidad N7–N10 | media | `deriva_pieza_larga` (+`mecanica_contradice` en 71) | rotación con señal gris (lh 0,23–0,51); Z5 prescrito como 95 % del ritmo Z6 |
| 4 | 83 | bici Z5 · Habilidad N10 | media | `za_falsos_parser` `desvio_repertorio` | tres gramáticas mezcladas; salto de dosis 20′→30′ en v8 |
| 5 | 142–144 | nado Z6 · Mant N8–N10 | media | `deriva_pieza_larga` `senal_contradice_lectura` `zona_mixta_v1` | (del piloto) lin v engañosa por la cola Z5 de v1 |
| 6 | 155–164 | bici Z6 · Habilidad N1–N10 | media | `sin_medir_parcial` `mecanica_contradice` (+`serie_identica_niveles` en 155-158, 161-162) | rotación de formas multi-zona con media escalera sin medir; mechanic dice consolidación |
| 7 | 195–204 | nado Z7 · Desarrollo N1–N10 | media | `sin_medir_parcial` | 2/10 medidos (la cadencia C/ no parsea); v4≡v5 duplicados en N1–N7 |
| 8 | 205–214 | nado Z7 · Mant N1–N10 | media | `serie_identica_niveles` `sin_medir_parcial` | 2/10 medidos; N1–N4 serie idéntica; v8≡v9 duplicados |
| 9 | 215–224 | bici Z7 · Desarrollo N1–N10 | media | `mecanica_contradice` (+`serie_identica_niveles` en 215-220) | rotación cíclica sin v1 en toda la columna; mechanic dice densidad |
| 10 | 225–234 | bici Z7 · Mant N1–N10 | media | `mecanica_contradice` (+`serie_identica_niveles` en 225-230) | `rotacion·creciente` (el combo nuevo); sin v1; creciente entre vueltas, no monótono |
| 11 | 245 | carrera Z7 · Mant N1 | media | `senal_contradice_lectura` | la dosis salta 60″→120″ en v5 y se clava |

## 4. Celdas con `mecanica_contradice` (35)

`progression_mechanic` choca con la lectura; el clasificador mecánico necesita
revisión en estas familias:

- **71** (nado Z5 hab N9): mechanic `densidad`, lectura rotación.
- **124** (nado Z6 hab N10, la ejemplar): mechanic `densidad`, lectura rotación (ya en el piloto).
- **125–127** (nado Z6 prog N1–N3): mechanic `consolidacion`, lectura creciente por repeticiones (ya en el piloto).
- **155–164** (bici Z6 hab, 10): mechanic `consolidacion`, lectura rotación de formas.
- **215–224** (bici Z7 des, 10): mechanic `densidad`, lectura rotación cíclica.
- **225–234** (bici Z7 mant, 10): mechanic `consolidacion`, lectura rotación · creciente.

El patrón: el clasificador mecánico acierta en las rampas de carrera y falla
sistemáticamente en **todo lo que cicla** (bici Z6-hab/Z7 entera, nado Z5-hab).

## 5. Hallazgos de lectura (lo que un entrenador querría saber)

1. **El tipo "creciente" no era raro: son 73 celdas, y 40 están en carrera.** Las
   cuatro columnas "Progresión a máximo volumen" de carrera (Z4/Z5/Z6/Z7, ids
   533–592) usan el mecanismo exacto del piloto de nado: suma repeticiones a pieza
   fija → cuando revienta, crece la pieza → se reagrupa → remata en continuo. Con
   matiz de señal: en Z4/Z5 la dureza acompaña (lh 0,77–0,93) y en Z6/Z7 es
   **ciega** (lh −0,37…0,43 con lv 0,95–0,99) — exactamente el caso frontera §3.4
   del piloto, ahora a escala.
2. **Las columnas 5xx rompen la ley dura de topes continuos; el material del coach
   no.** Z5-habilidad remata en 3.000→10.000 m de Z5 del tirón (techo de doctrina:
   ~5′); Z6-progresión mete piezas de 600–1.000 m (techo: 400 m, "jamás más en 20
   bloques"); Z7 usa piezas de 450–700 m / 2′ (techo: 1′50″). En cambio, donde el
   material es suyo la escalera FRENA sola bajo el techo: Z5-activar/mant nunca
   llegan al seguido (acaban en 3×1000 o pirámides), Z6-activar/mant paran en
   400 m / 1′, nado Z8 para en 75 m. Las 5xx parecen sembradas sin la ley dura:
   candidatas a re-generación o a bendición explícita del coach.
3. **Carrera Z8 confirma la ley del detector (doctrina 5.bis) en BD**: desarrollo
   N7–N10 (291–294) nunca consolida a una pieza — remata en DOS con el mayor
   macro-descanso de la escalera (2×300 R6′ → 2×400 R7′ → 2×500 R8′) — y
   mantenimiento es la misma escalera "prog a Z8" (tiempo en zona ≈ 50 % del
   nominal). El molde de 60″ (287–290 ≡ 295–298) sí consolida al seguido: la forma
   del techo depende de la escala de la dosis, no solo de la zona.
4. **Bici Z7 es otra doctrina y la BD lo sabe**: no consolida — cicla. Desarrollo
   rota el envoltorio en tres ciclos (combos 60″Z6+Z7 → bloques de pie/sentado →
   combos invertidos) con la pieza ondulando 40″→45″→50″ y R plano; mantenimiento
   cicla la mini-rampa tres veces y la tercera vuelta suma repes. La dureza plana
   (lh 0,03–0,07) es la firma que la doctrina predijo ("ciclos simétricos, R′
   plano") — y el único sitio del catálogo donde vive `rotacion · creciente`.
5. **Deuda de datos concreta que la siembra dejó fichada en flags/notas**: 40
   celdas sin señal utilizable (bici Z8 escribe "al 100 %" sin etiqueta de zona →
   0/10 medidos; nado Z7 usa cadencia "C/" → 2/10), columnas enteras sin v1 (bici
   Z7 ×2, más 241 y 291 sueltos), peldaños duplicados dentro del mismo bloque
   (v7≡v8 en bici Z8 N1–N4, v6≡v7 en N1–N6, v4≡v5 en nado Z7 N1–N7, v7≡v8 en 103),
   y erratas de material heredadas (el v2 de 33/34 dobla el volumen — ¿4× por 2×? —,
   el v8 de 35/36 escribe `+5000` donde la cuenta pide `+500`, y 235/236 llevan
   `r=4x`/`r=2z` que 237 corrige). Nada de esto bloqueó la clasificación: la
   perilla salió de leer.

## 6. Verificación final (SQL, 2026-08-05)

```sql
with s as (select id, progression_semantics sem from workout_blocks where progression_semantics is not null),
espina as (select block_id, count(*) n from workouts where variation_index is not null group by block_id)
select 'total' k, count(*)::text v from s
union all select 'origen_no_agente', count(*)::text from s where sem->>'origen' <> 'agente'
union all select 'fuera_alcance', count(*)::text from s left join espina e on e.block_id=s.id where coalesce(e.n,0)<8
union all select 'dir_'||(sem->>'direccion'), count(*)::text from s group by sem->>'direccion'
union all select 'vol_'||(sem->>'volumen_zona'), count(*)::text from s group by sem->>'volumen_zona'
union all select 'conf_'||(sem->>'confianza'), count(*)::text from s group by sem->>'confianza'
order by 1;
```

| k | v |
|---|---|
| total | **322** |
| origen_no_agente | **0** |
| fuera_alcance | 0 |
| dir_hacia_continuo | 265 |
| dir_rotacion | 57 |
| vol_constante | 249 |
| vol_creciente | 73 |
| conf_alta | 260 |
| conf_media | 60 |
| conf_baja | 2 |

Comprobaciones adicionales ejecutadas con resultado 0: `v` distinto de 1, celdas
sin `esqueleto`/`perilla`, `linealidad.calculada_en` distinta de 2026-08-05.
Spot-check de estructura contra el piloto: block 124 conserva su clasificación
exacta (rotación · constante, lh −0,324, 10 medidos, 3 flags).

## 7. Re-lectura post-parser (21 celdas, 2026-08-05 tarde)

Tras el arreglo de descansos sin zona
([`arreglo-descansos-sin-zona.md`](arreglo-descansos-sin-zona.md)), las 21 celdas
con |Δ lin dureza| > 0,3 — todas de nado Z6 — se re-leyeron con la dureza curada
**peldaño a peldaño**. Backup previo:
`C:\Users\migue\entrenos-backups\relectura-nado-z6-2026-08-05.jsonl`.
**Veredicto: las 21 siguen siendo rotación · constante — 0 cambios de dirección.**
La corr positiva nueva no es rampa en ninguna: son tres artefactos de forma
distintos, visibles solo fila a fila.

| Celdas | lh antes → después | Antes (flags/conf) | Después | Por qué NO es rampa |
|---|---|---|---|---|
| 105–108 | −0,61 → +0,49 | `h_falsos_parser` · alta | `h_falsos_parser` **retirado**; entra `za_falsos_parser` · alta | v2–v10 es **meseta** de dureza 0,17; la corr la fabrican el v1 blando (bloques de 50s) y el pico del v8 — que es OTRO bug: sus `4×25` van sin zona (P0-5) |
| 109–114 | −0,25…−0,48 → +0,47…+0,58 | sin flags de parser · alta | entra `za_falsos_parser` (los 25s del v8 sin zona) · alta | misma meseta (0,07–0,11) con arranque blando |
| 115–118, 121–123 | −0,32…+0,32 → +0,36…+0,74 | sin `deriva` · alta | entra `deriva_pieza_larga`; perilla reescrita ("la dureza ondula **con tendencia al alza**; de fondo la pieza larga crece 100→150→200/250/300") · alta | la dureza sigue ondulando entre vecinos (0,25→0,20→0,26→0,19→0,45→0,33) y el v10 no culmina nada — la señal curada **confirma la deriva de Q2**, no una fusión |
| 124 | −0,32 → +0,49 | 3 flags · alta | intacta; nota ampliada | ídem: artefacto del arranque blando |
| **142–144** | **−0,71…−0,82 → +0,67…+0,75** | `senal_contradice_lectura` · **media** | flag **retirado**; perilla reescrita; **confianza alta** | es un **escalón, no una rampa**: v1–v3 blandos (mandan los 25s, h 0,06–0,10), v4–v10 meseta (mandan los 100s, h 0,11–0,17); el v10 mide lo mismo que el v8 — no hay continuo final. La frase sembrada "el final es más amable que el arranque" era herencia de la señal envenenada y se retira: el final es algo más duro, y la transición ocurre pronto (v3→v4) |

Saldo de esta ronda: **7 flags retirados** (4 `h_falsos_parser`, 3 `senal_contradice_lectura`),
17 añadidos donde la relectura los vio (10 `za_falsos_parser` por los 25s sin zona
del v8 — P0-5 —, 7 `deriva_pieza_larga`), 3 confianzas suben media→alta (la cola
de revisión del §3 queda en **59**; 142–144 salen de ella). Las 10 celdas de nado
Z7 cuya dureza colapsó a null (197–200, 205–210) **no se tocaron**: su
`sin_medir_parcial` sigue siendo verdad hasta la re-notación del P0-5. Ningún
`origen='coach'` encontrado (guarda activa en el UPDATE igualmente).

## 8. Re-lectura post-zona-de-celda (53 celdas, 2026-08-06)

El P0-5 ([`zona-de-celda-en-la-medida.md`](../../../specs/autoria-directa-entrenador/zona-de-celda-en-la-medida.md)) hizo
que **columnas que se sembraron ciegas tuvieran señal por primera vez**: nado Z7
pasa de 40/200 a 200/200 medidos y bici Z8 de 0/200 a 200/200. Re-leídas las 53
celdas con drift >0,3 (menos b546, ver abajo) más 9 de higiene de flags que el
propio doc del arreglo deja asignadas — **61 celdas tocadas, 0 cambios de
dirección**. Backup de los campos mutados (confianza/flags/nota; el resto del
jsonb no se toca en ninguna):
`C:\Users\migue\entrenos-backups\relectura-zona-de-celda-2026-08-06.jsonl`.

| Familia | Antes | Después | Lectura con la señal real |
|---|---|---|---|
| **nado Z7 des. (195–204)** y **mant. (205–214)** — 20 | `sin_medir_parcial` · **media** · 2/10 medidos | flag **retirado** · **alta** · 10/10 | **Confirma lo escrito a ciegas**, sin un matiz que cambiar: la pieza crece 50→75→100 y el v10 es SIEMPRE serie pura de la grande (4×75 … 9×100), con el volumen oscilando sin tendencia. Aviso persistido: la corr de dureza **no es comparable entre niveles** de esta columna (0,08 en N5 … 0,84 en N9) porque continuidad = pieza/volumen y aquí quien se mueve es el volumen — el pico del v4 en mantenimiento (0,43) es el peldaño de MENOS volumen, no el más duro |
| **bici Z8 desarrollo (267–276)** — 10 | `sin_medir_parcial` · alta · 0/10 | `h_falsos_parser` · alta · 10/10 | Confirmada y ahora **medida**: volumen CLAVADO (120″/180″/240″/300″), piezas de 9 a 4 y el reparto migrando del 10″/20″ al 30″ (v10 = 4–10×30″) — la "arquitectura del descanso" de la doctrina §3, con bl.273/276 respondiendo a su propia cita. Pero v4–v8 miden fundido (la pirámide `30″+20″+10″` no lleva descanso interno y el `R′=3′.` con punto no corta): esos picos 0,33–0,54 son falsos |
| **bici Z8 mantenimiento (277–286)** — 10 | `sin_medir_parcial` · alta · 0/10 | `dureza_ciega` · alta · 10/10 | **La dureza corre AL REVÉS** — ver abajo |
| nado Z6 activar (105–114) — 10 | `za_falsos_parser` | **retirado** | el v8 sanó (0,333→0,167 en N1–4) y cae exacto sobre la meseta que la lectura describía: b105 queda v1 0,067 · v2–v10 clavados en 0,167. b114 mide 1.500 m en los diez (lv null) y gana canónico |
| nado Z6 habilidad (123, 124) — 2 | 124 con `za_falsos_parser` | **retirado** en 124 | b124 mide **1.800 m clavados en los diez**: la afirmación del piloto queda confirmada por la BD y gana canónico. b123: el lv +0,72 es deriva de ±5% (1.650→1.800), no un creciente |
| bici Z6 habilidad (163, 164) — 2 | `sin_medir_parcial` · media | **+ `h_falsos_parser`** · sigue **media** | gana medida (5-6→9 de 10) y |ld| cae a 0,06–0,13 = firma de rotación; pero quedan filas basura que el guard no cura (el descenso multi-zona mide h=1,000 con za 240 porque solo cuenta el fragmento PZ6) → no sube de media |
| nado Z8 (255–258) — 4 | `za_falsos_parser` · alta | igual, nota nueva | **regresión localizada**: la herencia SOBRE-cuenta. En `3x(2x50 c/2 Z8 + 400)` el `400` es el nado de recuperación, pero como paso mudo en grupo unánime hereda Z8 → el v5 mide za 1.500 con 300 m de trabajo real |
| carrera Z3 N10 (10, 20) — 2 | `sin_medir_parcial` · baja | **retirado** · sigue **baja** | el v6 ganó medida: el mecanismo del sobre fijo queda MEDIDO (b10: zona 1.200″→4.800″, del 25% al 100% del sobre de 80′). Sigue baja **por la decisión de doctrina del coach**, no por falta de medida |
| nado Z5 N9 (71) — 1 | media | igual, nota nueva | **no re-clasificada a propósito**: las 28 filas de b69–72 siguen bloqueadas por el guard de unanimidad; la semántica espera la re-notación del coach |
| carrera Z5 N3 (546) | — | **NO tocada** | está entre las que el coach acaba de zanjar (nota suya, confianza alta): su `linealidad` ya la recalculó el propio arreglo y aquí no se toca nada más |

**Qué resultó ser bici Z8 mantenimiento** (la pregunta del encargo): ni rotación
ni rampa invertida — **volumen creciente puro con la métrica corriendo hacia
atrás**. En b283/b285 la pieza es 10″ en LOS DIEZ peldaños y lo único que se
mueve son las repeticiones (3→16, 5→18) y el volumen (lv +0,99). Como
`hardness` = continuidad = pieza / total y la pieza está clavada, **cada
repetición extra BAJA la dureza** (0,256→0,062, ld −0,95): 16×10″ all-out no es
más fácil que 3×10″. No es que el peldaño 1 sea más duro que el 10 — es la
métrica la que va del revés. Se etiqueta `dureza_ciega` en su lectura extrema
(no es que no vea el creciente: lo mide invertido) y la dirección se mantiene
`hacia_continuo` como la menos mala de un enum de dos, dejando dicho en la nota
que aquí **no se funde nada** (igual que en el caso `sobre_fijo`, sin inventar
un tercer valor que el coach ya descartó en Q1). Implicación para el Boceto B:
el sparkline de estas diez celdas dibujará la escalera descendiendo, y hay que
leerlo al revés o invertirlo para columnas de pieza fija.

**Cola de revisión del coach: de 59 a 39** (37 media + 2 baja). Salen las 20 de
nado Z7 al ganar señal; entran 0. Las 39 que quedan son: b10/b20 (baja, doctrina
sin cerrar), b21, b69–72, b83, b155–164, b215–224, b225–234 y b245 — es decir,
lo que sigue sin medida fiable (guard de unanimidad, texto libre de bici) más las
dos columnas cíclicas de bici Z7.

Verificación tras esta ronda (SQL): 322 con semántica · 0 con `origen<>'agente'`
· 0 `sin_medir_parcial` en nado Z7, bici Z8 y b10/b20 · 0 `za_falsos_parser` en
105–114 · 10 `dureza_ciega` en 277–286 · 10 `h_falsos_parser` en 267–276 · 0
flags fuera del vocabulario cerrado · reparto de dirección intacto (265/57) ·
nota del coach en b546 intacta · b69–72 sin tocar en confianza.
