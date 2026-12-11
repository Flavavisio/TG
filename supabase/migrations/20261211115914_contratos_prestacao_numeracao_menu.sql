alter table public.cra_contratos add column numero text;

create function tg_private.cra_reservar_numero(empresa text)
returns text language plpgsql security definer set search_path = '' as $$
declare
    ano text := to_char(timezone('Europe/Lisbon', now()), 'YYYY');
    sequencia bigint;
    candidato text;
begin
    loop
        insert into public.contadores (admin_id, chave, valor)
        values (empresa, 'cra_prestacao_' || ano, 1)
        on conflict (admin_id, chave) do update set valor = contadores.valor + 1
        returning valor into sequencia;
        candidato := 'CPS-' || ano || '-' || lpad(sequencia::text, greatest(4, length(sequencia::text)), '0');
        exit when not exists (select 1 from public.cra_contratos c
            where c.admin_id = empresa and lower(btrim(c.numero)) = lower(candidato));
    end loop;
    return candidato;
end;
$$;
revoke all on function tg_private.cra_reservar_numero(text) from public, anon, authenticated;

create function tg_private.cra_atribuir_numero()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if new.numero is null or btrim(new.numero) = '' then
        new.numero := tg_private.cra_reservar_numero(new.admin_id);
    else
        new.numero := btrim(new.numero);
    end if;
    return new;
end;
$$;
revoke all on function tg_private.cra_atribuir_numero() from public, anon, authenticated;
create trigger cra_atribuir_numero before insert or update of numero on public.cra_contratos
    for each row execute function tg_private.cra_atribuir_numero();

-- Preserve the existing IDs, installation links, documents and answers.
update public.cra_contratos set numero = tg_private.cra_reservar_numero(admin_id) where numero is null;
alter table public.cra_contratos alter column numero set not null;
alter table public.cra_contratos add constraint cra_numero_valido
    check (char_length(btrim(numero)) between 1 and 80 and numero !~ '[[:cntrl:]]');
create unique index cra_contratos_numero_empresa_unico on public.cra_contratos (admin_id, lower(btrim(numero)));
grant insert (numero), update (numero) on public.cra_contratos to authenticated;

create function public.tg_cra_proximo_numero()
returns text language plpgsql security definer set search_path = '' as $$
declare
    empresa text := public.tg_admin_id();
begin
    if auth.uid() is null or not coalesce(public.tg_papel() in ('admin', 'subadmin'), false)
       or not coalesce(tg_private.cra_ativo(empresa), false) then
        raise insufficient_privilege using message = 'Sem acesso à numeração dos contratos de prestação de serviços.';
    end if;
    return tg_private.cra_reservar_numero(empresa);
end;
$$;
revoke all on function public.tg_cra_proximo_numero() from public, anon;
grant execute on function public.tg_cra_proximo_numero() to authenticated;

create or replace view public.cra_pendencias with (security_invoker = true) as
select c.id, c.admin_id, c.cliente_id, c.local_id, c.nome, c.modelo_nome, faltas.itens, c.numero
from public.cra_contratos c
cross join lateral (
    select array(
        select 'Documento do contrato' where c.documento is null or
            not coalesce(tg_private.cra_ficheiro_valido(c.documento, c.admin_id, c.id), false)
        union all
        select (g.value->>'nome') || ' · ' || (i.value->>'nome')
        from jsonb_array_elements(c.checklists) g
        cross join lateral jsonb_array_elements(g.value->'itens') i
        where i.value->'obrigatorio' = 'true'::jsonb and
            case i.value->>'tipo'
                when 'confirmacao' then c.respostas->(i.value->>'id') is distinct from 'true'::jsonb
                when 'documento' then not coalesce(
                    tg_private.cra_ficheiro_valido(c.respostas->>(i.value->>'id'), c.admin_id, c.id), false)
                else coalesce(btrim(c.respostas->>(i.value->>'id')), '') = ''
            end
    ) as itens
) faltas
where c.estado = 'vigente' and cardinality(faltas.itens) > 0;
