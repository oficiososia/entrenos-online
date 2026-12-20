-- =============================================================================
-- EL DOCUMENTO DE CONOCIMIENTO DE UN ENTRENADOR SOLO LO CAMBIA ÉL (20-dic-2026)
-- =============================================================================
--
-- POR QUÉ: `knowledge_documents_write_coach` y `knowledge_chunks_write_coach`
-- (20260723170309_knowledge_methodology_coach_writes_rls.sql:85-102) son
-- `for all` con `fn_is_coach_or_admin()` y nada más: cualquier entrenador
-- edita, reindexa o borra el documento de otro. Quedó anotado en
-- docs/PENDIENTES.md (19-oct) y en 20261019180000_conocimiento_solo_entrenadores.sql.
-- Hasta hoy la tabla ni siquiera sabía de quién es cada documento.
--
-- QUÉ HACE (el diseño de docs/specs/reglamentos-carrera/propuesta.md §2.2 y §2.7):
--   1. `knowledge_documents.coach_id uuid null → auth.users`:
--        null      = catálogo GLOBAL (todo lo que hay hoy, y lo que siembran los
--                    scripts con la service role);
--        con valor = documento de ese entrenador.
--      Por defecto `auth.uid()`: lo que un entrenador crea desde /knowledge
--      (editor o ingesta de libros) es suyo sin tocar el código del insert.
--      Las filas existentes se quedan en null (global): se añade la columna
--      SIN default y el default se pone después, para que el ALTER no evalúe
--      `auth.uid()` fila a fila.
--   2. `fn_puede_escribir_conocimiento(coach_id)` (SECURITY DEFINER, mismo
--      patrón que `fn_is_coach_or_admin`): admin → siempre; coach → si el
--      documento es global o suyo; nadie más (ni `prueba`, ni atletas).
--      `fn_puede_escribir_documento(document_id)` hace lo mismo para los
--      fragmentos a través de su documento, sin reentrar en la RLS de
--      documentos en cada fila.
--   3. Un trigger impide CAMBIAR el dueño (coach_id) salvo al admin y a la
--      service role: la RLS no compara la fila vieja con la nueva, y sin él un
--      coach editaría un documento global poniéndose de dueño (USING pasa por
--      ser global, WITH CHECK por ser suyo) y se lo quedaría.
--   4. Las dos políticas de escritura pasan a usar esas funciones. Siguen
--      siendo `for all`: su USING también suma a la lectura, pero la lectura la
--      da `knowledge_*_read_coach` (todos los coach/admin) y NO cambia: el
--      conocimiento sigue siendo una biblioteca compartida que todos los
--      entrenadores LEEN (lo usan el copiloto y los generadores).
--
-- QUIÉN LO NOTA: hoy nadie (todos los documentos son globales y siguen como
-- estaban). A partir de aquí, lo que cree un entrenador solo lo cambian él y
-- el admin. Otro entrenador que lo intente recibe 0 filas (UPDATE/DELETE) o un
-- error de RLS (fragmentos), y la app le dice que no es suyo
-- (lib/knowledge/dueno.ts).
--
-- NO TOCA: la lectura; quién puede crear (coach/admin, como antes; un coach
-- puede crear un documento global con coach_id null o uno suyo, nunca a nombre
-- de otro); la service role (sigue con todo); `match_knowledge_chunks`.
--
-- Se escribe con `create or replace`, `alter policy` y, para el trigger,
-- `drop trigger if exists` + `create trigger`, así que vale por el MCP o por el
-- SQL Editor y se puede pegar dos veces.
--
-- VUELTA ATRÁS:
--   alter policy knowledge_documents_write_coach on public.knowledge_documents
--     using (public.fn_is_coach_or_admin()) with check (public.fn_is_coach_or_admin());
--   alter policy knowledge_chunks_write_coach on public.knowledge_chunks
--     using (public.fn_is_coach_or_admin()) with check (public.fn_is_coach_or_admin());
--   drop trigger if exists knowledge_documents_dueno_fijo on public.knowledge_documents;
--   (la columna coach_id y las funciones pueden quedarse: no estorban.)
-- =============================================================================

-- 1. De quién es cada documento -----------------------------------------------
alter table public.knowledge_documents
  add column if not exists coach_id uuid references auth.users(id) on delete set null;

alter table public.knowledge_documents
  alter column coach_id set default auth.uid();

comment on column public.knowledge_documents.coach_id is
  'Dueño del documento. null = catálogo global (lo editan coach y admin); con valor = solo ese entrenador y el admin lo cambian. Lo leen todos los coach/admin (knowledge_documents_read_coach). Por defecto auth.uid(). Ver 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql.';

create index if not exists knowledge_documents_coach_id_idx
  on public.knowledge_documents (coach_id);

-- 2. Quién puede escribir -----------------------------------------------------
create or replace function public.fn_puede_escribir_conocimiento(p_coach_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'admin'
        or (p.role = 'coach' and (p_coach_id is null or p_coach_id = p.id))
      )
  );
$$;

comment on function public.fn_puede_escribir_conocimiento(uuid) is
  'true si el usuario puede crear/cambiar/borrar un documento de conocimiento con ese coach_id: admin siempre; coach si es global (null) o suyo. SECURITY DEFINER como fn_is_coach_or_admin. Ver 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql.';

revoke all on function public.fn_puede_escribir_conocimiento(uuid) from public;
grant execute on function public.fn_puede_escribir_conocimiento(uuid) to authenticated;

create or replace function public.fn_puede_escribir_documento(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public.fn_puede_escribir_conocimiento(kd.coach_id)
       from public.knowledge_documents kd
      where kd.id = p_document_id),
    false
  );
$$;

comment on function public.fn_puede_escribir_documento(uuid) is
  'true si el usuario puede escribir los fragmentos de ese documento (la regla de fn_puede_escribir_conocimiento sobre su coach_id). false si el documento no existe. Ver 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql.';

revoke all on function public.fn_puede_escribir_documento(uuid) from public;
grant execute on function public.fn_puede_escribir_documento(uuid) to authenticated;

-- 3. El dueño no se cambia (salvo admin o service role) -------------------------
create or replace function public.fn_knowledge_dueno_fijo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.coach_id is distinct from old.coach_id
     and (select auth.uid()) is not null
     and not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin') then
    raise exception 'Solo el admin puede cambiar el dueño de un documento de conocimiento.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

comment on function public.fn_knowledge_dueno_fijo() is
  'Trigger: el coach_id de un documento de conocimiento solo lo cambian el admin o la service role (sin auth.uid()). Ver 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql.';

revoke all on function public.fn_knowledge_dueno_fijo() from public;

drop trigger if exists knowledge_documents_dueno_fijo on public.knowledge_documents;
create trigger knowledge_documents_dueno_fijo
  before update of coach_id on public.knowledge_documents
  for each row execute function public.fn_knowledge_dueno_fijo();

-- 4. Las políticas de escritura -----------------------------------------------
alter policy knowledge_documents_write_coach on public.knowledge_documents
  to authenticated
  using (public.fn_puede_escribir_conocimiento(coach_id))
  with check (public.fn_puede_escribir_conocimiento(coach_id));

comment on policy knowledge_documents_write_coach on public.knowledge_documents is
  'Escritura del catálogo de conocimiento: admin todo; coach los globales (coach_id null) y los suyos. La lectura la da knowledge_documents_read_coach. Ver 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql.';

alter policy knowledge_chunks_write_coach on public.knowledge_chunks
  to authenticated
  using (public.fn_puede_escribir_documento(document_id))
  with check (public.fn_puede_escribir_documento(document_id));

comment on policy knowledge_chunks_write_coach on public.knowledge_chunks is
  'Indexar/reindexar fragmentos: la misma regla que su documento (fn_puede_escribir_documento). Ver 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql.';
