create table public.tg_fixtrack_items (
 admin_id text not null references public.administradores(id) on delete cascade,
 report_id text not null references public.relatorios_especialidade(id) on delete cascade,
 item text not null check(length(item) between 1 and 100),
 descricao text not null check(length(trim(descricao)) between 1 and 600),
 prioridade text not null default 'avaliar' check(prioridade in ('avaliar','critica','moderada','baixa')),
 estado text not null default 'aberta' check(estado in ('aberta','proposta','correcao','validar','resolvida')),
 nota text not null default '' check(length(nota)<=1500),
 prazo date,
 revisao integer not null default 1,
 primary key(admin_id,report_id,item),
 check(estado<>'resolvida' or length(trim(nota))>0)
);
alter table public.tg_fixtrack_items enable row level security;
revoke all on public.tg_fixtrack_items from public,anon,authenticated;
grant select,insert on public.tg_fixtrack_items to authenticated;
grant update(prioridade,estado,nota,prazo,revisao) on public.tg_fixtrack_items to authenticated;
create policy fixtrack_items_empresa on public.tg_fixtrack_items for all to authenticated
using (
 (select public.tg_papel()) in ('admin','subadmin','encarregado')
 and admin_id=(select public.empresa_do_utilizador_atual())
 and exists(select from public.tg_fixtrack a where a.admin_id=tg_fixtrack_items.admin_id)
 and exists(select from public.relatorios_especialidade r where r.id=tg_fixtrack_items.report_id
  and r.admin_id=tg_fixtrack_items.admin_id and not coalesce(r.rascunho,false))
);
