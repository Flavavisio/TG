-- A ausência de registo mantém o extra desligado. Fora da sincronização dos administradores.
create table public.tg_plantrack (
 admin_id text primary key references public.administradores(id) on delete cascade,
 ativado_em timestamptz not null default now()
);
alter table public.tg_plantrack enable row level security;
revoke all on public.tg_plantrack from public, anon, authenticated;
grant select, delete on public.tg_plantrack to authenticated;
grant insert (admin_id) on public.tg_plantrack to authenticated;

create policy plantrack_consultar on public.tg_plantrack for select to authenticated
using (
 (select public.tg_papel()) = 'superadmin'
 or (
  (select public.tg_papel()) in ('admin','subadmin','encarregado')
  and admin_id = (select public.empresa_do_utilizador_atual())
  and exists (
   select 1 from public.administradores a join public.licencas l on l.admin_id=a.id
   where a.id=tg_plantrack.admin_id and a.ativo and not coalesce(a.eh_distribuidor,false)
    and a.pack_atual in ('pro','pro_plus','supreme')
    and l.ativa and l.data_expiracao>now() and l.plano not like 'demo%'
  )
 )
);
create policy plantrack_ativar on public.tg_plantrack for insert to authenticated
with check (
 (select public.tg_papel()) = 'superadmin'
 and exists (
  select 1 from public.administradores a join public.licencas l on l.admin_id=a.id
  where a.id=tg_plantrack.admin_id and a.ativo and not coalesce(a.eh_distribuidor,false)
   and a.pack_atual in ('pro','pro_plus','supreme')
   and l.ativa and l.data_expiracao>now() and l.plano not like 'demo%'
 )
);
create policy plantrack_desativar on public.tg_plantrack for delete to authenticated
using ((select public.tg_papel())='superadmin');
