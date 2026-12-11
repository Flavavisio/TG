-- Keep the existing contract IDs and historical associations intact. This index
-- also rejects simultaneous attempts from different devices to reuse a number.
-- Historical empty numbers stay valid until a manager edits those contracts.
-- Existing duplicate numbers must be reviewed before applying this migration;
-- it deliberately does not renumber any customer contract automatically.
create unique index if not exists contratos_numero_empresa_unico
    on public.contratos (admin_id, lower(btrim(numero)))
    where numero is not null and btrim(numero) <> '';
