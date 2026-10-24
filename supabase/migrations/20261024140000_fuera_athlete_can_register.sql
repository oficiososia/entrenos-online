-- ════════════════════════════════════════════════════════════════════════════
-- Fuera `athlete_can_register(email)` (24-oct-2026).
--
-- POR QUÉ: la llamaba el registro público de la app del atleta
-- (`entrenos-atleta/app/(auth)/actions.ts`, `registerAction`) antes del
-- `signUp`. El alta pública de Auth está cerrada (20261024120000) y la cuenta
-- del atleta se crea ahora POR INVITACIÓN al verificar el entrenador su alta
-- (`entrenos-atleta/lib/altas/acceso.ts`): el registro se ha retirado y la
-- función ya no la llama nadie (`git grep athlete_can_register` en los dos
-- repos: solo migraciones, documentación y tipos generados).
-- Además era un ORÁCULO: concedida a `anon`, respondía si un correo es el de
-- un atleta sin cuenta a cualquiera con la clave pública.
--
-- QUÉ PASA SIN APLICARLA: nada se rompe; el oráculo sigue abierto.
-- VUELTA ATRÁS: recrearla desde 20260529120000_athlete_self_service.sql.
-- ════════════════════════════════════════════════════════════════════════════

drop function if exists public.athlete_can_register(text);
