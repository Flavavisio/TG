-- As tabelas da equipa têm triggers antigos com referências sem esquema.
-- public só permite a criação de objetos a funções e utilizadores de confiança.
alter function public.tg_gerir_utilizador_equipa(text, text, text, text)
    set search_path = pg_catalog, public, pg_temp;
