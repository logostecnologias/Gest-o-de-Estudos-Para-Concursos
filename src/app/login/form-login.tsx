"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function FormLogin() {
  const router = useRouter();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setMsg(null);
    const supabase = createClient();
    if (modo === "entrar") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) {
        setMsg({
          tipo: "erro",
          texto: error.message.includes("Email not confirmed")
            ? "Confirme seu e-mail pelo link que enviamos e tente de novo."
            : "E-mail ou senha incorretos.",
        });
        setCarregando(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: senha,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      setCarregando(false);
      if (error) {
        setMsg({ tipo: "erro", texto: error.message.includes("Password") ? "A senha precisa ter pelo menos 6 caracteres." : error.message });
        return;
      }
      if (data.session) {
        router.replace("/");
        router.refresh();
      } else {
        setMsg({ tipo: "ok", texto: "Conta criada. Abra o link que enviamos para o seu e-mail para entrar." });
      }
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="segmentado" role="group" aria-label="Modo">
        <button type="button" aria-pressed={modo === "entrar"} onClick={() => setModo("entrar")}>
          Entrar
        </button>
        <button type="button" aria-pressed={modo === "criar"} onClick={() => setModo("criar")}>
          Criar conta
        </button>
      </div>
      <div className="space-y-3">
        <input
          className="campo"
          type="email"
          autoComplete="email"
          placeholder="E-mail"
          aria-label="E-mail"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className="campo"
          type="password"
          autoComplete={modo === "entrar" ? "current-password" : "new-password"}
          placeholder="Senha"
          aria-label="Senha"
          minLength={6}
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
      </div>
      {msg && (
        <p role="status" className={`px-1 text-[15px] ${msg.tipo === "erro" ? "text-vermelho" : "text-verde"}`}>
          {msg.texto}
        </p>
      )}
      <button className="btn btn-primario w-full" disabled={carregando}>
        {carregando ? "Aguarde…" : modo === "entrar" ? "Entrar" : "Criar conta"}
      </button>
    </form>
  );
}
