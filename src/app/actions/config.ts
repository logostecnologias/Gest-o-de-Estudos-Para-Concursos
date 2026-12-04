"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { enviarPush } from "@/lib/push";
import type { Resultado } from "./concurso";

const PrefsSchema = z.object({
  timezone: z.string().min(1).max(64),
  hora_lembrete: z.coerce.number().int().min(0).max(23),
  notificacoes_ativas: z.boolean(),
  novos_por_dia: z.coerce.number().int().min(0).max(500),
});

export async function salvarPreferencias(dados: z.input<typeof PrefsSchema>): Promise<Resultado<object>> {
  const { supabase, userId } = await requireUser();
  const p = PrefsSchema.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  try {
    new Intl.DateTimeFormat("en", { timeZone: p.data.timezone });
  } catch {
    return { ok: false, erro: "Fuso horário inválido" };
  }
  const { error } = await supabase.from("preferencias").upsert({ user_id: userId, ...p.data });
  if (error) return { ok: false, erro: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

const SubSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export async function inscreverPush(sub: unknown): Promise<Resultado<object>> {
  const { supabase, userId } = await requireUser();
  const p = SubSchema.safeParse(sub);
  if (!p.success) return { ok: false, erro: "Inscrição inválida" };
  const { error } = await supabase.from("push_subscriptions").upsert(
    { user_id: userId, endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth },
    { onConflict: "endpoint" },
  );
  if (error) return { ok: false, erro: error.message };
  // garante que existam preferências (lembrete ligado por padrão)
  await supabase.from("preferencias").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  return { ok: true };
}

export async function desinscreverPush(endpoint: string) {
  const { supabase } = await requireUser();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

export async function enviarTeste(): Promise<Resultado<{ enviadas: number }>> {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (!data?.length) return { ok: false, erro: "Nenhum dispositivo inscrito. Ative as notificações primeiro." };
  try {
    const r = await enviarPush(data, {
      title: "EstudAÍ",
      body: "Notificações funcionando! Toque para abrir suas revisões.",
      url: "/revisar",
      tag: "teste",
    });
    if (r.expiradas.length) await supabase.from("push_subscriptions").delete().in("id", r.expiradas);
    return { ok: true, enviadas: r.enviadas };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao enviar" };
  }
}

export async function sair() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/login");
}
