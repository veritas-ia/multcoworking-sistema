import type { SaudeDoWhatsapp } from "@/lib/saude-do-whatsapp";

/**
 * O QUE A FAIXA DO PAINEL DIZ sobre o WhatsApp.
 *
 * POR QUE ISTO E UM MODULO SEPARADO, e nao texto dentro do componente: o
 * Vitest nao consegue abrir arquivo ".tsx" neste projeto (o Next exige
 * jsx: "preserve"), e estas frases sao justamente o que precisa de teste —
 * frase errada aqui NAO DA ERRO NENHUM, so manda a equipe para o lugar errado
 * no pior momento possivel. Mesma razao de "metadados.ts" e "manifesto.ts".
 */

export type AvisoDoWhatsapp = {
  /** Vermelho forte para "parou"; mais discreto para o resto. */
  gravidade: "grave" | "atencao" | "informativo";
  titulo: string;
  /** O que esta acontecendo, em uma frase. */
  explicacao: string;
  /** O QUE FAZER. Sem isto o aviso so assusta. */
  oQueFazer: string;
  /** O erro cru do Evolution, quando houver — para quem for investigar. */
  detalhe: string | null;
};

/** Quantas horas faz, arredondado para baixo, em texto curto. */
function fazQuantoTempo(desde: Date, agora: Date): string {
  const minutos = Math.max(0, Math.floor((agora.getTime() - desde.getTime()) / 60_000));

  if (minutos < 60) {
    return `${minutos} min`;
  }

  const horas = Math.floor(minutos / 60);
  return horas < 24 ? `${horas} h` : `${Math.floor(horas / 24)} dia(s)`;
}

/**
 * "1 mensagem ja falhou" / "15 mensagens ja falharam".
 *
 * O VERBO CONCORDA JUNTO, e nao so o substantivo: a primeira versao disto
 * escrevia "15 mensagens ja falhou", e foi o teste que pegou. Numa faixa de
 * alerta vermelha, portugues torto parece defeito do sistema — e a equipe
 * desconfia justamente do aviso em que ela mais precisa confiar.
 */
function contagemDeMensagens(quantas: number): string {
  return quantas === 1 ? "1 mensagem já falhou" : `${quantas} mensagens já falharam`;
}

function textoDasFalhas(saude: SaudeDoWhatsapp, agora: Date): string {
  if (saude.falhasRecentes === 0 || !saude.falhandoDesde) {
    return "";
  }

  const quanto = fazQuantoTempo(saude.falhandoDesde, agora);
  return ` ${contagemDeMensagens(saude.falhasRecentes)}, a primeira faz ${quanto}.`;
}

/**
 * A CONEXAO CAIU.
 *
 * O "o que fazer" diz, na primeira linha, que isto NAO VOLTA SOZINHO: quando o
 * WhatsApp encerra a sessao (motivo 401) ele APAGA a credencial, entao nao
 * existe "tentar de novo" nem religar por software. Em 18/12/2026 esperou-se
 * tres dias por uma volta que nunca ia acontecer.
 *
 * A explicacao cita o SITE de proposito: foi o estrago que ninguem percebeu —
 * nos tres dias de silencio, nenhuma reserva entrou por ali.
 */
function avisoDesconectado(saude: SaudeDoWhatsapp, agora: Date): AvisoDoWhatsapp {
  return {
    gravidade: "grave",
    titulo: "O WhatsApp do coworking está desconectado",
    explicacao:
      "Nenhuma mensagem automática está saindo: nem código de verificação, nem confirmação, nem lembrete." +
      " Enquanto isso, ninguém consegue reservar pelo site, porque o código não chega." +
      textoDasFalhas(saude, agora),
    oQueFazer:
      "Isso não volta sozinho: é preciso ler um QR code novo no Evolution," +
      " com o celular do número que o coworking usa para as mensagens.",
    detalhe: saude.estadoDaConexao
      ? `Estado da conexão: ${saude.estadoDaConexao}`
      : saude.motivo,
  };
}

/**
 * A CONEXAO ESTA DE PE e as mensagens nao saem assim mesmo.
 *
 * Chave de API trocada, nome de instancia errado, numero bloqueado. Dizer
 * "desconectado" aqui mandaria a equipe ler um QR code que nao conserta nada —
 * por isso este texto NAO fala em QR code, e ha teste disso.
 */
function avisoFalhando(saude: SaudeDoWhatsapp, agora: Date): AvisoDoWhatsapp {
  return {
    gravidade: "atencao",
    titulo: "Mensagem do WhatsApp está falhando",
    explicacao:
      `A conexão está de pé, mas${textoDasFalhas(saude, agora)}` +
      " Cliente nessa situação não recebe código nem confirmação.",
    oQueFazer:
      "Confira se o número ainda está conectado e tente uma reserva de teste." +
      " Se continuar, avise quem cuida do sistema.",
    detalhe: saude.ultimoErro,
  };
}

/**
 * NAO DEU PARA PERGUNTAR — e isto nao e "caiu".
 *
 * Pode ser so a nossa pergunta que nao chegou. Dizer que caiu seria inventar um
 * fato, e a equipe sairia atras de um QR code que ninguem precisa ler. A frase
 * diz isso por escrito, porque uma faixa de alerta sem essa ressalva seria lida
 * como "parou".
 */
function avisoNaoConferido(saude: SaudeDoWhatsapp, agora: Date): AvisoDoWhatsapp {
  return {
    gravidade: "informativo",
    titulo: "Não deu para conferir o WhatsApp",
    explicacao:
      "O sistema não conseguiu perguntar como está a conexão agora." +
      " Isso não quer dizer que ela caiu." +
      textoDasFalhas(saude, agora),
    oQueFazer:
      "Recarregue a página em alguns minutos." +
      " Se o aviso insistir, avise quem cuida do sistema.",
    detalhe: saude.motivo,
  };
}

/**
 * A FRASE DA FAIXA, montada no servidor.
 *
 * Devolve null quando nao ha o que avisar — a faixa entao nao desenha nada.
 */
export function avisoDoWhatsapp(
  saude: SaudeDoWhatsapp,
  agora: Date = new Date(),
): AvisoDoWhatsapp | null {
  if (saude.situacao === "calado") {
    return null;
  }

  if (saude.situacao === "desconectado") {
    return avisoDesconectado(saude, agora);
  }

  return saude.situacao === "falhando"
    ? avisoFalhando(saude, agora)
    : avisoNaoConferido(saude, agora);
}
