-- Alinea el nombre visible del objetivo al vocabulario del Excel del entrenador.
-- El Excel solo dice "Desarrollo" (sin el sufijo "(genérico)"). El `code` NO se
-- toca: es la clave estable que usan la IA, el system-prompt y las server actions.
update public.objectives
set name = 'Desarrollo'
where code = 'desarrollo_generico' and name <> 'Desarrollo';
