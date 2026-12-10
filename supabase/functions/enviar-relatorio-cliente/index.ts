import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const maxPdfBytes = 8 * 1024 * 1024;
const maxBase64Length = Math.ceil(maxPdfBytes / 3) * 4;
const maxBodyBytes = maxBase64Length + 32 * 1024;
const tables = { os: "servicos", obra: "obras", especialidade: "relatorios_especialidade" } as const;

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

const validEmail = (email: string) =>
  email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email);

async function readBody(req: Request) {
  const stream = req.body?.getReader();
  if (!stream) return null;
  let size = 0;
  let text = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        await stream.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    stream.releaseLock();
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  if (Number(req.headers.get("content-length")) > maxBodyBytes) {
    return json({ erro: "O PDF excede o limite de 8 MB." }, 413);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") || "")?.[1];
  if (!token) return json({ erro: "Inicie sessão para enviar o relatório." }, 401);
  if (!url || !key) return json({ erro: "Serviço de e-mail indisponível." }, 503);

  try {
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json({ erro: "Sessão inválida. Volte a iniciar sessão." }, 401);

    const { data: profile, error: profileError } = await db.from("perfis")
      .select("papel, admin_id, registo_id").eq("id", auth.user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile || !["admin", "subadmin"].includes(profile.papel)) {
      return json({ erro: "O seu perfil não tem autorização para enviar relatórios." }, 403);
    }
    const tenant = profile.papel === "admin" ? profile.registo_id : profile.admin_id;
    if (!tenant) return json({ erro: "Empresa não identificada." }, 403);
    const [company, license] = await Promise.all([
      db.from("administradores").select("ativo").eq("id", tenant).maybeSingle(),
      db.from("licencas").select("ativa, data_expiracao").eq("admin_id", tenant).maybeSingle(),
    ]);
    if (company.error || license.error) throw company.error || license.error;
    if (!company.data?.ativo || !license.data?.ativa || !(Date.parse(license.data.data_expiracao) > Date.now())) {
      return json({ erro: "A empresa ou a licença está inativa." }, 403);
    }

    const body = await readBody(req);
    if (!body || !Object.hasOwn(tables, body.kind) || typeof body.id !== "string" ||
        !/^[a-z0-9_-]{1,120}$/i.test(body.id) || typeof body.recipient !== "string" ||
        !validEmail(body.recipient.trim()) || typeof body.subject !== "string" || !body.subject.trim() ||
        body.subject.length > 160 || /[\x00-\x1f\x7f]/.test(body.subject) ||
        typeof body.message !== "string" || !body.message.trim() || body.message.length > 4000 ||
        typeof body.filename !== "string" || !/^[a-z0-9_-]{1,110}\.pdf$/i.test(body.filename) ||
        typeof body.pdf !== "string" || body.pdf.length > maxBase64Length || body.pdf.length % 4 !== 0 ||
        !body.pdf.startsWith("JVBERi0") || /[^a-z0-9+/=]/i.test(body.pdf) ||
        body.pdf.slice(0, -2).includes("=")) {
      return json({ erro: "Verifique os dados da mensagem e o PDF (até 8 MB)." }, 400);
    }
    const padding = body.pdf.endsWith("==") ? 2 : body.pdf.endsWith("=") ? 1 : 0;
    if (body.pdf.length * 3 / 4 - padding > maxPdfBytes) {
      return json({ erro: "O PDF excede o limite de 8 MB." }, 413);
    }

    const kind = body.kind as keyof typeof tables;
    if (profile.papel === "subadmin") {
      const { data: member, error: memberError } = await db.from("funcionarios")
        .select("suspenso, permissoes_negadas").eq("id", profile.registo_id).eq("admin_id", tenant).maybeSingle();
      if (memberError) throw memberError;
      const denied = Array.isArray(member?.permissoes_negadas) ? member.permissoes_negadas : [];
      const sections = kind === "obra" ? ["obras-longa"] : ["servicos", "relatorio-os"];
      if (!member || member.suspenso || sections.some((section) => denied.includes(section))) {
        return json({ erro: "O seu perfil não tem autorização para enviar este relatório." }, 403);
      }
    }
    let query = db.from(tables[kind]).select("cliente_id").eq("id", body.id).eq("admin_id", tenant);
    if (kind === "especialidade") query = query.eq("rascunho", false);
    const { data: record, error: recordError } = await query.maybeSingle();
    if (recordError) throw recordError;
    if (!record?.cliente_id) return json({ erro: "Relatório ou cliente indisponível." }, 404);

    const { data: client, error: clientError } = await db.from("clientes")
      .select("email").eq("id", record.cliente_id).eq("admin_id", tenant).maybeSingle();
    if (clientError) throw clientError;
    const recipient = String(client?.email || "").trim();
    if (!validEmail(recipient) || recipient.toLowerCase() !== body.recipient.trim().toLowerCase()) {
      return json({ erro: "O e-mail da ficha do cliente mudou ou está inválido. Confirme a ficha e reabra o relatório." }, 409);
    }

    const sender = Deno.env.get("GMAIL_USER");
    const password = Deno.env.get("GMAIL_APP_PASSWORD");
    if (!sender || !password) return json({ erro: "Serviço de e-mail indisponível." }, 503);
    const smtp = new SMTPClient({
      connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: sender, password } },
    });
    try {
      await smtp.send({
        from: `Total Gest <${sender}>`,
        to: recipient,
        subject: body.subject.trim(),
        content: body.message.trim(),
        attachments: [{
          filename: body.filename,
          contentType: "application/pdf",
          encoding: "base64",
          content: body.pdf,
        }],
      });
    } finally {
      // After SMTP accepts the message, a connection-close error must not prompt a duplicate send.
      await Promise.resolve().then(() => smtp.close()).catch(() => undefined);
    }
    return json({ ok: true });
  } catch (_error) {
    return json({ erro: "Não foi possível confirmar o envio do relatório." }, 500);
  }
});
