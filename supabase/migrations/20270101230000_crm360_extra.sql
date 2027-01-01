-- A ausência de registo mantém o extra desligado. Fora da sincronização dos administradores.
create table public.tg_crm360 (
 admin_id text primary key references public.administradores(id) on delete cascade,
 ativado_em timestamptz not null default now()
);
alter table public.tg_crm360 enable row level security;
revoke all on public.tg_crm360 from public, anon, authenticated;
grant select, delete on public.tg_crm360 to authenticated;
grant insert (admin_id) on public.tg_crm360 to authenticated;

create policy crm360_consultar on public.tg_crm360 for select to authenticated
using (
 (select public.tg_papel()) = 'superadmin'
 or (
  (select public.tg_papel()) in ('admin','subadmin','vendedor')
  and admin_id = (select public.empresa_do_utilizador_atual())
  and exists (
   select 1 from public.administradores a join public.licencas l on l.admin_id=a.id
   where a.id=tg_crm360.admin_id and a.ativo and not coalesce(a.eh_distribuidor,false)
    and nullif(a.crm_plano,'') is not null and a.crm_expiracao>now() and a.pack_atual in ('pro','pro_plus','supreme')
    and l.ativa and l.data_expiracao>now() and l.plano not like 'demo%'
  )
 )
);
create policy crm360_ativar on public.tg_crm360 for insert to authenticated
with check (
 (select public.tg_papel()) = 'superadmin'
 and exists (
  select 1 from public.administradores a join public.licencas l on l.admin_id=a.id
  where a.id=tg_crm360.admin_id and a.ativo and not coalesce(a.eh_distribuidor,false)
   and nullif(a.crm_plano,'') is not null and a.crm_expiracao>now() and a.pack_atual in ('pro','pro_plus','supreme')
   and l.ativa and l.data_expiracao>now() and l.plano not like 'demo%'
 )
);
create policy crm360_desativar on public.tg_crm360 for delete to authenticated
using ((select public.tg_papel())='superadmin');

-- O identificador vazio representa a equipa.
create table public.tg_crm360_metas(
 admin_id text not null references public.administradores(id) on delete cascade,
 mes date not null check(extract(day from mes)=1),
 comercial text not null default '',
 valor numeric(14,2) not null check(valor>=0),
 primary key(admin_id,mes,comercial)
);
alter table public.tg_crm360_metas enable row level security;
revoke all on public.tg_crm360_metas from public,anon,authenticated;
grant select,insert,update on public.tg_crm360_metas to authenticated;
create policy crm360_gestao on public.tg_crm360_metas for all to authenticated
using ((select public.tg_papel()) in ('admin','subadmin')
 and admin_id=(select public.empresa_do_utilizador_atual())
 and exists(select from public.tg_crm360 a where a.admin_id=tg_crm360_metas.admin_id));
create policy crm360_individual on public.tg_crm360_metas for select to authenticated
using ((select public.tg_papel())='vendedor'
 and admin_id=(select public.empresa_do_utilizador_atual())
 and exists(select from public.tg_crm360 a where a.admin_id=tg_crm360_metas.admin_id)
 and comercial=(select registo_id from public.perfis where id=(select auth.uid())));
