import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Retorna o cliente Supabase e o id do usuário logado, ou redireciona pro login. */
export async function requireUser() {
  // O cliente do Supabase lê o relógio (expiração do token): isso é trabalho de requisição.
  await io();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId };
}
