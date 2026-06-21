-- Catálogo editable por el entrenador (Hoja del catálogo).
--
-- Contexto: la Biblioteca pasa a ser una hoja tipo Excel donde el coach edita
-- cualquier celda (zona × objetivo × nivel). Hasta ahora TODOS los bloques eran
-- canónicos (owner_user_id IS NULL) y las RLS solo permiten al coach editar lo
-- propio (owner_user_id = auth.uid()), de modo que el coach no podía editar ni
-- una sola celda existente.
--
-- Decisión (app de un único entrenador, "modelo único sin legacy"): el coach es
-- dueño del catálogo. Reclamamos los bloques canónicos como suyos para que las
-- RLS de UPDATE/DELETE ya existentes le permitan editarlos in situ.
--
-- Idempotente: solo actúa si existe EXACTAMENTE un coach. Con 0 ó >1 coaches no
-- toca nada (evita asignar el catálogo al coach equivocado en multi-tenant).
do $$
declare
  coach_id uuid;
  coach_count int;
begin
  select count(*) into coach_count from public.profiles where role = 'coach';

  if coach_count = 1 then
    select id into coach_id from public.profiles where role = 'coach';

    update public.workout_blocks
    set owner_user_id = coach_id
    where owner_user_id is null;

    raise notice 'Catálogo reclamado por el coach %', coach_id;
  else
    raise notice 'Saltado: % coaches (se requiere exactamente 1)', coach_count;
  end if;
end $$;
