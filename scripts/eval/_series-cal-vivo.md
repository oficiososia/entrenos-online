# Calentamientos de natación EN VIVO — ¿bloques con series?

> Generado por el camino real (`propose_swim_warmups` → `generateSwimBlock`), modelo por defecto de `swim_session`. `run_id` = `cal-series-CONTROL`.

> Al lado de cada propuesta, un calentamiento REAL suyo de la MISMA zona principal (cruce por fecha entre `analisis-zona-calentamiento/natacion/pares.json` y los recompuestos del histórico). **El corte entre series de los suyos lo puso la importación, no él.**


---

## Z4 · 1600 m · N5

Doctrina pedida: **2-3 series** de ~800 m (`lib/ai/swim/warmup-series.ts`). Generado en 96 s.


### GENERADO — Patada + movilidad · 1500 m · 1 series

```
1. 1500Z1   [crol · nado]
   nota: Estructura interna sugerida (manteniendo Z1-Z2): 400 nado suave (soltar) → 8x50 patada con tabla (activar tren inferior, r=15") → 4x50 tecnica (r=10", centrado en alineación/agarre) → 4x100 nado Z2 (c
```

Parseado (lo que ve el motor):

```
1500Z1 Estructura interna sugerida (manteniendo Z1-Z2): 400 nado suave (soltar) → 8x50 patada con tabla (activar tren inferior, r=15") → 4x50 tecnica (r=10", centrado en alineación/agarre) → 4x100 nado Z2 (c
```

*Razonamiento:* Calentamiento largo y económico en Z1-Z2 con bloque de patada intercalado para activar el tren inferior, y un priming breve a Z4 para “encontrar el ritmo” del main sin fatigar; tocar umbral al final encaja con la importancia de Z4 como zona de rendimiento clave [Zonas de Intensidad en Triatlón — Sistema Z1-Z8 · Z4 — Umbral].


Comprobaciones con AVISO:

- **Activación según la zona del principal** — El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.


Avisos: `Metraje 1500 m frente a los 1600 m pedidos (tolerancia ±80 m): revísalo antes de guardar.` · `Activación según la zona del principal: El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.`


### GENERADO — Escalera ascendente · 1600 m · 2 series

```
1. 15x100Z1 c/1'50"   [crol]
   nota: Fases dentro del bloque: 1-6 soltura Z1; 7-10 técnica (p.ej., 25 scull/agarre + 75 nado suave, alterna posiciones); 11-15 build suave a Z2 sin fatigar.
2. 4x25Z4 r=30"   [crol · nado]
   nota: Progresivos 1-4 hasta encontrar ritmo del main (sin esprintar).
```

Parseado (lo que ve el motor):

```
15x100Z1 c/1'50" + 4x25Z4 r=30"
```

*Razonamiento:* Calentamiento completo en Z1-Z2 con técnica intercalada y activación ascendente, rematado con un puente breve a Z4 para no “entrar en frío” al umbral, coherente con que Z4 es “la zona de mayor impacto en el rendimiento” [Zonas de Intensidad en Triatlón — Sistema Z1-Z8 · Z4 — Umbral]; alternativa viable: 3x(100+150+200) en Z1-Z2 con mismo reparto de fases (pedible como pieza aparte).


### SUYO, misma zona — 2024-08-30 · 2000 m · 3 series

```
1. 8x100/10" AL tubo   [800 m · preparacion]
2. 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1   [400 m · preparacion]
3. 4x 200/20"   [800 m · preparacion]
```

*Su principal ese día:* `4x 200/20" + 100/10"Z4 2x 200 AL ESP/Z1 4x50 PN`


---

## Resumen

| zona | metros | series generadas | series suyas (misma zona) |
|---|---|---|---|
| Z4 | 1600 | 1, 2 | 3 |

**Coste**: 2 llamadas, 0.0912 USD. Registrado en `ai_usage` con `run_id = cal-series-CONTROL`.
