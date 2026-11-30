-- Minimal contract for the tables and baseline roles used by the security migrations.
-- All rows and request identities in this fixture belong to an in-memory Postgres instance.
create role anon;
create role authenticated;
create schema auth;
create schema tg_internal;
create schema storage;

create function auth.uid() returns text language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '') $$;
create function storage.extension(name text) returns text language sql immutable
as $$ select regexp_replace(name, '^.*\.', '') $$;

create table public.perfis (id text primary key, papel text, admin_id text, registo_id text);
insert into public.perfis values
  ('gestor-a', 'admin', null, 'empresa-a'),
  ('sub-a', 'subadmin', 'empresa-a', 'sub-a'),
  ('tecnico-a', 'funcionario', 'empresa-a', 'tecnico-a'),
  ('portal-a', 'cliente', 'empresa-a', 'cliente-a'),
  ('inativo-a', 'cliente', 'empresa-a', 'cliente-inativo'),
  ('gestor-b', 'admin', null, 'empresa-b'),
  ('portal-b', 'cliente', 'empresa-b', 'cliente-b');

create function public.tg_admin_id() returns text language sql stable security definer set search_path = ''
as $$ select coalesce(admin_id, registo_id) from public.perfis where id = auth.uid() $$;
create function public.tg_papel() returns text language sql stable security definer set search_path = ''
as $$ select papel from public.perfis where id = auth.uid() $$;
create function public.tg_e_cliente() returns boolean language sql stable
as $$ select public.tg_papel() = 'cliente' $$;
create function public.tg_superadmin() returns boolean language sql stable
as $$ select public.tg_papel() = 'superadmin' $$;
create function public.tg_cliente_registo_id() returns text language sql stable security definer set search_path = ''
as $$ select registo_id from public.perfis where id = auth.uid() and papel = 'cliente' $$;

create table public.administradores (
  id text primary key, nome text, empresa text, nome_fiscal text, logo text, ativo boolean,
  assist_plano text, assist_expiracao timestamptz, contratos_plano text,
  contratos_expiracao timestamptz, cor_corporativa text
);
insert into public.administradores (id, empresa, ativo) values ('empresa-a', 'Empresa A', true), ('empresa-b', 'Empresa B', true);
create table public.clientes (id text primary key, admin_id text, portal_ativo boolean, passaporte_tecnico jsonb);
insert into public.clientes values ('cliente-a', 'empresa-a', true, null), ('cliente-inativo', 'empresa-a', false, null), ('cliente-b', 'empresa-b', true, null);
create table public.servicos (id text primary key, admin_id text, cliente_id text, tecnico_id text, fotos jsonb, passaporte_intervencao jsonb);
create table public.folhas_obra (id text primary key, admin_id text, cliente_id text, tecnico_id text, assinatura text, assinatura_nome text, assinatura_path text, data_atualizacao timestamptz);
create table public.relatorios_especialidade (id text primary key, admin_id text, cliente_id text, tecnico_id text, rascunho boolean, assinatura_cliente text, assinatura_tecnico text, assinatura_cliente_path text, assinatura_tecnico_path text);
create table public.obras (id text primary key, admin_id text, cliente_id text, fotos jsonb);
create table public.notificacoes (id text primary key, admin_id text, destinatario_id text);
create table public.locais (id text primary key, admin_id text, cliente_id text, passaporte_tecnico jsonb);
create table public.contratos (id text primary key, admin_id text, documento_url text);
create table public.ponto (id text primary key, admin_id text, foto text);
create table public.pedidos (id text primary key, admin_id text, anexo text, anexo_admin text);
create table public.requisicoes (id text primary key, admin_id text, anexo text);
create table public.veiculo_documentos (id text primary key, admin_id text, ficheiro text);
create table public.funcionarios (id text primary key, admin_id text, foto text);
create table public.encomendas (id text primary key, admin_id text, fatura text);
create table public.obra_documentos (id text primary key, admin_id text, obra_id text, url text);
create table public.config_superadmin (id text primary key);
create table public.encarregados (id text primary key);
create table public.licencas (id text primary key);
create table storage.objects (bucket_id text, name text, owner_id text, created_at timestamptz default now());

grant select on all tables in schema public to anon, authenticated;
grant usage on schema auth, tg_internal, storage to authenticated;
grant select on storage.objects to authenticated;

alter table public.perfis enable row level security;
create policy perfil_proprio on public.perfis for select to authenticated using (id = auth.uid());
alter table public.administradores enable row level security;
create policy empresa_propria on public.administradores for select to authenticated using (id = public.tg_admin_id());

-- Model the record visibility expected from existing tenant, assignment and portal policies.
do $$
declare tabela text;
begin
  for tabela in select tablename from pg_tables where schemaname = 'public' and tablename not in ('perfis', 'administradores')
  loop
    execute format('alter table public.%I enable row level security', tabela);
    if tabela in ('servicos','folhas_obra','relatorios_especialidade') then
      execute format('create policy leitura_empresa on public.%I for select to authenticated using (
        admin_id = public.tg_admin_id() and case public.tg_papel()
          when ''cliente'' then cliente_id = public.tg_cliente_registo_id()
          when ''funcionario'' then tecnico_id = auth.uid()
          else true end
      )', tabela);
    elsif tabela not in ('config_superadmin', 'encarregados', 'licencas') then
      execute format('create policy leitura_empresa on public.%I for select to authenticated using (admin_id = public.tg_admin_id())', tabela);
    end if;
  end loop;
end
$$;

alter table storage.objects enable row level security;
create policy ficheiros_ler on storage.objects for select to authenticated using (false);
