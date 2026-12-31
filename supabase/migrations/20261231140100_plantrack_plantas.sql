-- A lista de pisos não precisa de transferir o desenho. Só se guarda uma imagem rasterizada por piso.
create table public.tg_plantrack_plantas (
 id uuid primary key default gen_random_uuid(),
 admin_id text not null references public.administradores(id) on delete cascade,
 local_id text not null references public.locais(id) on delete cascade,
 piso text not null check(length(trim(piso)) between 1 and 80),
 imagem text not null check(length(imagem)<=4000000 and imagem like 'data:image/jpeg;base64,%')
);
create unique index plantrack_piso on public.tg_plantrack_plantas(admin_id,local_id,lower(trim(piso)));
create table public.tg_plantrack_pontos (
 planta_id uuid not null references public.tg_plantrack_plantas(id) on delete cascade,
 equipamento_id text not null references public.equipamentos(id) on delete cascade,
 x float8 not null check(x between 0 and 1),
 y float8 not null check(y between 0 and 1),
 foto text check(length(foto)<=1000000 and foto like 'data:image/jpeg;base64,%'),
 primary key(planta_id,equipamento_id)
);
alter table public.tg_plantrack_plantas enable row level security;
alter table public.tg_plantrack_pontos enable row level security;
revoke all on public.tg_plantrack_plantas,public.tg_plantrack_pontos from public,anon,authenticated;
grant select,insert,delete on public.tg_plantrack_plantas,public.tg_plantrack_pontos to authenticated;
grant update(x,y,foto) on public.tg_plantrack_pontos to authenticated;
-- A consulta do extra aplica também as regras de pack, validade e ativação.
create policy plantrack_instalacao on public.tg_plantrack_plantas for all to authenticated
using (
 (select public.tg_papel()) in ('admin','subadmin','encarregado')
 and admin_id=(select public.empresa_do_utilizador_atual())
 and exists(select from public.tg_plantrack a where a.admin_id=tg_plantrack_plantas.admin_id)
 and exists(select from public.locais l where l.id=tg_plantrack_plantas.local_id and l.admin_id=tg_plantrack_plantas.admin_id)
);
create policy plantrack_equipamento on public.tg_plantrack_pontos for all to authenticated
using (
 exists(select from public.tg_plantrack_plantas p
 join public.locais l on l.id=p.local_id and l.admin_id=p.admin_id
 join public.equipamentos e on e.local_id=l.id and e.admin_id=l.admin_id
 where p.id=tg_plantrack_pontos.planta_id and e.id=tg_plantrack_pontos.equipamento_id
 and (e.cliente_id is null or e.cliente_id=l.cliente_id))
);
