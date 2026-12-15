-- Preserve existing authorizations, but resolve the profile table independently
-- of the caller's search_path (including CRA document verification).
create or replace function public.empresa_do_utilizador_atual()
returns text
language sql stable security definer
set search_path = ''
as $function$
    select case when p.papel = 'admin' then p.registo_id else p.admin_id end
    from public.perfis p
    where p.id = auth.uid()
$function$;

create or replace function public.utilizador_atual_e_superadmin()
returns boolean
language sql stable security definer
set search_path = ''
as $function$
    select exists (
        select 1 from public.perfis p
        where p.id = auth.uid() and p.papel = 'superadmin'
    )
$function$;
