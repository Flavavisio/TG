-- Public entry points use Supabase Auth or Edge Functions. Direct access to
-- these account tables requires a signed-in session and the existing RLS policies.
revoke all privileges on table
  public.administradores,
  public.clientes,
  public.config_superadmin,
  public.encarregados,
  public.funcionarios,
  public.licencas,
  public.perfis
from anon;
