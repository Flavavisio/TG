-- Só o Admin da empresa pode autorizar ou rejeitar férias.
-- AFTER é deliberado: o cliente sincroniza por INSERT ... ON CONFLICT DO UPDATE,
-- e a decisão deve validar a operação que ocorreu realmente (INSERT ou UPDATE).
create or replace function public.tg_proteger_aprovacao_ferias()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
    empresa text := public.empresa_do_utilizador_atual();
    papel text := public.tg_papel();
    novo_admin text;
begin
    -- Operações internas de manutenção sem identidade de utilizador, nunca sessões da app.
    if auth.uid() is null and current_user in ('postgres', 'supabase_admin', 'service_role') then
        return null;
    end if;

    if tg_op = 'DELETE' then
        if old.tipo = 'ferias' and old.status in ('aprovado', 'aprovado_ped')
           and not coalesce(papel = 'admin' and empresa = old.admin_id, false) then
            raise exception 'Só o Admin da empresa pode eliminar férias aprovadas.' using errcode = '42501';
        end if;
        return null;
    end if;

    if tg_op = 'UPDATE' then
        -- Não permitir contornar a autorização convertendo férias em faltas, ou mudando a empresa.
        if old.tipo = 'ferias' and (new.tipo is distinct from old.tipo or new.admin_id is distinct from old.admin_id)
           and not coalesce(papel = 'admin' and empresa = old.admin_id and empresa = new.admin_id, false) then
            raise exception 'Só o Admin da empresa pode alterar o tipo ou empresa de um pedido de férias.' using errcode = '42501';
        end if;
    end if;

    if new.tipo is distinct from 'ferias' then return null; end if;
    novo_admin := new.admin_id;
    if coalesce(papel = 'admin' and empresa = novo_admin, false) then
        if tg_op = 'INSERT' then return null; end if;
        if old.admin_id = empresa then return null; end if;
    end if;

    if new.status in ('aprovado', 'aprovado_ped', 'rejeitado') then
        if tg_op = 'UPDATE' then
            -- Compatibilidade com reenvios de sincronização e migração de anexos:
            -- uma decisão existente e as condições que ela autorizou não podem mudar.
            if old.tipo = new.tipo and old.status = new.status
               and old.admin_id is not distinct from new.admin_id
               and old.funcionario_id is not distinct from new.funcionario_id
               and old.data_inicio is not distinct from new.data_inicio
               and old.data_fim is not distinct from new.data_fim then
                return null;
            end if;
        end if;
        raise exception 'Só o Admin da empresa pode autorizar ou rejeitar férias.' using errcode = '42501';
    end if;
    return null;
end
$function$;

drop trigger if exists tg_proteger_aprovacao_ferias on public.pedidos;
create trigger tg_proteger_aprovacao_ferias
after insert or update or delete on public.pedidos
for each row execute function public.tg_proteger_aprovacao_ferias();
