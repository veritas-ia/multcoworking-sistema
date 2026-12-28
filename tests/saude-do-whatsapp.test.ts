/**
 * O AVISO DE WHATSAPP PARADO (21/12/2026).
 *
 * POR QUE ISTO EXISTE, com a data: de 18 a 21/12/2026 a instância do coworking
 * ficou desconectada do WhatsApp e o sistema passou TRÊS DIAS sem mandar uma
 * mensagem. Quinze mensagens se perderam para sete pessoas e, nesses três
 * dias, ZERO reserva entrou pelo site — o código de verificação nunca chegava.
 * Quem descobriu foi uma cliente reclamando. O sistema sabia o tempo todo:
 * tentava três vezes, gravava "FALHOU" numa tabela que ninguém abre, e não
 * avisava ninguém.
 *
 * O QUE ESTES TESTES PROTEGEM, e por que cada ponto é perigoso:
 *
 *  1. **O silêncio na PRÉVIA.** Lá as variáveis do Evolution são deixadas
 *     vazias de propósito, para a demonstração nunca falar com cliente de
 *     verdade. Sem essa exceção, a prévia mostraria "WhatsApp desconectado" em
 *     toda tela, para sempre — e faixa que está sempre ali deixa de ser lida.
 *     O aviso que importa morreria afogado no que não importa.
 *
 *  2. **"Não deu para perguntar" NÃO é "caiu".** Juntar os dois mandaria a
 *     equipe atrás de um QR code que ninguém precisa ler, por causa de um
 *     timeout nosso.
 *
 *  3. **O aviso SOME SOZINHO quando o WhatsApp volta.** O corte é o último
 *     envio que deu certo, e não um número fixo de horas: no dia 21/12 a
 *     primeira mensagem boa saiu às 14:50, e dali em diante as quinze falhas
 *     viraram histórico. Contando "as últimas 48h", o painel continuaria
 *     vermelho com o sistema já funcionando — e a equipe aprenderia a ignorar.
 *
 *  4. **Desconectado manda em cima de falhando.** Só ele diz o que FAZER.
 *     Avisar "três mensagens falharam" para quem está com a conexão caída
 *     manda procurar defeito no lugar errado.
 *
 *  5. **A frase vem pronta do SERVIDOR.** Ela diz há quanto tempo a primeira
 *     mensagem falhou, e essa conta depende do relógio: no tablet da recepção
 *     com a hora errada, o aviso diria "faz três dias" de uma falha de agora.
 *
 *  6. **Qualquer pessoa do painel vê**, inclusive quem não tem acesso ao
 *     Financeiro. Quem fica sem resposta quando o WhatsApp cai é o cliente no
 *     balcão: pôr o aviso atrás do acesso financeiro faria a única pessoa que
 *     atende o telefone ser a última a descobrir.
 *
 * Precisa do banco no ar.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/whatsapp", async (original) => {
  const real = await original<typeof import("@/lib/whatsapp")>();

  return {
    ...real,
    // "modoSimulado" fica o DE VERDADE, lido do ambiente: é justamente ele que
    // precisa calar a prévia, e trocá-lo por um dublê não provaria nada.
    perguntarEstadoDaConexao: async () => respostaDoEvolution,
  };
});

import { GET as getWhatsapp } from "@/app/api/admin/whatsapp/route";
import { avisoDoWhatsapp } from "@/lib/aviso-do-whatsapp";
import {
  esquecerSaudeGuardada,
  saudeDoWhatsapp,
  type SaudeDoWhatsapp,
} from "@/lib/saude-do-whatsapp";
import { assinarToken, COOKIE_ADMIN } from "@/lib/sessao-admin";
import type { EstadoDaConexao } from "@/lib/whatsapp";

import { bancoDeTeste, aquecerConexao } from "./apoio/banco";
import { pedidoGet } from "./apoio/requisicao";

/** O que o Evolution responde neste teste. Trocado por cada caso. */
let respostaDoEvolution: EstadoDaConexao = { conhecido: true, estado: "open" };

const PREFIXO = "zz.whats";
const TELEFONE = "+5511900009400";
// O RELOGIO DE VERDADE, e nao uma data fixa: o motor so olha as falhas das
// ultimas 48h, e com 21/12/2026 escrito aqui estes testes venceram dois dias
// depois, sem nada ter quebrado.
const AGORA = new Date();

/** Quantas horas atrás, em instante. */
function hAtras(horas: number): Date {
  return new Date(AGORA.getTime() - horas * 3_600_000);
}

async function registrar(
  status: "ENVIADA" | "FALHOU",
  horasAtras: number,
  erro: string | null = null,
): Promise<void> {
  await bancoDeTeste.logMensagem.create({
    data: {
      telefone: TELEFONE,
      tipo: "codigo_verificacao",
      status,
      erro,
      criadoEm: hAtras(horasAtras),
    },
  });
}

/**
 * A LIMPEZA AQUI É GLOBAL, e precisa ser.
 *
 * O motor conta as falhas do sistema INTEIRO — não as de um telefone —, porque
 * é o sistema inteiro que para quando o WhatsApp cai. Uma linha de "FALHOU"
 * deixada por outro arquivo de teste faria o caso "nada a avisar" falhar sem
 * ter nada a ver com a regra. Os arquivos rodam um de cada vez
 * (`fileParallelism: false`), então nenhum deles está no meio de uma asserção
 * enquanto este apaga.
 */
async function limpar(): Promise<void> {
  await bancoDeTeste.logMensagem.deleteMany({});
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: { startsWith: PREFIXO } } });
}

beforeEach(async () => {
  await aquecerConexao();
  await limpar();
  esquecerSaudeGuardada();
  respostaDoEvolution = { conhecido: true, estado: "open" };
  vi.stubEnv("EVOLUTION_URL", "https://evolution.exemplo.com.br");
  vi.stubEnv("EVOLUTION_API_KEY", "chave");
  vi.stubEnv("EVOLUTION_INSTANCE", "multcoworking");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await limpar();
  await bancoDeTeste.$disconnect();
});

describe("o estado do WhatsApp", () => {
  it("fica CALADO na prévia, onde o Evolution é vazio de propósito", async () => {
    // Sem isto a prévia mostraria "desconectado" em toda tela, para sempre.
    vi.stubEnv("EVOLUTION_URL", "");
    respostaDoEvolution = { conhecido: false, motivo: "não configurada" };

    await registrar("FALHOU", 1, "Connection Closed");
    esquecerSaudeGuardada();

    const saude = await saudeDoWhatsapp({ semCache: true });

    expect(saude.situacao).toBe("calado");
    expect(avisoDoWhatsapp(saude, AGORA)).toBeNull();
  });

  it("avisa DESCONECTADO quando a conexão não está aberta", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };

    const saude = await saudeDoWhatsapp({ semCache: true });

    expect(saude.situacao).toBe("desconectado");
    expect(saude.estadoDaConexao).toBe("close");
  });

  it("avisa FALHANDO quando a conexão está de pé e a mensagem não sai", async () => {
    // O caso que o estado da conexão sozinho não pega: chave de API trocada,
    // nome de instância errado, número bloqueado.
    await registrar("FALHOU", 2, "Evolution respondeu 400");
    await registrar("FALHOU", 1, "Evolution respondeu 400");

    const saude = await saudeDoWhatsapp({ semCache: true });

    expect(saude.situacao).toBe("falhando");
    expect(saude.falhasRecentes).toBe(2);
    expect(saude.ultimoErro).toContain("400");
  });

});

describe("o que o sistema NÃO afirma", () => {
  it("NÃO DEU PARA PERGUNTAR não vira desconectado", async () => {
    respostaDoEvolution = { conhecido: false, motivo: "The operation was aborted" };

    const saude = await saudeDoWhatsapp({ semCache: true });

    expect(saude.situacao).toBe("nao_conferido");
    expect(saude.situacao).not.toBe("desconectado");
    expect(saude.estadoDaConexao).toBeNull();
  });

  it("fica calado quando está tudo certo", async () => {
    await registrar("ENVIADA", 1);

    expect((await saudeDoWhatsapp({ semCache: true })).situacao).toBe("calado");
  });
});

describe("o aviso some sozinho quando o WhatsApp volta", () => {
  it("falha ANTES do último envio que deu certo não conta mais", async () => {
    // O dia 21/12: quinze falhas e, às 14:50, a primeira mensagem boa.
    await registrar("FALHOU", 10, "Connection Closed");
    await registrar("FALHOU", 9, "Connection Closed");
    await registrar("ENVIADA", 1);

    const saude = await saudeDoWhatsapp({ semCache: true });

    expect(saude.falhasRecentes).toBe(0);
    expect(saude.situacao).toBe("calado");
  });

  it("falha DEPOIS do último sucesso conta", async () => {
    await registrar("ENVIADA", 5);
    await registrar("FALHOU", 2, "Connection Closed");

    const saude = await saudeDoWhatsapp({ semCache: true });

    expect(saude.falhasRecentes).toBe(1);
    expect(saude.situacao).toBe("falhando");
  });

  it("falha velha demais não conta, mesmo sem nenhum sucesso depois", async () => {
    // Sem a janela, um problema de meses atrás deixaria a faixa acesa para
    // sempre num sistema que simplesmente não manda mensagem há muito tempo.
    await registrar("FALHOU", 80, "Connection Closed");

    expect((await saudeDoWhatsapp({ semCache: true })).situacao).toBe("calado");
  });
});

describe("qual sinal manda", () => {
  it("desconectado vem na frente de falhando", async () => {
    // Só o desconectado diz o que fazer: ler o QR code.
    respostaDoEvolution = { conhecido: true, estado: "close" };
    await registrar("FALHOU", 1, "Connection Closed");

    const saude = await saudeDoWhatsapp({ semCache: true });
    const aviso = avisoDoWhatsapp(saude, AGORA);

    expect(saude.situacao).toBe("desconectado");
    expect(aviso?.oQueFazer).toContain("QR code");
    // As falhas continuam sendo contadas — elas entram na explicação.
    expect(saude.falhasRecentes).toBe(1);
    expect(aviso?.explicacao).toContain("1 mensagem");
  });
});

/** O retrato de uma conexao caida, para as frases serem conferidas sem banco. */
const BASE: SaudeDoWhatsapp = {
  situacao: "desconectado",
  estadoDaConexao: "close",
  motivo: null,
  falhasRecentes: 0,
  falhandoDesde: null,
  ultimoErro: null,
};

describe("a frase que a equipe lê", () => {
  it("o desconectado diz que não volta sozinho e manda ler o QR code", () => {
    const aviso = avisoDoWhatsapp(BASE, AGORA);

    expect(aviso?.gravidade).toBe("grave");
    expect(aviso?.oQueFazer).toContain("não volta sozinho");
    expect(aviso?.oQueFazer).toContain("QR code");
    // O estrago precisa estar dito: foi isto que ninguém percebeu por 3 dias.
    expect(aviso?.explicacao).toContain("site");
  });

  it("conta quantas mensagens e há quanto tempo, no plural certo", () => {
    const uma = avisoDoWhatsapp(
      { ...BASE, falhasRecentes: 1, falhandoDesde: hAtras(2) },
      AGORA,
    );
    const varias = avisoDoWhatsapp(
      { ...BASE, falhasRecentes: 15, falhandoDesde: hAtras(72) },
      AGORA,
    );

    expect(uma?.explicacao).toContain("1 mensagem já falhou");
    expect(uma?.explicacao).toContain("faz 2 h");
    expect(varias?.explicacao).toContain("15 mensagens já falharam");
    expect(varias?.explicacao).toContain("3 dia(s)");
  });

});

describe("cada situação manda a equipe para um lugar diferente", () => {
  it("o falhando NÃO manda ler QR code — a conexão está de pé", () => {
    const aviso = avisoDoWhatsapp(
      {
        ...BASE,
        situacao: "falhando",
        estadoDaConexao: "open",
        falhasRecentes: 3,
        falhandoDesde: hAtras(1),
        ultimoErro: "Evolution respondeu 400",
      },
      AGORA,
    );

    expect(aviso?.gravidade).toBe("atencao");
    expect(aviso?.oQueFazer).not.toContain("QR code");
    expect(aviso?.detalhe).toContain("400");
  });

  it("o não conferido diz, por escrito, que isso não quer dizer que caiu", () => {
    const aviso = avisoDoWhatsapp(
      {
        ...BASE,
        situacao: "nao_conferido",
        estadoDaConexao: null,
        motivo: "The operation was aborted",
      },
      AGORA,
    );

    expect(aviso?.gravidade).toBe("informativo");
    expect(aviso?.explicacao).toContain("não quer dizer que ela caiu");
    expect(aviso?.oQueFazer).not.toContain("QR code");
  });

  it("nada a avisar não vira faixa nenhuma", () => {
    expect(avisoDoWhatsapp({ ...BASE, situacao: "calado" }, AGORA)).toBeNull();
  });
});

describe("a rota", () => {
  async function cookieDe(sufixo: string, acessoFinanceiro: boolean): Promise<string> {
    const usuario = await bancoDeTeste.usuario.create({
      data: {
        nome: `ZZ ${sufixo}`,
        usuario: `${PREFIXO}.${sufixo}`,
        senhaHash: "x",
        acessoFinanceiro,
      },
      select: { id: true },
    });

    return `${COOKIE_ADMIN}=${await assinarToken(usuario.id)}`;
  }

  it("exige login", async () => {
    expect((await getWhatsapp(pedidoGet("/api/admin/whatsapp"))).status).toBe(401);
  });

  it("A RECEPÇÃO VÊ, mesmo sem acesso ao Financeiro", async () => {
    // Ela é quem atende o cliente que ficou sem o código: não pode ser a
    // última a saber.
    respostaDoEvolution = { conhecido: true, estado: "close" };
    const cookie = await cookieDe("recepcao", false);
    esquecerSaudeGuardada();

    const resposta = await getWhatsapp(
      pedidoGet("/api/admin/whatsapp", {}, { cookie }),
    );
    const corpo = (await resposta.json()) as { aviso: { titulo: string } | null };

    expect(resposta.status).toBe(200);
    expect(corpo.aviso?.titulo).toContain("desconectado");
  });

  it("não escreve nada no banco", async () => {
    // Faixa de leitura que grava seria o começo de um número mudando sozinho.
    await registrar("FALHOU", 1, "Connection Closed");
    const antes = await bancoDeTeste.logMensagem.findMany({ orderBy: { id: "asc" } });

    const cookie = await cookieDe("chefe", true);
    esquecerSaudeGuardada();
    await getWhatsapp(pedidoGet("/api/admin/whatsapp", {}, { cookie }));

    expect(await bancoDeTeste.logMensagem.findMany({ orderBy: { id: "asc" } })).toEqual(
      antes,
    );
  });
});
