/**
 * O AVISO DE WHATSAPP PARADO QUE VAI PELO WHATSAPP (21/12/2026).
 *
 * POR QUE ELE EXISTE: a faixa do painel, construída no mesmo dia, só aparece
 * para quem ABRE o painel. Uma queda numa sexta à noite só seria vista na
 * segunda — e foi exatamente assim que a queda de 18 a 21/12/2026 passou três
 * dias sem ninguém ver. Este aviso vai ATRÁS da pessoa.
 *
 * O QUE ESTES TESTES PROTEGEM, e por que cada ponto é perigoso:
 *
 *  1. **O AVISO NÃO PODE APAGAR O PRÓPRIO AVISO.** A faixa conta as falhas
 *     desde o ÚLTIMO ENVIO QUE DEU CERTO. Registrando o aviso em
 *     `logs_mensagem` como ENVIADA, esse corte iria para agora, as falhas de
 *     verdade parariam de contar, e a faixa ficaria CALADA com o WhatsApp ainda
 *     caído. É o defeito mais grave possível aqui, e o mais silencioso.
 *
 *  2. **Ele sai por OUTRA linha.** Mandar o aviso pela instância que caiu seria
 *     pedir ao mudo que avisasse que está mudo.
 *
 *  3. **Uma mensagem por queda, nunca de 5 em 5 minutos.** Aviso repetido vira
 *     ruído, e ruído se aprende a ignorar — que é o jeito mais rápido de ele
 *     deixar de servir no dia em que importa.
 *
 *  4. **Falha no envio NÃO marca como avisado.** Ao contrário dos lembretes,
 *     que marcam primeiro para não mandar duas vezes, aqui o risco é inverso:
 *     marcar antes faria um aviso que não saiu passar por avisado, e a queda
 *     voltaria a ser silenciosa. Repetir não machuca; perder custou três dias.
 *
 *  5. **Uma falha isolada não acorda ninguém.** A faixa acende com uma; aqui
 *     são três, porque uma costuma ser um número de cliente bloqueado.
 *
 * Precisa do banco no ar.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/whatsapp", async (original) => {
  const real = await original<typeof import("@/lib/whatsapp")>();

  return {
    ...real,
    // Só a PERGUNTA ao Evolution é dublê. O ENVIO continua o de verdade, com o
    // fetch interceptado abaixo: é ele que precisa provar por qual instância
    // sai e que não escreve em logs_mensagem. Trocando-o por um dublê, os dois
    // testes mais importantes deste arquivo não provariam nada.
    perguntarEstadoDaConexao: async () => respostaDoEvolution,
  };
});

import {
  decidirAvisoExterno,
  FALHAS_PARA_AVISAR,
} from "@/lib/aviso-externo-do-whatsapp";
import {
  AVISO_CHAVE,
  AVISO_INSTANCIA,
  AVISO_SITUACAO,
  AVISO_TELEFONE,
  avisarSeOWhatsappParou,
  lerDestinoDoAviso,
  salvarInstanciaDeAviso,
  salvarTelefoneDeAviso,
} from "@/lib/rotina-do-aviso-externo";
import { esquecerSaudeGuardada, saudeDoWhatsapp } from "@/lib/saude-do-whatsapp";
import type { EstadoDaConexao } from "@/lib/whatsapp";

import { bancoDeTeste, aquecerConexao } from "./apoio/banco";

/** O que o Evolution responde neste teste. Trocado por cada caso. */
let respostaDoEvolution: EstadoDaConexao = { conhecido: true, estado: "open" };

/** Os pedidos que o envio de verdade tentou fazer. */
let pedidos: { url: string; corpo: string; chave: string }[] = [];

/** O Evolution aceita a credencial do aviso nessa linha? */
let linhaAutoriza = true;

/** O envio dá certo? Trocado no caso da falha. */
let envioFunciona = true;

const TELEFONE_DO_DONO = "+5514900001111";
// O RELOGIO DE VERDADE, e nao uma data fixa: o motor so olha as falhas das
// ultimas 48h, e com 21/12/2026 escrito aqui estes testes venceram dois dias
// depois, sem nada ter quebrado.
const AGORA = new Date();

function hAtras(horas: number): Date {
  return new Date(AGORA.getTime() - horas * 3_600_000);
}

async function registrarFalhas(quantas: number): Promise<void> {
  for (let numero = 0; numero < quantas; numero += 1) {
    await bancoDeTeste.logMensagem.create({
      data: {
        telefone: "+5511900009500",
        tipo: "codigo_verificacao",
        status: "FALHOU",
        erro: "Connection Closed",
        criadoEm: hAtras(3 + numero),
      },
    });
  }
}

async function guardar(chave: string, valor: string): Promise<void> {
  await bancoDeTeste.configuracao.upsert({
    where: { chave },
    create: { chave, valor, descricao: "teste" },
    update: { valor },
  });
}

function lerSituacao(): Promise<{ valor: string } | null> {
  return bancoDeTeste.configuracao.findUnique({
    where: { chave: AVISO_SITUACAO },
    select: { valor: true },
  });
}

/**
 * A limpeza de logs_mensagem é GLOBAL, e precisa ser: o motor conta as falhas
 * do sistema inteiro, não as de um telefone. Uma linha de "FALHOU" deixada por
 * outro arquivo faria o caso "nada a avisar" falhar sem ter nada a ver com a
 * regra. Os arquivos rodam um de cada vez (`fileParallelism: false`).
 */
async function limpar(): Promise<void> {
  await bancoDeTeste.logMensagem.deleteMany({});
  await guardar(AVISO_TELEFONE, TELEFONE_DO_DONO);
  await guardar(AVISO_INSTANCIA, "veritascs");
  await guardar(AVISO_SITUACAO, "");
  await guardar(AVISO_CHAVE, "");
}

beforeEach(async () => {
  await aquecerConexao();
  await limpar();
  esquecerSaudeGuardada();
  pedidos = [];
  envioFunciona = true;
  linhaAutoriza = true;
  respostaDoEvolution = { conhecido: true, estado: "open" };
  vi.stubEnv("EVOLUTION_URL", "https://evolution.exemplo.com.br");
  vi.stubEnv("EVOLUTION_API_KEY", "chave");
  vi.stubEnv("EVOLUTION_INSTANCE", "multcoworking");
  vi.stubEnv("EVOLUTION_AVISO_API_KEY", "chave-do-aviso");
  vi.stubGlobal(
    "fetch",
    async (url: string, opcoes: { body?: string; headers?: Record<string, string> }) => {
      pedidos.push({
        url: String(url),
        corpo: opcoes?.body ?? "",
        chave: opcoes?.headers?.apikey ?? "",
      });

      if (String(url).includes("/instance/connectionState/")) {
        return new Response("{}", { status: linhaAutoriza ? 200 : 401 });
      }

      return envioFunciona
        ? new Response("{}", { status: 200 })
        : new Response("instance not connected", { status: 500 });
    },
  );
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await limpar();
  await guardar(AVISO_TELEFONE, "");
  await bancoDeTeste.$disconnect();
});

describe("quando o aviso SAI", () => {
  it("avisa a queda, dizendo que não volta sozinho", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };

    const resultado = await avisarSeOWhatsappParou(AGORA);

    expect(resultado.enviado).toBe(true);
    expect(pedidos).toHaveLength(1);
    // O "o que fazer" é a razão de ser do aviso: em 18/12 esperou-se três dias
    // por uma volta que nunca ia acontecer.
    expect(pedidos[0]?.corpo).toContain("QR code novo");
    expect(pedidos[0]?.corpo).toContain("desconectado");
  });

  it("avisa quando MUITA mensagem falha, sem falar em QR code", async () => {
    // Conexão de pé e mensagem não saindo é outro defeito: ler o QR aqui não
    // conserta nada e mandaria a equipe para o lugar errado.
    await registrarFalhas(FALHAS_PARA_AVISAR);

    const resultado = await avisarSeOWhatsappParou(AGORA);

    expect(resultado.enviado).toBe(true);
    expect(pedidos[0]?.corpo).toContain("falharam");
    expect(pedidos[0]?.corpo).not.toContain("QR code");
  });

  it("avisa que VOLTOU, e só para quem recebeu o aviso da queda", async () => {
    await guardar(AVISO_SITUACAO, "desconectado");

    const resultado = await avisarSeOWhatsappParou(AGORA);

    expect(resultado.enviado).toBe(true);
    expect(pedidos[0]?.corpo).toContain("voltou");
    expect((await lerSituacao())?.valor).toBe("");
  });
});

describe("quando o aviso NÃO sai", () => {
  it("não avisa nada com tudo funcionando", async () => {
    const resultado = await avisarSeOWhatsappParou(AGORA);

    expect(resultado.enviado).toBe(false);
    expect(pedidos).toHaveLength(0);
  });

  it("não acorda ninguém por UMA mensagem falhada", async () => {
    // Uma falha isolada é quase sempre um número de cliente bloqueado ou
    // escrito errado — e não o sistema parado.
    //
    // O NÚMERO AQUI É ESCRITO À MÃO de propósito, e não "FALHAS_PARA_AVISAR - 1":
    // escrito em função da constante, baixar o corte para 1 faria este teste
    // registrar ZERO falha e passar sem provar nada. Foi assim na primeira
    // versão, e a degradação de propósito é que mostrou.
    await registrarFalhas(1);

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    expect(pedidos).toHaveLength(0);
  });

  it("não acorda ninguém por DUAS", async () => {
    await registrarFalhas(2);

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    expect(pedidos).toHaveLength(0);
  });

  it("não repete o mesmo aviso de 5 em 5 minutos", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);
    await avisarSeOWhatsappParou(AGORA);
    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos).toHaveLength(1);
  });

});

/**
 * "Nao deu para perguntar" e a terceira situacao, e nao uma variante de "caiu".
 * Ficou em bloco proprio porque sao tres casos que so se distinguem pela
 * ressalva que carregam.
 */
describe("o que o sistema NÃO afirma", () => {
  it('não chama de queda o "não deu para perguntar"', async () => {
    // A nossa pergunta pode ter falhado por motivo nosso. Tratar como queda
    // mandaria alguém atrás de um QR code que ninguém precisa ler.
    respostaDoEvolution = { conhecido: false, motivo: "tempo esgotado" };

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    expect(pedidos).toHaveLength(0);
  });

  it("não diz que voltou enquanto não deu para conferir", async () => {
    await guardar(AVISO_SITUACAO, "desconectado");
    respostaDoEvolution = { conhecido: false, motivo: "tempo esgotado" };

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    // O estado FICA DE PÉ: um "voltou" sem confirmação seria mentira, e o
    // aviso da volta ainda precisa sair quando a conexão aparecer aberta.
    expect((await lerSituacao())?.valor).toBe("desconectado");
  });

  it("fica calado na prévia, onde o Evolution é vazio de propósito", async () => {
    vi.stubEnv("EVOLUTION_URL", "");
    respostaDoEvolution = { conhecido: false, motivo: "não configurada" };

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    expect(pedidos).toHaveLength(0);
  });
});

describe("o aviso não apaga o próprio aviso", () => {
  it("NÃO registra em logs_mensagem", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(await bancoDeTeste.logMensagem.count()).toBe(0);
  });

  it("não zera a contagem de falhas que a faixa do painel mostra", async () => {
    // ESTE É O TESTE MAIS IMPORTANTE DO ARQUIVO. Registrado como ENVIADA, o
    // aviso moveria o corte do "último envio que deu certo" para agora: as
    // falhas de verdade parariam de contar e a faixa ficaria CALADA com o
    // WhatsApp ainda caído.
    await registrarFalhas(5);
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);
    esquecerSaudeGuardada();

    const depois = await saudeDoWhatsapp({ semCache: true });
    expect(depois.falhasRecentes).toBe(5);
    expect(depois.situacao).toBe("desconectado");
  });
});

describe("por onde o aviso sai", () => {
  it("usa a linha de AVISO, nunca a que o sistema usa para o cliente", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos[0]?.url).toContain("/veritascs");
    expect(pedidos[0]?.url).not.toContain("/multcoworking");
  });

  it("manda para o telefone configurado, só com dígitos", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos[0]?.corpo).toContain('"number":"5514900001111"');
  });

  it("sem telefone não marca nada, para avisar quando for preenchido", async () => {
    // A migração deixa o telefone VAZIO de propósito (o repositório é público).
    // Marcando como avisado aqui, a queda que estivesse de pé no dia em que a
    // equipe preenchesse o número nunca seria avisada.
    await guardar(AVISO_TELEFONE, "");
    respostaDoEvolution = { conhecido: true, estado: "close" };

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    expect((await lerSituacao())?.valor).toBe("");
  });

  it("envio que falhou NÃO vira avisado, e a passada seguinte tenta de novo", async () => {
    respostaDoEvolution = { conhecido: true, estado: "close" };
    envioFunciona = false;

    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(false);
    expect((await lerSituacao())?.valor).toBe("");

    envioFunciona = true;
    expect((await avisarSeOWhatsappParou(AGORA)).enviado).toBe(true);
  });
});

describe("a credencial do aviso (o 401 de 21/12/2026)", () => {
  it("manda com a credencial do AVISO, e não com a do sistema", async () => {
    // A chave do .env e da INSTANCIA do sistema, nao do servidor: com ela o
    // Evolution respondeu 401 na outra linha e o aviso nao saiu.
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos[0]?.chave).toBe("chave-do-aviso");
  });

  it("usa a credencial do BANCO quando não há variável de ambiente", async () => {
    // E o caso de hoje: a chave da outra linha foi gravada sem reiniciar o
    // serviço nem pedir nada a quem cuida do servidor.
    vi.stubEnv("EVOLUTION_AVISO_API_KEY", "");
    await guardar(AVISO_CHAVE, "chave-gravada-no-banco");
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos[0]?.chave).toBe("chave-gravada-no-banco");
  });

  it("o ambiente MANDA sobre o banco", async () => {
    // Segredo mora em variavel de ambiente; o banco e a volta. Invertido, uma
    // chave velha no banco venceria a que a equipe acabou de configurar.
    await guardar(AVISO_CHAVE, "chave-velha-do-banco");
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos[0]?.chave).toBe("chave-do-aviso");
  });

});

describe("a credencial nunca aparece na tela", () => {
  it("A CREDENCIAL NUNCA SAI PARA A TELA", async () => {
    // Senha mostrada num campo de configuracao e o comeco de uma senha vazada.
    await guardar(AVISO_CHAVE, "segredo-que-nao-pode-vazar");

    const destino = await lerDestinoDoAviso();

    expect(JSON.stringify(destino)).not.toContain("segredo-que-nao-pode-vazar");
    expect(Object.keys(destino).sort()).toEqual(["instancia", "telefone"]);
  });

  it("cai na chave do sistema quando não há nem ambiente nem banco", async () => {
    // Quem usa uma chave global do Evolution nao precisa da segunda variavel,
    // e tirar a volta quebraria essas instalacoes.
    vi.stubEnv("EVOLUTION_AVISO_API_KEY", "");
    await guardar(AVISO_CHAVE, "");
    respostaDoEvolution = { conhecido: true, estado: "close" };

    await avisarSeOWhatsappParou(AGORA);

    expect(pedidos[0]?.chave).toBe("chave");
  });

  it("recusa na TELA a linha que o Evolution não autoriza", async () => {
    // Sem isto, a configuracao errada so apareceria na proxima queda — que foi
    // exatamente como o 401 passou despercebido.
    linhaAutoriza = false;

    const resultado = await salvarInstanciaDeAviso("linha-sem-permissao");

    expect(resultado.ok).toBe(false);
  });

  it("não recusa a linha por causa de rede fora do ar", async () => {
    // Rede caida nao e credencial errada, e travar ali impediria a equipe de
    // configurar o aviso justamente num momento ruim.
    vi.stubGlobal("fetch", async () => {
      throw new Error("rede fora do ar");
    });

    expect((await salvarInstanciaDeAviso("outra-linha")).ok).toBe(true);
  });
});

describe("a falha do aviso NÃO pode ser silenciosa", () => {
  it("diz que FALHOU quando o envio não sai", async () => {
    // O defeito de 21/12: o agendador so falava quando dava certo, entao o 401
    // nao apareceu em lugar nenhum. Um alarme cuja propria falha e silenciosa
    // e a doenca que este trabalho veio consertar.
    respostaDoEvolution = { conhecido: true, estado: "close" };
    envioFunciona = false;

    const resultado = await avisarSeOWhatsappParou(AGORA);

    expect(resultado).toMatchObject({ enviado: false, falhou: true });
    expect(resultado.porque).toContain("aviso falhou");
  });

  it("diz que FALHOU quando não há telefone configurado", async () => {
    await guardar(AVISO_TELEFONE, "");
    respostaDoEvolution = { conhecido: true, estado: "close" };

    expect(await avisarSeOWhatsappParou(AGORA)).toMatchObject({ falhou: true });
  });

  it('não chama de falha o "nada a avisar"', async () => {
    // Senao seriam 288 linhas de log por dia, e a que importa se perderia.
    expect(await avisarSeOWhatsappParou(AGORA)).toMatchObject({
      enviado: false,
      falhou: false,
    });
  });
});

describe("o que a equipe pode configurar", () => {
  it("recusa telefone torto, que nunca receberia o aviso", async () => {
    const resultado = await salvarTelefoneDeAviso("1234");

    expect(resultado.ok).toBe(false);
    // O que estava valendo continua valendo: uma recusa não pode desligar o
    // aviso de quem só digitou errado.
    const guardado = await bancoDeTeste.configuracao.findUnique({
      where: { chave: AVISO_TELEFONE },
    });
    expect(guardado?.valor).toBe(TELEFONE_DO_DONO);
  });

  it("aceita qualquer formatação e guarda sempre do mesmo jeito", async () => {
    const resultado = await salvarTelefoneDeAviso("(14) 90000-1111");

    expect(resultado).toEqual({ ok: true, dados: { telefone: TELEFONE_DO_DONO } });
  });

  it("vazio desliga o aviso, e isso é um estado normal", async () => {
    expect(await salvarTelefoneDeAviso("  ")).toEqual({
      ok: true,
      dados: { telefone: "" },
    });
  });

  it("recusa a MESMA linha que o sistema usa para o cliente", async () => {
    // Pela mesma linha o aviso nunca sairia: é justamente ela que caiu. E a
    // falha seria invisível, no único momento em que o aviso importa.
    const resultado = await salvarInstanciaDeAviso("multcoworking");

    expect(resultado.ok).toBe(false);
  });
});

describe("a decisão, sem banco nem rede", () => {
  const BASE = {
    situacao: "calado" as const,
    estadoDaConexao: "open",
    motivo: null,
    falhasRecentes: 0,
    falhandoDesde: null,
    ultimoErro: null,
  };

  it("não anuncia uma volta para quem nunca foi avisado", () => {
    const decisao = decidirAvisoExterno({ saude: BASE, jaAvisado: "", agora: AGORA });

    expect(decisao.mandar).toBe(false);
  });

  it("avisa de novo quando o problema MUDA de natureza", () => {
    // Conexão voltou e as mensagens continuam falhando: é informação nova, e
    // leva a equipe a um lugar diferente do QR code.
    const decisao = decidirAvisoExterno({
      saude: {
        ...BASE,
        situacao: "falhando",
        falhasRecentes: FALHAS_PARA_AVISAR,
        falhandoDesde: hAtras(2),
      },
      jaAvisado: "desconectado",
      agora: AGORA,
    });

    expect(decisao.mandar).toBe(true);
  });
});
