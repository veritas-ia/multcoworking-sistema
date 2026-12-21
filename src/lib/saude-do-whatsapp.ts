import { StatusMensagem } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { modoSimulado, perguntarEstadoDaConexao } from "@/lib/whatsapp";

/**
 * O WHATSAPP ESTA SAINDO? — o aviso que faltava no painel.
 *
 * POR QUE ISTO EXISTE, com a data: de 18 a 21/12/2026 a instancia do coworking
 * ficou desconectada do WhatsApp (motivo 401, sessao encerrada) e o sistema
 * passou TRES DIAS sem mandar uma mensagem. Nenhum erro apareceu em tela
 * nenhuma: o envio tenta tres vezes, grava "FALHOU" em "logs_mensagem" — uma
 * tabela que ninguem abre — e pronto. Quinze mensagens se perderam para sete
 * pessoas, e nesses tres dias ZERO reserva entrou pelo site, porque o codigo de
 * verificacao nunca chegava. A descoberta veio de uma cliente reclamando.
 *
 * A QUEDA EM SI NAO TEM CONSERTO POR SOFTWARE: quem encerra a sessao e o
 * WhatsApp, e so a leitura de um QR code novo a devolve. O que este modulo
 * conserta e o SILENCIO — que a equipe descubra na hora, e nao pelo cliente.
 *
 * DOIS SINAIS, e cada um pega o que o outro nao pega:
 *
 *  1. A CONEXAO, perguntada ao Evolution. E o unico que avisa ANTES de alguem
 *     ficar sem resposta — numa manha parada pode nao haver falha nenhuma
 *     ainda, e o proximo cliente ja estaria perdido.
 *  2. AS FALHAS RECENTES, lidas do nosso proprio registro. Pega o caso em que
 *     o Evolution diz "open" e as mensagens mesmo assim nao saem: nome de
 *     instancia trocado, chave de API vencida, numero bloqueado. Sem este, o
 *     painel diria que esta tudo bem com o cliente sem receber nada.
 */

/** O que mostrar no painel. */
export type SituacaoDoWhatsapp =
  /** Nada a avisar — ou nao ha nada que se possa avisar (modo simulado). */
  | "calado"
  /** A conexao caiu. Nenhuma mensagem sai ate alguem ler o QR code. */
  | "desconectado"
  /** Conectado, mas mensagem esta falhando mesmo assim. */
  | "falhando"
  /** Nao deu para perguntar. NAO quer dizer que caiu. */
  | "nao_conferido";

export type SaudeDoWhatsapp = {
  situacao: SituacaoDoWhatsapp;
  /** O estado cru do Evolution ("open", "close", "connecting"), quando deu para perguntar. */
  estadoDaConexao: string | null;
  /** Por que nao deu para perguntar, quando foi esse o caso. */
  motivo: string | null;
  /** Quantas mensagens falharam desde o ultimo envio que deu certo. */
  falhasRecentes: number;
  /** A hora da primeira dessas falhas. */
  falhandoDesde: Date | null;
  /** O erro da ultima delas, encurtado para caber na tela. */
  ultimoErro: string | null;
};

/**
 * Ate onde olhar para tras atras de falhas.
 *
 * Longe demais, o aviso ficaria preso a um problema ja resolvido e a equipe
 * aprenderia a ignora-lo — que e o pior destino possivel para o unico aviso
 * que importa.
 */
const JANELA_DE_FALHAS_HORAS = 48;

/** O erro completo nao cabe na tela, e o comeco dele ja diz o que houve. */
const TAMANHO_DO_ERRO = 160;

/**
 * Por quanto tempo a resposta e reaproveitada.
 *
 * A moldura do painel aparece em TODA tela, entao sem isto cada clique da
 * equipe viraria uma pergunta ao Evolution. Sessenta segundos e curto o
 * bastante para a queda aparecer quase na hora e longo o bastante para o
 * tablet da recepcao nao ficar perguntando a toa.
 */
const VALIDADE_DO_CACHE_MS = 60_000;

let guardado: { em: number; saude: SaudeDoWhatsapp } | null = null;

/** Nada a avisar: o resultado comum, escrito uma vez so. */
function calado(): SaudeDoWhatsapp {
  return {
    situacao: "calado",
    estadoDaConexao: null,
    motivo: null,
    falhasRecentes: 0,
    falhandoDesde: null,
    ultimoErro: null,
  };
}

/** As falhas que importam: as que vieram DEPOIS do ultimo envio que deu certo. */
async function falhasDesdeOUltimoSucesso() {
  const limiteDaJanela = new Date(Date.now() - JANELA_DE_FALHAS_HORAS * 3_600_000);

  const ultimoSucesso = await prisma.logMensagem.findFirst({
    where: { status: StatusMensagem.ENVIADA },
    orderBy: { criadoEm: "desc" },
    select: { criadoEm: true },
  });

  /*
    O CORTE E O ULTIMO SUCESSO, e nao um numero fixo de horas, e e isto que faz
    o aviso SUMIR SOZINHO quando o WhatsApp volta: no dia 21/12 a primeira
    mensagem boa saiu as 14:50, e a partir dali as quinze falhas dos tres dias
    anteriores deixaram de ser "o que esta acontecendo agora" e viraram
    historico. Contando as ultimas 48h sem olhar o sucesso, o painel continuaria
    vermelho com o sistema ja funcionando.
  */
  const corte =
    ultimoSucesso && ultimoSucesso.criadoEm > limiteDaJanela
      ? ultimoSucesso.criadoEm
      : limiteDaJanela;

  return prisma.logMensagem.findMany({
    where: { status: StatusMensagem.FALHOU, criadoEm: { gt: corte } },
    orderBy: { criadoEm: "asc" },
    select: { criadoEm: true, erro: true },
  });
}

/**
 * COMO ESTA O WHATSAPP AGORA.
 *
 * A ORDEM DAS DECISOES E A REGRA: "desconectado" vem antes de "falhando"
 * porque so ela diz o que FAZER — ler o QR code. Avisar "tres mensagens
 * falharam" para quem esta com a conexao caida manda a equipe procurar defeito
 * no lugar errado.
 */
export async function saudeDoWhatsapp(
  opcoes: { semCache?: boolean } = {},
): Promise<SaudeDoWhatsapp> {
  /*
    MODO SIMULADO E SILENCIO OBRIGATORIO. Na previa as variaveis do Evolution
    sao deixadas VAZIAS de proposito, para a demonstracao nunca mandar mensagem
    aos clientes de verdade. Sem esta linha, a previa mostraria a faixa de
    "WhatsApp desconectado" em toda tela, para sempre — e uma faixa que esta
    sempre ali deixa de ser lida. O aviso que importa morreria afogado no
    aviso que nao importa.
  */
  if (modoSimulado()) {
    return calado();
  }

  if (!opcoes.semCache && guardado && Date.now() - guardado.em < VALIDADE_DO_CACHE_MS) {
    return guardado.saude;
  }

  const [conexao, falhas] = await Promise.all([
    perguntarEstadoDaConexao(),
    falhasDesdeOUltimoSucesso(),
  ]);

  const saude: SaudeDoWhatsapp = {
    ...calado(),
    estadoDaConexao: conexao.conhecido ? conexao.estado : null,
    motivo: conexao.conhecido ? null : conexao.motivo,
    falhasRecentes: falhas.length,
    falhandoDesde: falhas[0]?.criadoEm ?? null,
    ultimoErro: falhas.at(-1)?.erro?.slice(0, TAMANHO_DO_ERRO) ?? null,
  };

  saude.situacao = decidirSituacao(conexao.conhecido, saude);

  guardado = { em: Date.now(), saude };
  return saude;
}

/** Qual dos sinais manda, dada a ordem explicada acima. */
function decidirSituacao(
  conexaoConhecida: boolean,
  saude: SaudeDoWhatsapp,
): SituacaoDoWhatsapp {
  if (conexaoConhecida && saude.estadoDaConexao !== "open") {
    return "desconectado";
  }

  if (saude.falhasRecentes > 0) {
    return "falhando";
  }

  /*
    NAO DEU PARA PERGUNTAR nao e "caiu", e os dois nao podem virar a mesma
    coisa: dizer que o WhatsApp caiu porque a nossa pergunta deu timeout
    mandaria a equipe atras de um QR code que ninguem precisa ler. Vem por
    ultimo porque e o sinal mais fraco — havendo falha de verdade, ela explica
    melhor o que esta acontecendo.
  */
  return conexaoConhecida ? "calado" : "nao_conferido";
}

/** Para o teste: esquece o que foi guardado, para a proxima pergunta valer. */
export function esquecerSaudeGuardada(): void {
  guardado = null;
}
