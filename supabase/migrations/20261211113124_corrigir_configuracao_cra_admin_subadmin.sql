-- "empresa" is also a column of administradores. Use the positional argument
-- so the SQL function compares a.id with the tenant ID, never with a.empresa.
create or replace function tg_private.cra_area_elegivel(empresa text)
returns boolean language sql stable security definer set search_path = '' as $$
    select $1 = public.tg_admin_id() and exists (
        select 1 from public.administradores a
        where a.id = $1 and a.areas_negocio @> '["seguranca"]'::jsonb
    );
$$;

alter policy cra_config_criar on public.cra_configuracoes
    with check (tg_private.cra_area_elegivel(admin_id)
        and (select public.tg_papel()) in ('admin', 'subadmin'));

alter policy cra_config_editar on public.cra_configuracoes
    using (tg_private.cra_area_elegivel(admin_id)
        and (select public.tg_papel()) in ('admin', 'subadmin'))
    with check (tg_private.cra_area_elegivel(admin_id)
        and (select public.tg_papel()) in ('admin', 'subadmin'));
