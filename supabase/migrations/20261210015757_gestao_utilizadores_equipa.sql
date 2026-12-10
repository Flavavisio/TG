create function public.tg_gerir_utilizador_equipa(
    p_acao text,
    p_email text,
    p_registo_id text default null,
    p_confirmacao text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_empresa text;
    v_email text := lower(btrim(coalesce(p_email, '')));
    v_ids text[];
    v_id text;
    v_papeis constant text[] := array[
        'funcionario', 'encarregado', 'subadmin', 'vendedor', 'vigilante', 'supervisor_vigilantes'
    ];
    v_func public.funcionarios%rowtype;
    v_enc public.encarregados%rowtype;
    v_perfil public.perfis%rowtype;
    v_auth uuid;
    v_auth_email text;
    v_bloqueado boolean;
    v_token text;
    v_criada_em timestamptz;
    v_tabela text;
    v_pendente boolean;
    v_nome text;
    v_papel text;
begin
    select p.registo_id into v_empresa
    from public.perfis p
    join public.administradores a on a.id = p.registo_id and a.ativo is true
    where p.id = auth.uid() and p.papel = 'admin';
    if not found then
        raise exception 'Apenas o administrador da empresa pode gerir estes utilizadores.' using errcode = '42501';
    end if;
    if v_email = '' or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
        raise exception 'Indica um e-mail válido.' using errcode = '22023';
    end if;
    if p_acao is null or p_acao not in ('procurar', 'reenviar', 'eliminar') then
        raise exception 'Ação inválida.' using errcode = '22023';
    end if;

    -- Serializa a renovação de convites e a eliminação do mesmo utilizador.
    perform pg_advisory_xact_lock(hashtextextended(v_empresa || ':' || v_email, 0));
    select array_agg(id) into v_ids
    from (
        select id from public.funcionarios
        where admin_id = v_empresa and lower(btrim(email)) = v_email and role::text = any(v_papeis)
        union
        select id from public.encarregados where admin_id = v_empresa and lower(btrim(email)) = v_email
        union
        select registo_id from public.perfis
        where admin_id = v_empresa and lower(btrim(email)) = v_email
          and papel::text = any(v_papeis) and registo_id is not null
    ) candidatos;
    if coalesce(cardinality(v_ids), 0) = 0 then return jsonb_build_object('encontrado', false); end if;
    if cardinality(v_ids) > 1 then
        raise exception 'Há várias contas da equipa com este e-mail. Revê os registos antes de continuar.' using errcode = '22023';
    end if;
    v_id := v_ids[1];
    if p_acao <> 'procurar' and p_registo_id is distinct from v_id then
        raise exception 'A conta mudou. Pesquisa novamente antes de continuar.' using errcode = '22023';
    end if;

    select * into v_func from public.funcionarios where id = v_id for update;
    select * into v_enc from public.encarregados where id = v_id for update;
    -- Um encarregado pode ter uma ficha espelho em funcionarios. Ambas têm de pertencer à conta.
    if v_id = v_empresa
       or (v_func.id is not null and (v_func.admin_id is distinct from v_empresa
           or lower(btrim(v_func.email)) is distinct from v_email or not (v_func.role::text = any(v_papeis))))
       or (v_enc.id is not null and (v_enc.admin_id is distinct from v_empresa
           or lower(btrim(v_enc.email)) is distinct from v_email)) then
        raise exception 'Os registos desta conta são inconsistentes. Revê a ficha antes de continuar.' using errcode = '22023';
    end if;

    select * into v_perfil from public.perfis
    where registo_id = v_id and admin_id = v_empresa and papel::text = any(v_papeis)
    order by id limit 1 for update;
    select id, lower(btrim(email)) into v_auth, v_auth_email from auth.users
    where id = v_perfil.id for update;
    v_bloqueado :=
        exists (select 1 from public.perfis p where p.registo_id = v_id and p.id is distinct from v_perfil.id)
        or (v_perfil.id is not null and (v_auth is null or v_auth_email is distinct from v_email
            or lower(btrim(v_perfil.email)) is distinct from v_email))
        or exists (select 1 from auth.users u where lower(btrim(u.email)) = v_email
            and u.id is distinct from v_auth);

    v_papel := coalesce(v_perfil.papel::text, case when v_enc.id is not null then 'encarregado' end, v_func.role::text);
    if v_papel = 'encarregado' then
        v_tabela := 'encarregados';
        v_nome := coalesce(v_enc.nome, v_func.nome, v_email);
        v_pendente := v_enc.conta_confirmada is false and coalesce(v_enc.suspenso, false) is false;
        v_token := v_enc.token_confirmacao_conta;
        v_criada_em := v_enc.conta_criada_em;
    else
        v_tabela := 'funcionarios';
        v_nome := coalesce(v_func.nome, v_email);
        v_pendente := v_func.conta_confirmada is false and coalesce(v_func.suspenso, false) is false;
        v_token := v_func.token_confirmacao_conta;
        v_criada_em := v_func.conta_criada_em;
    end if;

    if p_acao = 'procurar' then
        return jsonb_build_object('encontrado', true, 'id', v_id, 'email', v_email, 'nome', v_nome,
            'papel', v_papel, 'login', v_auth is not null, 'eliminavel', not v_bloqueado,
            'reenviavel', not v_bloqueado and v_auth is not null and v_pendente);
    end if;
    if v_bloqueado then
        raise exception 'Há um login cuja ligação à empresa ou ao e-mail não foi possível confirmar.' using errcode = '42501';
    end if;

    if p_acao = 'reenviar' then
        if not v_pendente or v_auth is null then
            raise exception 'A conta precisa de ter um login e uma ativação pendente.' using errcode = '22023';
        end if;
        if v_token is null or v_criada_em is null or v_criada_em <= now() - interval '48 hours' then
            v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
            execute format('update public.%I set token_confirmacao_conta = $1, conta_criada_em = now() where id = $2 and admin_id = $3', v_tabela)
            using v_token, v_id, v_empresa;
        end if;
        return jsonb_build_object('ok', true, 'email', v_email, 'nome', v_nome, 'token', v_token);
    end if;

    if lower(btrim(coalesce(p_confirmacao, ''))) <> v_email then
        raise exception 'Confirma o e-mail exato para eliminar o utilizador.' using errcode = '22023';
    end if;

    delete from public.ponto where admin_id = v_empresa and funcionario_id = v_id;
    delete from public.pedidos where admin_id = v_empresa and funcionario_id = v_id;
    delete from public.obra_ponto_longa where admin_id = v_empresa and funcionario_id = v_id;
    delete from public.km_viagens where admin_id = v_empresa and funcionario_id = v_id;
    delete from public.posicoes_historico where admin_id = v_empresa and pessoa_id = v_id
      and pessoa_tipo in ('funcionario', 'encarregado');
    delete from public.notificacoes where admin_id = v_empresa and destinatario_id = v_id;
    delete from public.heartbeat where admin_id = v_empresa and user_id = v_id;
    delete from public.push_subscriptions where admin_id = v_empresa and utilizador_id = v_id;
    delete from public.lembretes_ponto_enviados where utilizador_id = v_id;
    delete from public.rondas_localizacao_atual where admin_id = v_empresa and vigilante_id = v_id;
    delete from public.rondas_escalas where admin_id = v_empresa and vigilante_id = v_id;
    delete from public.rondas_execucoes where admin_id = v_empresa and vigilante_id = v_id;

    -- Os documentos de trabalho da empresa conservam o conteúdo, mas perdem a atribuição ao utilizador.
    update public.servicos set
        funcionario_id = nullif(funcionario_id, v_id),
        funcionarios_ids = case when jsonb_typeof(funcionarios_ids) = 'array'
            then funcionarios_ids - v_id else funcionarios_ids end,
        relatorio_responsavel_id = nullif(relatorio_responsavel_id, v_id)
    where admin_id = v_empresa and (funcionario_id = v_id or funcionarios_ids @> to_jsonb(array[v_id])
        or relatorio_responsavel_id = v_id);
    update public.obras set responsavel_id = nullif(responsavel_id, v_id),
        relatorio_responsavel_id = nullif(relatorio_responsavel_id, v_id)
    where admin_id = v_empresa and (responsavel_id = v_id or relatorio_responsavel_id = v_id);
    update public.folhas_obra set funcionario_id = null where admin_id = v_empresa and funcionario_id = v_id;
    update public.contratos set tecnico_id = null where admin_id = v_empresa and tecnico_id = v_id;
    update public.relatorios_especialidade set tecnico_id = null where admin_id = v_empresa and tecnico_id = v_id;
    update public.registos_manutencao set tecnico_id = null where admin_id = v_empresa and tecnico_id = v_id;
    update public.requisicoes set funcionario_id = null where admin_id = v_empresa and funcionario_id = v_id;
    update public.movimentos_stock set funcionario_id = null where admin_id = v_empresa and funcionario_id = v_id;
    update public.devolucoes_obra set funcionario_id = null where admin_id = v_empresa and funcionario_id = v_id;
    update public.auditoria set utilizador_id = null, utilizador_nome = null
    where admin_id = v_empresa and utilizador_id = v_id;

    delete from public.encarregados where admin_id = v_empresa and id = v_id;
    delete from public.funcionarios where admin_id = v_empresa and id = v_id;
    -- A FK de perfis e as FKs do Auth eliminam em cascata perfil, sessões e identidades.
    delete from auth.users where id = v_auth;
    return jsonb_build_object('ok', true, 'email', v_email);
end;
$$;

revoke all on function public.tg_gerir_utilizador_equipa(text, text, text, text) from public, anon, authenticated;
grant execute on function public.tg_gerir_utilizador_equipa(text, text, text, text) to authenticated;
