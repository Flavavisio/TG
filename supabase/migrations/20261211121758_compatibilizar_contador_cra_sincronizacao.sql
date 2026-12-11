-- O trigger de sincronização de contadores resolve tenant_versao no search_path
-- do chamador. Mantém public antes de pg_temp, sem alterar o trigger partilhado.
alter function tg_private.cra_reservar_numero(text)
    set search_path = pg_catalog, public, pg_temp;
