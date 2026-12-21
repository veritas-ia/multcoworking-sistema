"use client";

import { useEffect, useState } from "react";

import type { AvisoDoWhatsapp } from "@/lib/aviso-do-whatsapp";

/**
 * A FAIXA QUE AVISA "O WHATSAPP PAROU DE MANDAR MENSAGEM".
 *
 * POR QUE ELA EXISTE: de 18 a 21/12/2026 a instancia do coworking ficou
 * desconectada e o sistema passou TRES DIAS calado — quinze mensagens perdidas
 * para sete pessoas e nenhuma reserva pelo site, porque o codigo nunca chegava.
 * Quem descobriu foi uma cliente reclamando. O sistema sabia: tentava tres
 * vezes, gravava "FALHOU" numa tabela que ninguem abre, e nao avisava ninguem.
 *
 * POR QUE NA MOLDURA DO PAINEL, e nao numa tela so: a equipe nao visita uma
 * tela de diagnostico. Ela abre a agenda. O aviso precisa estar onde ela ja
 * esta olhando, como a faixa da previa.
 *
 * POR QUE O PEDIDO E FEITO PELO NAVEGADOR, e nao na montagem da pagina: a
 * conferencia fala com o Evolution pela rede. Feita no servidor, uma rede lenta
 * seguraria a pagina inteira — a recepcao esperaria para ver a agenda por causa
 * de um aviso. Assim a tela abre na hora e a faixa aparece um instante depois.
 */

/**
 * De quanto em quanto tempo perguntar de novo.
 *
 * A recepcao deixa o painel aberto o dia todo: sem isto, quem abriu de manha
 * so veria a queda ao trocar de tela. O servidor guarda a resposta por um
 * minuto, entao perguntar de dois em dois nao pesa no Evolution.
 */
const INTERVALO_MS = 120_000;

const APARENCIA: Record<AvisoDoWhatsapp["gravidade"], string> = {
  grave: "border-destructive bg-destructive/10",
  atencao: "border-brand bg-brand/10",
  informativo: "border-border bg-bg-secondary",
};

/**
 * Pergunta ao servidor, e devolve "undefined" quando nao deu para perguntar.
 *
 * FALHA AO PERGUNTAR NAO VIRA FAIXA, e isso e diferente de "nada a avisar": a
 * propria pergunta pode ter caido por falta de internet no tablet, e desenhar
 * um alerta a partir disso encheria a tela de aviso falso — o jeito mais rapido
 * de a equipe aprender a ignorar a faixa que importa de verdade. Por isso o
 * "undefined" NAO apaga o que ja estava na tela.
 */
async function perguntarAoServidor(): Promise<AvisoDoWhatsapp | null | undefined> {
  try {
    const resposta = await fetch("/api/admin/whatsapp", { cache: "no-store" });

    if (!resposta.ok) {
      return undefined;
    }

    const corpo: unknown = await resposta.json();
    return (corpo as { aviso: AvisoDoWhatsapp | null }).aviso;
  } catch {
    return undefined;
  }
}

export function FaixaDoWhatsapp() {
  const [aviso, setAviso] = useState<AvisoDoWhatsapp | null>(null);

  useEffect(() => {
    let vivo = true;

    const conferir = async () => {
      const resultado = await perguntarAoServidor();

      if (vivo && resultado !== undefined) {
        setAviso(resultado);
      }
    };

    void conferir();
    const relogio = setInterval(() => void conferir(), INTERVALO_MS);

    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, []);

  return aviso ? <Faixa aviso={aviso} /> : null;
}

function Faixa({ aviso }: { aviso: AvisoDoWhatsapp }) {
  return (
    <div
      role="alert"
      className={`flex flex-col gap-1 border-b-2 px-4 py-3 text-sm leading-relaxed text-text-primary ${APARENCIA[aviso.gravidade]}`}
    >
      <strong className="font-semibold">{aviso.titulo}</strong>
      <span>{aviso.explicacao}</span>
      <span className="font-semibold">{aviso.oQueFazer}</span>
      {aviso.detalhe ? (
        <span className="text-xs text-text-secondary">{aviso.detalhe}</span>
      ) : null}
    </div>
  );
}
