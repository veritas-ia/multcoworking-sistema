import { avisoDoWhatsapp } from "@/lib/aviso-do-whatsapp";
import type { SaudeDoWhatsapp } from "@/lib/saude-do-whatsapp";

/**
 * O AVISO QUE SAI DO PAINEL e vai para o WhatsApp de quem cuida do sistema.
 *
 * POR QUE ELE EXISTE: a faixa do painel (21/12/2026) so aparece para quem ABRE
 * o painel. Uma queda numa sexta a noite ficaria tres dias sem ninguem ver —
 * que foi exatamente o que aconteceu de 18 a 21/12/2026. Este modulo e o aviso
 * que vai atras da pessoa, em vez de esperar que ela venha.
 *
 * POR QUE E UM MODULO SEPARADO, sem banco e sem rede: errar a decisao aqui NAO
 * DA ERRO NENHUM — ou ninguem e avisado de uma queda, ou alguem e acordado as
 * 3h por uma mensagem que falhou para um numero bloqueado. As duas falham em
 * silencio, as duas precisam de teste. Mesma razao de "aviso-do-whatsapp.ts".
 *
 * O TEXTO VEM DO MESMO LUGAR QUE A FAIXA (avisoDoWhatsapp): se as duas frases
 * fossem escritas separadas, um dia o painel diria uma coisa e o WhatsApp
 * outra, e quem recebesse a mensagem procuraria defeito no lugar errado.
 */

/**
 * Qual problema ja foi avisado. Guardado entre uma passada e outra, para o
 * aviso sair UMA VEZ por queda e nao de 5 em 5 minutos.
 *
 * Vazio = nada pendente (nem queda avisada, nem falha avisada).
 */
export type SituacaoAvisada = "" | "desconectado" | "falhando";

/**
 * Quantas mensagens precisam falhar antes de incomodar alguem no celular.
 *
 * A FAIXA DO PAINEL ACENDE COM UMA SO, e isso esta certo la: e um aviso
 * discreto para quem ja esta olhando a tela. Aqui o bar e mais alto de
 * proposito — uma falha isolada costuma ser UM numero de cliente bloqueado ou
 * escrito errado, e nao o sistema parado. Mandar mensagem a 1h da manha por
 * causa disso ensinaria a ignorar o aviso, que e o jeito mais rapido de ele
 * deixar de servir.
 */
export const FALHAS_PARA_AVISAR = 3;

export type DecisaoDoAvisoExterno =
  | { mandar: false; porque: string }
  | { mandar: true; texto: string; situacaoAvisada: SituacaoAvisada };

const CABECALHO = "*Mult Coworking — aviso do sistema*";

/**
 * O problema MERECE acordar alguem? Devolve "" quando nao.
 *
 * "nao_conferido" fica de fora de proposito, e esta e a decisao mais
 * importante da funcao: a nossa pergunta ao Evolution pode nao ter chegado por
 * motivo nosso. Tratar isso como queda mandaria a pessoa atras de um QR code
 * que ninguem precisa ler — inventar um fato, que e o que a faixa do painel ja
 * se recusa a fazer.
 */
function situacaoQueMereceAviso(saude: SaudeDoWhatsapp): SituacaoAvisada {
  if (saude.situacao === "desconectado") {
    return "desconectado";
  }

  if (saude.situacao === "falhando" && saude.falhasRecentes >= FALHAS_PARA_AVISAR) {
    return "falhando";
  }

  return "";
}

/** Uma linha so, para caber numa mensagem de WhatsApp. */
function emUmaLinha(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

function textoDoProblema(saude: SaudeDoWhatsapp, agora: Date): string {
  const aviso = avisoDoWhatsapp(saude, agora);

  if (!aviso) {
    // Nao acontece: quem chega aqui ja passou por situacaoQueMereceAviso.
    return "";
  }

  const partes = [
    CABECALHO,
    "",
    `⚠️ ${aviso.titulo}`,
    "",
    emUmaLinha(aviso.explicacao),
    "",
    `*O que fazer:* ${emUmaLinha(aviso.oQueFazer)}`,
  ];

  if (aviso.detalhe) {
    partes.push("", emUmaLinha(aviso.detalhe));
  }

  // A pessoa precisa saber que o SILENCIO nao quer dizer "consertou": o aviso
  // sai uma vez por queda, de proposito, para nao virar mensagem de 5 em 5
  // minutos. Sem esta linha, quem nao recebesse mais nada acharia que voltou.
  partes.push(
    "",
    "Este aviso sai uma vez por queda. Quando o WhatsApp voltar, você recebe outro avisando.",
  );

  return partes.join("\n");
}

function textoDeVolta(): string {
  return [
    CABECALHO,
    "",
    "✅ O WhatsApp voltou",
    "",
    "As mensagens automáticas estão saindo de novo: código de verificação, confirmação e lembretes. O aviso sumiu do painel.",
  ].join("\n");
}

/**
 * Decide se sai mensagem agora, e qual.
 *
 * A COMPARACAO E COM O QUE JA FOI AVISADO, nunca com "faz quanto tempo": e o
 * que garante uma mensagem por queda. E a volta so e anunciada a quem recebeu
 * o aviso da queda — senao chegaria um "voltou" do nada.
 */
export function decidirAvisoExterno(entrada: {
  saude: SaudeDoWhatsapp;
  jaAvisado: SituacaoAvisada;
  agora?: Date;
}): DecisaoDoAvisoExterno {
  const agora = entrada.agora ?? new Date();
  const merece = situacaoQueMereceAviso(entrada.saude);

  if (merece === "") {
    // "calado" e a UNICA situacao que limpa o estado: conexao conferida como
    // aberta E nenhuma falha. Com "nao_conferido" nao da para dizer que
    // voltou, entao o estado fica de pe e o aviso da volta espera.
    if (entrada.jaAvisado !== "" && entrada.saude.situacao === "calado") {
      return { mandar: true, texto: textoDeVolta(), situacaoAvisada: "" };
    }

    return { mandar: false, porque: `nada a avisar (${entrada.saude.situacao})` };
  }

  if (merece === entrada.jaAvisado) {
    return { mandar: false, porque: `${merece} ja foi avisado` };
  }

  return {
    mandar: true,
    texto: textoDoProblema(entrada.saude, agora),
    situacaoAvisada: merece,
  };
}
