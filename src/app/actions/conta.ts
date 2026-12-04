"use server";

import { createAdminClient } from "@/lib/supabase/server";

/**
 * Cria a conta já confirmada, sem e-mail de verificação.
 * O navegador entra logo em seguida com e-mail e senha.
 */
export async function criarConta(email: string, senha: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const e = String(email ?? "").trim().toLowerCase();
  const s = String(senha ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, erro: "Digite um e-mail válido." };
  if (s.length < 6) return { ok: false, erro: "A senha precisa ter pelo menos 6 caracteres." };

  const { error } = await createAdminClient().auth.admin.createUser({ email: e, password: s, email_confirm: true });
  if (error) {
    const jaExiste = error.code === "email_exists" || /already|registered|exists/i.test(error.message);
    return { ok: false, erro: jaExiste ? "Já existe uma conta com esse e-mail. Use Entrar." : "Não foi possível criar a conta agora. Tente de novo." };
  }
  return { ok: true };
}
