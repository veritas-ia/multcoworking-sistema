/**
 * O HISTORICO DE ACOES RESPEITA O NIVEL DE ACESSO (01/12/2026).
 *
 * O DEFEITO QUE ISTO FECHA
 *
 * Desde 17/11/2026 existem dois niveis no painel: acesso total, ou tudo MENOS
 * o Financeiro. A tranca foi posta nas 15 rotas de "/api/admin/financeiro/*" e
 * nas 2 de usuarios — mas NAO no historico de acoes, que fica em
 * Configuracoes e continuou aberto para todo mundo.
 *
 * Resultado: a recepcionista sem acesso ao financeiro abria
 * "Configuracoes -> Historico de acoes" e lia, linha por linha, cada
 * lancamento que a gestao excluiu — com o lado (entrada ou saida), o VALOR, a
 * descricao, a categoria, o fornecedor e de quem era. Justamente os numeros
 * que o nivel de acesso existe para esconder, servidos por outra porta.
 *
 * A FALHA E SILENCIOSA: a tela abre, nada da erro, e ninguem descobre que o
 * controle de acesso tem um buraco olhando o painel funcionar.
 *
 * O QUE ESTES TESTES PROTEGEM
 *
 *  1. quem NAO tem acesso ao financeiro nao recebe acao financeira nenhuma;
 *  2. quem TEM acesso continua recebendo tudo — o filtro nao pode esconder
 *     evidencia de quem tem direito a ela;
 *  3. as acoes da AGENDA continuam visiveis para os dois: excluir reserva e
 *     mudar status sao trabalho de recepcao, e esconde-las tiraria da equipe
 *     a prova do proprio trabalho;
 *  4. pedir um tipo financeiro pelo endereco (o "?tipo=" da rota) nao passa
 *     por cima do filtro — esconder na tela nao para quem manda o pedido
 *     direto, licao que este projeto ja aprendeu no bloqueio do Juridico.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  AREA_DA_ACAO,
  listarAcoes,
  registrarAcao,
  TipoDeAcao,
} from "@/lib/acoes";

import { aquecerConexao, bancoDeTeste } from "./apoio/banco";

const USUARIO = "zz.historico";
const NOME = "ZZ Historico";

let operador: { id: string; nome: string };

beforeAll(async () => {
  await aquecerConexao();
});

async function limpar(): Promise<void> {
  /*
   * A limpeza procura pelo NOME GRAVADO além do usuário ligado: o nome vai
   * copiado na linha de propósito (a chave é SET NULL), então uma ação pode
   * ficar órfã e atravessar para o teste seguinte, mudando a contagem.
   */
  await bancoDeTeste.acaoRegistrada.deleteMany({
    where: { OR: [{ usuario: { usuario: USUARIO } }, { usuarioNome: NOME }] },
  });
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: USUARIO } });
}

beforeEach(async () => {
  await limpar();

  const usuario = await bancoDeTeste.usuario.create({
    data: { usuario: USUARIO, nome: NOME, senhaHash: "x" },
  });
  operador = { id: usuario.id, nome: usuario.nome };
});

afterAll(async () => {
  await limpar();
});

/** Grava uma ação de cada tipo, com um resumo reconhecível. */
async function gravarUmaDeCadaTipo(): Promise<void> {
  await bancoDeTeste.$transaction(async (tx) => {
    for (const tipo of Object.keys(AREA_DA_ACAO) as TipoDeAcao[]) {
      await registrarAcao(tx, {
        tipo,
        resumo: `ZZ ação do tipo ${tipo}`,
        dados: { tipo },
        usuario: operador,
        // O banco EXIGE motivo nas exclusões (`acao_exclusao_exige_motivo`).
        // Mandar sempre vale para todos os tipos e não muda o que se testa.
        motivo: "teste do nível de acesso",
      });
    }
  });
}

/** Só as nossas, para não contar ação de outro arquivo de teste. */
function nossas(acoes: { usuarioNome: string; tipo: TipoDeAcao }[]): TipoDeAcao[] {
  return acoes.filter((acao) => acao.usuarioNome === NOME).map((acao) => acao.tipo);
}

describe("o histórico respeita o nível de acesso", () => {
  it("quem não vê o financeiro não recebe ação financeira nenhuma", async () => {
    await gravarUmaDeCadaTipo();

    const vistas = nossas(await listarAcoes({ acessoFinanceiro: false }));

    /*
     * A CONFERÊNCIA NÃO CITA UM TIPO POR ESCRITO: ela varre o mapa de áreas.
     * Assim, o tipo financeiro que alguém criar amanhã já entra neste teste —
     * um teste que listasse "LANCAMENTO_EXCLUIDO" à mão continuaria verde com
     * a ação nova vazando.
     */
    for (const [tipo, area] of Object.entries(AREA_DA_ACAO) as [
      TipoDeAcao,
      string,
    ][]) {
      if (area === "financeiro") {
        expect(vistas).not.toContain(tipo);
      } else {
        expect(vistas).toContain(tipo);
      }
    }

    // E existe pelo menos um tipo financeiro, senão o teste acima não prova
    // nada: ele passaria num mapa sem nenhuma ação financeira.
    expect(
      Object.values(AREA_DA_ACAO).filter((area) => area === "financeiro").length,
    ).toBeGreaterThan(0);
  });

  it("quem vê o financeiro continua recebendo tudo", async () => {
    await gravarUmaDeCadaTipo();

    const vistas = nossas(await listarAcoes({ acessoFinanceiro: true }));

    for (const tipo of Object.keys(AREA_DA_ACAO) as TipoDeAcao[]) {
      expect(vistas).toContain(tipo);
    }
  });

  it("pedir um tipo financeiro pelo endereço não passa por cima do filtro", async () => {
    await gravarUmaDeCadaTipo();

    /*
     * Esconder o item na tela não para quem manda o pedido direto. A rota
     * aceita "?tipo=", e sem a trava aqui bastaria escrever o nome do tipo na
     * barra de endereço para ler os valores do caixa.
     */
    const pedidas = await listarAcoes({
      acessoFinanceiro: false,
      tipo: TipoDeAcao.LANCAMENTO_EXCLUIDO,
    });

    expect(nossas(pedidas)).toHaveLength(0);
  });

  it("filtrar por um tipo da agenda continua funcionando para os dois", async () => {
    await gravarUmaDeCadaTipo();

    for (const acessoFinanceiro of [true, false]) {
      const pedidas = await listarAcoes({
        acessoFinanceiro,
        tipo: TipoDeAcao.RESERVA_EXCLUIDA,
      });

      expect(nossas(pedidas)).toEqual([TipoDeAcao.RESERVA_EXCLUIDA]);
    }
  });
});
