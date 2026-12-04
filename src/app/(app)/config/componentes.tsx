"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Share, SquarePlus } from "lucide-react";
import { desinscreverPush, enviarTeste, inscreverPush, salvarPreferencias, sair } from "@/app/actions/config";
import { Interruptor } from "@/components/interruptor";

function base64ParaUint8(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type Situacao = "carregando" | "sem-suporte" | "instalar-ios" | "negado" | "desligado" | "ligado";

export function Notificacoes({ vapidKey }: { vapidKey: string }) {
  const [situacao, setSituacao] = useState<Situacao>("carregando");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
      const instalado =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setSituacao(ios && !instalado ? "instalar-ios" : "sem-suporte");
        return;
      }
      if (Notification.permission === "denied") {
        setSituacao("negado");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setSituacao(sub ? "ligado" : "desligado");
    })().catch(() => setSituacao("sem-suporte"));
  }, []);

  function ativar() {
    setMsg(null);
    iniciar(async () => {
      try {
        // O pedido de permissão precisa vir de um toque (exigência do iPhone).
        const permissao = await Notification.requestPermission();
        if (permissao !== "granted") {
          setSituacao(permissao === "denied" ? "negado" : "desligado");
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64ParaUint8(vapidKey),
        });
        const r = await inscreverPush(JSON.parse(JSON.stringify(sub)));
        if (!r.ok) throw new Error(r.erro);
        setSituacao("ligado");
        setMsg({ ok: true, texto: "Notificações ativadas neste aparelho." });
      } catch (e) {
        setMsg({ ok: false, texto: e instanceof Error ? e.message : "Não foi possível ativar." });
      }
    });
  }

  function desativar() {
    iniciar(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await desinscreverPush(sub.endpoint);
        await sub.unsubscribe();
      }
      setSituacao("desligado");
      setMsg(null);
    });
  }

  function testar() {
    setMsg(null);
    iniciar(async () => {
      const r = await enviarTeste();
      setMsg(r.ok ? { ok: true, texto: "Enviada. Deve chegar em alguns segundos." } : { ok: false, texto: r.erro });
    });
  }

  if (situacao === "instalar-ios") {
    return (
      <div className="grupo p-5">
        <p className="font-semibold">Instale o EstudAÍ para receber lembretes</p>
        <p className="mt-1 text-[15px] text-texto-2">No iPhone, as notificações só funcionam com o app na tela de início.</p>
        <ol className="mt-4 space-y-3 text-[15px]">
          <li className="flex items-center gap-3">
            <span className="icone-linha" style={{ color: "var(--azul)" }}><Share size={16} aria-hidden /></span>
            Toque em Compartilhar no Safari
          </li>
          <li className="flex items-center gap-3">
            <span className="icone-linha" style={{ color: "var(--texto-2)" }}><SquarePlus size={16} aria-hidden /></span>
            Escolha Adicionar à Tela de Início
          </li>
          <li className="flex items-center gap-3">
            <span className="icone-linha" style={{ color: "var(--primaria)" }}><BellRing size={16} aria-hidden /></span>
            Abra o EstudAÍ pelo ícone e volte aqui
          </li>
        </ol>
      </div>
    );
  }

  return (
    <>
      <div className="grupo">
        <div className="linha">
          <span className="icone-linha" style={{ color: "var(--vermelho)" }}>
            <BellRing size={17} aria-hidden />
          </span>
          <span className="flex-1">
            <span className="block">Neste aparelho</span>
            <span className="block text-[13px] text-texto-2">
              {
                {
                  carregando: "Verificando…",
                  "sem-suporte": "Este navegador não recebe notificações",
                  negado: "Bloqueadas nos ajustes do navegador",
                  desligado: "Desativadas",
                  ligado: "Ativadas",
                }[situacao]
              }
            </span>
          </span>
          {(situacao === "ligado" || situacao === "desligado") && (
            <Interruptor
              ligado={situacao === "ligado"}
              onChange={(v) => (v ? ativar() : desativar())}
              rotulo="Notificações neste aparelho"
            />
          )}
        </div>
        {situacao === "ligado" && (
          <button className="linha linha-toque w-full text-left text-primaria" onClick={testar} disabled={pendente}>
            Enviar notificação de teste
          </button>
        )}
      </div>
      {situacao === "negado" && (
        <p className="rodape-secao">Libere as notificações para este site nos ajustes do navegador e recarregue a página.</p>
      )}
      {msg && <p className={`rodape-secao ${msg.ok ? "text-verde!" : "text-vermelho!"}`}>{msg.texto}</p>}
    </>
  );
}

type Prefs = { timezone: string; hora_lembrete: number; notificacoes_ativas: boolean; novos_por_dia: number };
const NOVOS = [10, 20, 30, 50];

export function FormPreferencias({ inicial }: { inicial: Prefs }) {
  const [p, setP] = useState(inicial);
  const [salvo, setSalvo] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  // Lembretes no fuso do aparelho: salva assim que a tela abre, se for diferente.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== inicial.timezone) salvarPreferencias({ ...inicial, timezone: tz });
  }, [inicial]);

  function salvar(dados: Prefs) {
    const novo = { ...dados, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || dados.timezone };
    setP(novo);
    setSalvo(null);
    iniciar(async () => {
      const r = await salvarPreferencias(novo);
      setSalvo(r.ok ? "Salvo." : r.erro);
    });
  }

  return (
    <>
      <div className="grupo">
        <label className="linha cursor-pointer">
          <span className="flex-1">Lembrete diário</span>
          <Interruptor
            ligado={p.notificacoes_ativas}
            onChange={(v) => salvar({ ...p, notificacoes_ativas: v })}
            rotulo="Lembrete diário"
          />
        </label>
        <label className="linha">
          <span className="flex-1">Horário</span>
          <select
            className="rounded-lg bg-preenchimento px-3 py-1.5 text-[17px] text-texto outline-none"
            value={p.hora_lembrete}
            onChange={(e) => salvar({ ...p, hora_lembrete: Number(e.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
            ))}
          </select>
        </label>
        <div className="linha flex-col items-stretch! gap-2.5">
          <span>Cards novos por dia</span>
          <div className="segmentado" role="group" aria-label="Cards novos por dia">
            {NOVOS.map((n) => (
              <button key={n} type="button" aria-pressed={p.novos_por_dia === n} onClick={() => salvar({ ...p, novos_por_dia: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="rodape-secao">
        {pendente
          ? "Salvando…"
          : salvo ??
            `No horário escolhido chegam o lembrete de estudo e os avisos das datas do edital. Fuso: ${p.timezone.replace("_", " ")}. Muitos cards novos por dia geram muitas revisões nas semanas seguintes.`}
      </p>
    </>
  );
}

export function BotaoSair() {
  const [pendente, iniciar] = useTransition();
  return (
    <button className="linha linha-toque w-full text-left text-vermelho" disabled={pendente} onClick={() => iniciar(() => sair())}>
      Sair
    </button>
  );
}
