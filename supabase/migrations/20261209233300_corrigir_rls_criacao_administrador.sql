-- A política de INSERT consultava administradores diretamente e o PostgreSQL
-- voltava a expandir as políticas da mesma tabela num UPSERT com RETURNING.
create function tg_internal.tg_empresa_atual_eh_distribuidor()
returns boolean
language sql stable security definer set search_path = ''
as $$
    select exists (
        select 1
        from public.administradores
        where id = (select public.tg_admin_id())
          and eh_distribuidor is true
    );
$$;

revoke all on function tg_internal.tg_empresa_atual_eh_distribuidor() from public, anon, authenticated;
grant execute on function tg_internal.tg_empresa_atual_eh_distribuidor() to authenticated;

alter policy administradores_ins_distribuidor on public.administradores
    to authenticated
    with check (
        distribuidor_id = (select public.tg_admin_id())
        and (select tg_internal.tg_empresa_atual_eh_distribuidor())
    );
