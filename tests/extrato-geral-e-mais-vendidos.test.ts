/**
 * O EXTRATO GERAL DO EMPORIO E O QUE MAIS VENDEU (16/12/2026).
 *
 * POR QUE ISTO EXISTE
 *
 * Pedido do dono do coworking, em duas partes:
 *
 *  1. em Movimentos so havia o extrato de UM produto. Ele responde *"por que o
 *     estoque DELE esta em 3?"*, mas nao responde *"o que mexeu no emporio
 *     ontem?"* — e para isso a equipe teria de abrir produto por produto;
 *  2. no painel do financeiro havia so o total de quanto entrou, *"mas ele nao
 *     me fala quais sao esses produtos"*. Ele pediu o detalhe por produto e o
 *     ranking do que mais vendeu, em ordem decrescente.
 *
 * O QUE ESTES TESTES PROTEGEM
 *
 *  - O EXTRATO GERAL E A MESMA INFORMACAO do extrato de um produto, sem filtro.
 *    Duas fontes de verdade para o mesmo numero sao o comeco de dois numeros
 *    que discordam na mesma tela;
 *  - O DINHEIRO DO PAINEL BATE COM O CAIXA ao lado. Este e o teste mais
 *    importante do arquivo: o caixa guarda o emporio como UMA LINHA POR DIA e
 *    nao conhece produto nenhum, entao o detalhe sai dos consumos — por outro
 *    caminho, do mesmo dinheiro. Se os dois discordassem, cada numero
 *    continuaria parecendo certo e ninguem descobriria olhando a tela;
 *  - as duas formas de fechar ficam SEPARADAS. So o pago na hora entrou no
 *    caixa; o do mensalista vai no demonstrativo, e soma-lo seria cobrar duas
 *    vezes pela mesma barrinha;
 *  - a soma e EM CENTAVOS: tres de R$ 33,33 precisam dar R$ 99,99;
 *  - a CORTESIA (os doze cafes de graca) conta na quantidade e vale zero.
 *
 * O DIA E FIXO E NO PASSADO, de proposito. O motor recusa consumo no futuro, e
 * um dia relativo a hoje atravessaria a virada do mes (ontem, no dia 1o, e do
 * mes anterior) e mudaria a competencia que o painel le. Data fixa no passado
 * nao tem esse problema: o passado nao vira futuro.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  CategoriaDoProduto,
  criarProduto,
  extratoDoProduto,
  extratoGeral,
  lancarConsumo,
  listarFormasDePagamento,
  MomentoDoPagamento,
  registrarMovimento,
  TipoMovimentoEstoque,
} from "@/lib/emporio";
import {
  emporioPorProdutoNoMes,
  montarPainelFinanceiro,
  sincronizarEmporioDoDia,
} from "@/lib/financeiro";

import { aquecerConexao, bancoDeTeste, idDoCliente } from "./apoio/banco";

const ZZ = "ZZ Extrato";
const USUARIO = "zz.extrato";
const TELEFONE = "+5511900007001";

/** O mes da ficha. Fixo e no passado — ver o cabecalho. */
const MES = "2026-03";
const DIA = `${MES}-05`;
const OUTRO_DIA = `${MES}-06`;
/** Um mes vizinho, para provar que ele NAO entra na conta do mes escolhido. */
const MES_VIZINHO = "2026-04";
const DIA_VIZINHO = `${MES_VIZINHO}-10`;

let operador: string;
let clienteId: string;

beforeAll(async () => {
  await aquecerConexao();
});

async function limpar(): Promise<void> {
  await bancoDeTeste.consumoDoEmporio.deleteMany({
    where: {
      OR: [
        { produto: { nome: { startsWith: ZZ } } },
        { cliente: { telefones: { some: { telefone: TELEFONE } } } },
      ],
    },
  });
  await bancoDeTeste.movimentoDeEstoque.deleteMany({
    where: { produto: { nome: { startsWith: ZZ } } },
  });
  await bancoDeTeste.produto.deleteMany({ where: { nome: { startsWith: ZZ } } });
  /*
   * AS LINHAS DE CAIXA DO EMPORIO DESTE MES SAEM JUNTO. Sem isto, a sobra de
   * uma execucao interrompida ficaria somando na fatia "Emporio" do painel, e
   * o teste de que os dois numeros batem falharia sem haver defeito nenhum.
   */
  await bancoDeTeste.lancamento.deleteMany({
    where: {
      emporioDia: {
        gte: new Date(`${MES}-01T00:00:00.000Z`),
        lt: new Date(`${MES_VIZINHO}-30T00:00:00.000Z`),
      },
    },
  });
  await bancoDeTeste.telefoneDoCliente.deleteMany({ where: { telefone: TELEFONE } });
  await bancoDeTeste.cliente.deleteMany({
    where: {
      reservas: { none: {} },
      telefones: { none: {} },
      consumosEmporio: { none: {} },
      demonstrativos: { none: {} },
      lancamentos: { none: {} },
      contratos: { none: {} },
    },
  });
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: USUARIO } });
}

beforeEach(async () => {
  await limpar();

  const criado = await bancoDeTeste.usuario.create({
    data: { nome: "Recepção", usuario: USUARIO, senhaHash: "x" },
    select: { id: true },
  });

  operador = criado.id;
  clienteId = await idDoCliente(TELEFONE, "ZZ Cliente");
});

afterEach(limpar);

afterAll(async () => {
  await limpar();
  await bancoDeTeste.$disconnect();
});

/** Um produto de prateleira, ja reposto. */
async function produto(nome: string, preco: string, inicial = 50): Promise<string> {
  const feito = await criarProduto({
    nome: `${ZZ} ${nome}`,
    categoria: CategoriaDoProduto.COMIDA,
    preco,
  });

  if (!feito.ok) throw new Error(`não criou o produto: ${feito.falha.motivo}`);

  await registrarMovimento({
    produtoId: feito.dados.id,
    tipo: TipoMovimentoEstoque.REPOSICAO,
    quantidade: inicial,
    usuarioId: operador,
  });

  return feito.dados.id;
}

/** O id da forma de pagamento "Pix", que a migração cria. */
async function pix(): Promise<string> {
  const formas = await listarFormasDePagamento();
  return formas.find((forma) => forma.nome === "Pix")!.id;
}

/** Lança um consumo, por padrão pago na hora. */
async function consumir(entrada: {
  produtoId: string;
  quantidade: number;
  dia?: string;
  momento?: MomentoDoPagamento;
}): Promise<void> {
  const feito = await lancarConsumo({
    clienteId,
    produtoId: entrada.produtoId,
    quantidade: entrada.quantidade,
    dia: entrada.dia ?? DIA,
    hora: "10:00",
    momento: entrada.momento ?? MomentoDoPagamento.NA_HORA,
    formaPagamentoId:
      (entrada.momento ?? MomentoDoPagamento.NA_HORA) === MomentoDoPagamento.NA_HORA
        ? await pix()
        : null,
    usuarioId: operador,
  });

  if (!feito.ok) throw new Error(`não lançou o consumo: ${feito.falha.motivo}`);
}

// -----------------------------------------------------------------------------
// O extrato geral
// -----------------------------------------------------------------------------

describe("o extrato geral de todos os produtos", () => {
  it("junta produtos diferentes, do mais recente para o mais antigo", async () => {
    // Sem esta lista, responder "o que mexeu no empório ontem?" exigiria abrir
    // produto por produto — trinta cliques para uma pergunta só.
    const agua = await produto("Água", "4.00", 10);
    await produto("Kit Kat", "6.50", 10);

    await registrarMovimento({
      produtoId: agua,
      tipo: TipoMovimentoEstoque.PERDA,
      quantidade: 2,
      motivo: "venceu",
      usuarioId: operador,
    });

    const geral = await extratoGeral();
    const meus = geral.filter((linha) => linha.produtoNome.startsWith(ZZ));

    // 2 reposições + 1 perda.
    expect(meus).toHaveLength(3);
    expect(meus[0]!.produtoNome).toBe(`${ZZ} Água`);
    expect(meus[0]!.tipo).toBe("PERDA");
    expect(meus[0]!.motivo).toBe("venceu");

    // Do mais recente para o mais antigo, sem exceção.
    const datas = meus.map((linha) => linha.criadoEm.getTime());
    expect([...datas].sort((a, b) => b - a)).toEqual(datas);
  });

  it("diz de que produto é cada linha", async () => {
    // Sem o nome, a lista geral vira uma coluna de números sem dono: "+10",
    // "-2", "+50" não respondem nada.
    const id = await produto("Chocobiscuit", "7.00", 8);

    const linha = (await extratoGeral()).find((m) => m.produtoId === id);

    expect(linha?.produtoNome).toBe(`${ZZ} Chocobiscuit`);
    expect(linha?.quantidade).toBe(8);
  });

  it("é a MESMA informação do extrato de um produto, sem filtro", async () => {
    /*
     * ESTE É O TESTE QUE IMPORTA AQUI. Duas listas que mostram o mesmo
     * movimento precisam mostrá-lo igual: duas fontes de verdade para o mesmo
     * número são o começo de dois números que discordam na mesma tela — a
     * doença que este projeto já teve várias vezes.
     */
    const id = await produto("Suco", "8.00", 12);

    await registrarMovimento({
      produtoId: id,
      tipo: TipoMovimentoEstoque.PERDA,
      quantidade: 3,
      motivo: "caiu",
      usuarioId: operador,
    });

    const doProduto = await extratoDoProduto(id);
    const doGeral = (await extratoGeral(300)).filter((m) => m.produtoId === id);

    expect(doGeral).toHaveLength(doProduto.length);

    for (let i = 0; i < doProduto.length; i += 1) {
      const aqui = doGeral[i]!;
      const la = doProduto[i]!;

      expect(aqui.id).toBe(la.id);
      expect(aqui.tipo).toBe(la.tipo);
      expect(aqui.quantidade).toBe(la.quantidade);
      expect(aqui.motivo).toBe(la.motivo);
      expect(aqui.lancadoPor).toBe(la.lancadoPor);
      expect(aqui.criadoEm.getTime()).toBe(la.criadoEm.getTime());
    }
  });

  it("respeita o limite pedido", async () => {
    await produto("Barrinha", "12.00", 5);
    await produto("Café moído", "20.00", 5);
    await produto("Cerveja", "10.00", 5);

    expect(await extratoGeral(2)).toHaveLength(2);
  });
});

// -----------------------------------------------------------------------------
// O que mais vendeu
// -----------------------------------------------------------------------------

describe("o que o empório vendeu no mês", () => {
  it("agrupa por produto e ordena do que mais saiu para o que menos saiu", async () => {
    // Palavra do dono: "faz em ordem decrescente mesmo, do que mais vendeu até
    // o que menos vendeu". "Mais vendido" é UNIDADE, não valor — por isso a
    // ordem é por quantidade, e o caro em pouca quantidade não sobe na lista.
    const agua = await produto("Água", "4.00");
    const cerveja = await produto("Cerveja", "10.00");

    await consumir({ produtoId: agua, quantidade: 7 });
    await consumir({ produtoId: agua, quantidade: 5 });
    await consumir({ produtoId: cerveja, quantidade: 3 });

    const fatias = (await emporioPorProdutoNoMes(MES)).filter((f) =>
      f.produto.startsWith(ZZ),
    );

    expect(fatias.map((f) => f.produto)).toEqual([
      `${ZZ} Água`,
      `${ZZ} Cerveja`,
    ]);
    // Duas linhas da mesma água viram UMA fatia de 12.
    expect(fatias[0]!.quantidade).toBe(12);
    expect(fatias[0]!.centavos).toBe(4800);
    expect(fatias[1]!.quantidade).toBe(3);
    expect(fatias[1]!.centavos).toBe(3000);
  });

  it("soma em centavos: três de R$ 33,33 dão R$ 99,99", async () => {
    // Somar reais em ponto flutuante daria 99.99000000000001, e a diferença
    // de um centavo apareceria num mês de muitas linhas.
    const id = await produto("Kit caro", "33.33");

    await consumir({ produtoId: id, quantidade: 1 });
    await consumir({ produtoId: id, quantidade: 1 });
    await consumir({ produtoId: id, quantidade: 1 });

    const fatia = (await emporioPorProdutoNoMes(MES)).find((f) =>
      f.produto.startsWith(ZZ),
    );

    expect(fatia?.centavos).toBe(9999);
  });

  it("separa o pago na hora do que vai na mensalidade", async () => {
    /*
     * SÓ O NA_HORA ENTROU NO CAIXA. O NA_MENSALIDADE vai no demonstrativo, e
     * somá-lo ao caixa seria cobrar duas vezes pela mesma barrinha. As duas
     * contam como VENDA, porque as duas são venda.
     */
    const id = await produto("Água", "4.00");

    await consumir({ produtoId: id, quantidade: 3 });
    await consumir({
      produtoId: id,
      quantidade: 2,
      momento: MomentoDoPagamento.NA_MENSALIDADE,
    });

    const fatia = (await emporioPorProdutoNoMes(MES)).find((f) =>
      f.produto.startsWith(ZZ),
    )!;

    expect(fatia.quantidade).toBe(5);
    expect(fatia.centavos).toBe(2000);
    expect(fatia.centavosNaHora).toBe(1200);
    expect(fatia.centavosNaMensalidade).toBe(800);
  });

  it("conta a cortesia na quantidade, valendo zero", async () => {
    // Os doze botões da máquina de café são de graça e existem porque a
    // máquina conta: o coworking precisa do consumo para repor leite, pó e
    // copo. Deixá-los de fora esconderia justamente o que eles existem para
    // mostrar.
    const id = await produto("Expresso cortesia", "0.00");

    await consumir({ produtoId: id, quantidade: 9 });

    const fatia = (await emporioPorProdutoNoMes(MES)).find((f) =>
      f.produto.startsWith(ZZ),
    )!;

    expect(fatia.quantidade).toBe(9);
    expect(fatia.centavos).toBe(0);
  });

  it("não conta consumo de outro mês", async () => {
    // Sem o recorte, o "mês" da tela mostraria a vida inteira do empório e o
    // número só cresceria — sem nunca dar erro.
    const id = await produto("Água", "4.00");

    await consumir({ produtoId: id, quantidade: 4, dia: DIA });
    await consumir({ produtoId: id, quantidade: 100, dia: DIA_VIZINHO });

    const fatia = (await emporioPorProdutoNoMes(MES)).find((f) =>
      f.produto.startsWith(ZZ),
    )!;

    expect(fatia.quantidade).toBe(4);
  });

  it("junta os dias do mês inteiro", async () => {
    const id = await produto("Água", "4.00");

    await consumir({ produtoId: id, quantidade: 2, dia: DIA });
    await consumir({ produtoId: id, quantidade: 6, dia: OUTRO_DIA });

    const fatia = (await emporioPorProdutoNoMes(MES)).find((f) =>
      f.produto.startsWith(ZZ),
    )!;

    expect(fatia.quantidade).toBe(8);
  });
});

// -----------------------------------------------------------------------------
// O painel: o detalhe por produto e o caixa não podem discordar
// -----------------------------------------------------------------------------

describe("o painel do financeiro", () => {
  it("mostra o detalhe por produto do mês", async () => {
    const agua = await produto("Água", "4.00");
    const kitkat = await produto("Kit Kat", "6.50");

    await consumir({ produtoId: agua, quantidade: 6 });
    await consumir({ produtoId: kitkat, quantidade: 2 });

    const feito = await montarPainelFinanceiro({ competencia: MES });

    expect(feito.ok).toBe(true);
    if (!feito.ok) return;

    const meus = feito.dados.emporioPorProduto.filter((f) =>
      f.produto.startsWith(ZZ),
    );

    expect(meus.map((f) => f.produto)).toEqual([
      `${ZZ} Água`,
      `${ZZ} Kit Kat`,
    ]);
  });

  it("o dinheiro do detalhe BATE com a fatia “Empório” do caixa", async () => {
    /*
     * O TESTE MAIS IMPORTANTE DO ARQUIVO.
     *
     * Os dois números chegam à mesma tela por caminhos diferentes: a fatia
     * "Empório" do caixa vem dos LANÇAMENTOS (uma linha por dia e por forma),
     * e o detalhe por produto vem dos CONSUMOS. Se discordassem, cada um
     * continuaria parecendo certo e ninguém descobriria olhando a tela — é a
     * doença da planilha da Toca, onde o total digitado dizia R$ 3.033 e as
     * linhas somavam R$ 3.023.
     *
     * A ponte é a linha do caixa nascer com `pagoEm` igual ao DIA DO CONSUMO:
     * é por isso que o mês de um bate com o mês do outro.
     */
    const agua = await produto("Água", "4.00");
    const cerveja = await produto("Cerveja", "10.00");

    await consumir({ produtoId: agua, quantidade: 6, dia: DIA });
    await consumir({ produtoId: cerveja, quantidade: 2, dia: DIA });
    await consumir({ produtoId: agua, quantidade: 3, dia: OUTRO_DIA });
    // Esta NÃO entra no caixa: vai no demonstrativo do mensalista.
    await consumir({
      produtoId: cerveja,
      quantidade: 5,
      dia: OUTRO_DIA,
      momento: MomentoDoPagamento.NA_MENSALIDADE,
    });

    await sincronizarEmporioDoDia(DIA);
    await sincronizarEmporioDoDia(OUTRO_DIA);

    const feito = await montarPainelFinanceiro({ competencia: MES });
    expect(feito.ok).toBe(true);
    if (!feito.ok) return;

    const noCaixa =
      feito.dados.entradasPorCategoria.find((f) => f.categoria === "Empório")
        ?.centavos ?? 0;

    const noDetalhe = feito.dados.emporioPorProduto.reduce(
      (soma, fatia) => soma + fatia.centavosNaHora,
      0,
    );

    // 6×4 + 2×10 + 3×4 = R$ 56,00, e os R$ 50,00 da mensalidade ficam fora.
    expect(noDetalhe).toBe(5600);
    expect(noCaixa).toBe(noDetalhe);

    const naMensalidade = feito.dados.emporioPorProduto.reduce(
      (soma, fatia) => soma + fatia.centavosNaMensalidade,
      0,
    );
    expect(naMensalidade).toBe(5000);
  });

  it("montar o painel não grava nada", async () => {
    // O painel é SÓ LEITURA. Sem esta prova, bastaria alguém acrescentar um
    // "marcar como atrasado" na montagem para a tela de leitura passar a
    // escrever, e ninguém notaria até um número mudar sozinho.
    const id = await produto("Água", "4.00");
    await consumir({ produtoId: id, quantidade: 6 });

    const antes = await bancoDeTeste.consumoDoEmporio.findMany({
      where: { produto: { nome: { startsWith: ZZ } } },
      orderBy: { id: "asc" },
    });
    const movimentosAntes = await bancoDeTeste.movimentoDeEstoque.count({
      where: { produto: { nome: { startsWith: ZZ } } },
    });

    await montarPainelFinanceiro({ competencia: MES });

    const depois = await bancoDeTeste.consumoDoEmporio.findMany({
      where: { produto: { nome: { startsWith: ZZ } } },
      orderBy: { id: "asc" },
    });

    expect(depois).toEqual(antes);
    expect(
      await bancoDeTeste.movimentoDeEstoque.count({
        where: { produto: { nome: { startsWith: ZZ } } },
      }),
    ).toBe(movimentosAntes);
  });
});
