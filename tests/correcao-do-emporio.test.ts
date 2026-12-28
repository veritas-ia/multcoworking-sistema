/**
 * CORRIGIR E APAGAR LANCAMENTO DO EMPORIO, e o LANCAMENTO AVULSO (28/12/2026).
 *
 * O QUE ESTES TESTES PROTEGEM: um consumo sao TRES coisas amarradas — ele, a
 * baixa no estoque e a linha do caixa do dia. Corrigir so uma nao da erro
 * nenhum: as tres telas continuam parecendo certas e discordam entre si.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as rotaConsumo from "@/app/api/admin/emporio/consumos/[id]/route";
import * as rotaConsumos from "@/app/api/admin/emporio/consumos/route";
import * as rotaMovimento from "@/app/api/admin/emporio/movimentos/[id]/route";
import {
  extratoGeral,
  lancarConsumo,
  registrarContagem,
  registrarMovimento,
  type DadosPedidosDoConsumo,
} from "@/lib/emporio";
import {
  editarConsumo,
  editarMovimento,
  excluirConsumo,
  lerConsumoParaCorrigir,
} from "@/lib/emporio-correcao";
import { assinarToken, COOKIE_ADMIN } from "@/lib/sessao-admin";

import { aquecerConexao, bancoDeTeste, idDoCliente } from "./apoio/banco";
import { pedidoGet, pedidoPatch, pedidoPost } from "./apoio/requisicao";

const ZZ = "ZZ Correcao";
const USUARIO = "zz.correcao";
const TELEFONES = ["+5511900009101", "+5511900009102"];
// Dias fixos no PASSADO: nenhum teste depende da hora em que a suite roda, e
// nenhum outro arquivo lanca consumo nestes dias.
const DIA = "2025-03-10";
const OUTRO_DIA = "2025-03-11";

let operador: { id: string; nome: string };
let maria: string;
let joao: string;
let kitkat: string;
let agua: string;
let cafe: string;
let pix: string;
let dinheiro: string;
let cookie: string;

const doDia = (dia: string) => ({ emporioDia: new Date(`${dia}T00:00:00.000Z`) });

async function limpar(): Promise<void> {
  const deTeste = { nome: { startsWith: ZZ } };
  await bancoDeTeste.lancamento.deleteMany({
    where: { OR: [doDia(DIA), doDia(OUTRO_DIA)] },
  });
  await bancoDeTeste.demonstrativo.deleteMany({
    where: { OR: [{ cliente: deTeste }, { empresa: deTeste }] },
  });
  await bancoDeTeste.consumoDoEmporio.deleteMany({ where: { produto: deTeste } });
  await bancoDeTeste.itemDaContagem.deleteMany({ where: { produto: deTeste } });
  await bancoDeTeste.contagemDeEstoque.deleteMany({ where: { itens: { none: {} } } });
  await bancoDeTeste.movimentoDeEstoque.deleteMany({ where: { produto: deTeste } });
  await bancoDeTeste.produto.deleteMany({ where: deTeste });
  await bancoDeTeste.cliente.deleteMany({ where: deTeste });
  await bancoDeTeste.empresa.deleteMany({ where: deTeste });
  await bancoDeTeste.acaoRegistrada.deleteMany({ where: { usuarioNome: ZZ } });
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: USUARIO } });
}

async function produto(nome: string, preco: string, controle: "ESTOQUE" | "CONTADOR") {
  const criado = await bancoDeTeste.produto.create({
    data: { nome: `${ZZ} ${nome}`, preco, controle, categoria: "COMIDA", ordem: 900 },
  });
  return criado.id;
}

beforeAll(aquecerConexao);

beforeEach(async () => {
  await limpar();
  const usuario = await bancoDeTeste.usuario.create({
    data: { nome: ZZ, usuario: USUARIO, senhaHash: "x", acessoFinanceiro: false },
  });
  operador = { id: usuario.id, nome: usuario.nome };
  cookie = `${COOKIE_ADMIN}=${await assinarToken(usuario.id)}`;
  maria = await idDoCliente(TELEFONES[0]!, `${ZZ} Maria`);
  joao = await idDoCliente(TELEFONES[1]!, `${ZZ} Joao`);
  kitkat = await produto("KitKat", "6.50", "ESTOQUE");
  agua = await produto("Agua", "4.00", "ESTOQUE");
  cafe = await produto("Cafe", "10.00", "CONTADOR");
  const formas = await bancoDeTeste.formaDePagamento.findMany();
  pix = formas.find((forma) => forma.nome === "Pix")!.id;
  dinheiro = formas.find((forma) => forma.nome === "Dinheiro")!.id;
});

afterEach(limpar);
afterAll(() => bancoDeTeste.$disconnect());

const base = (): DadosPedidosDoConsumo => ({
  clienteId: maria,
  produtoId: kitkat,
  quantidade: 3,
  dia: DIA,
  hora: "09:40",
  momento: "NA_HORA",
  formaPagamentoId: pix,
});

async function lancar(mudanca: Partial<DadosPedidosDoConsumo> = {}): Promise<string> {
  const feito = await lancarConsumo({ ...base(), ...mudanca, usuarioId: operador.id });
  if (!feito.ok) throw new Error(feito.falha.motivo);
  return feito.dados.id;
}

async function corrigir(id: string, mudanca: Partial<DadosPedidosDoConsumo>) {
  const feito = await editarConsumo(id, { ...base(), ...mudanca }, operador);
  if (!feito.ok) throw new Error(feito.falha.motivo);
  return feito.dados;
}

async function estoque(produtoId: string): Promise<number> {
  const soma = await bancoDeTeste.movimentoDeEstoque.aggregate({
    where: { produtoId },
    _sum: { quantidade: true },
  });
  return soma._sum.quantidade ?? 0;
}

/** O caixa do emporio num dia: { Pix: "19.50" }. */
async function caixa(dia: string): Promise<Record<string, string>> {
  const linhas = await bancoDeTeste.lancamento.findMany({
    where: doDia(dia),
    include: { formaPagamento: true },
  });
  return Object.fromEntries(
    linhas.map((linha) => [linha.formaPagamento?.nome ?? "sem", linha.valor.toFixed(2)]),
  );
}

const acoes = () => bancoDeTeste.acaoRegistrada.findMany({ where: { usuarioNome: ZZ } });

describe("lançamento avulso", () => {
  it("entra sem cliente, dá baixa e vai para o caixa", async () => {
    const id = await lancar({ clienteId: null });
    const linha = (await extratoGeral()).find((m) => m.consumoId === id);

    expect(linha?.motivo).toBe("Consumo avulso");
    expect(await estoque(kitkat)).toBe(-3);
    expect(await caixa(DIA)).toEqual({ Pix: "19.50" });
  });

  it("recusa avulso na mensalidade: não há de quem cobrar", async () => {
    const feito = await lancarConsumo({
      ...base(),
      clienteId: null,
      momento: "NA_MENSALIDADE",
    });
    expect(feito).toMatchObject({ ok: false, falha: { codigo: "AVULSO_NA_MENSALIDADE" } });
  });

  it("o BANCO também recusa", async () => {
    const id = await lancar({ clienteId: null });
    await expect(
      bancoDeTeste.consumoDoEmporio.update({
        where: { id },
        data: { momento: "NA_MENSALIDADE", formaPagamentoId: null },
      }),
    ).rejects.toThrow(/consumo_avulso_paga_na_hora/);
  });

  it("cliente AUSENTE no pedido não vira avulso calado", async () => {
    const sem = { ...base(), clienteId: undefined };
    const url = "/api/admin/emporio/consumos";
    expect((await rotaConsumos.POST(pedidoPost(url, sem, { cookie }))).status).toBe(400);
    const nulo = await rotaConsumos.POST(
      pedidoPost(url, { ...sem, clienteId: null }, { cookie }),
    );
    expect(nulo.status).toBe(201);
  });
});

describe("corrigir um consumo", () => {
  it("troca tudo de uma vez: cliente, produto, quantidade, estoque e caixa", async () => {
    const id = await lancar();
    const { consumo } = await corrigir(id, {
      clienteId: joao,
      produtoId: agua,
      quantidade: 2,
      hora: "15:10",
    });

    expect(consumo).toMatchObject({ clienteId: joao, hora: "15:10", valor: "8.00" });
    expect(await estoque(kitkat)).toBe(0);
    expect(await estoque(agua)).toBe(-2);
    expect(await caixa(DIA)).toEqual({ Pix: "8.00" });

    const linhas = (await extratoGeral()).filter((m) => m.consumoId === id);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.motivo).toBe(`Consumo de ${ZZ} Joao`);
  });

  it("corrigir a hora ou a quantidade MANTÉM o preço congelado", async () => {
    const id = await lancar();
    await bancoDeTeste.produto.update({ where: { id: kitkat }, data: { preco: "9.00" } });

    expect((await corrigir(id, { quantidade: 2 })).consumo.valor).toBe("13.00");
  });

  it("trocar o produto usa o preço de hoje do novo", async () => {
    const id = await lancar();
    await bancoDeTeste.produto.update({ where: { id: agua }, data: { preco: "5.00" } });

    expect((await corrigir(id, { produtoId: agua, quantidade: 1 })).consumo.valor).toBe("5.00");
  });

  it("mudar o DIA move o dinheiro, não o copia", async () => {
    await corrigir(await lancar(), { dia: OUTRO_DIA });

    expect(await caixa(DIA)).toEqual({});
    expect(await caixa(OUTRO_DIA)).toEqual({ Pix: "19.50" });
  });

  it("trocar a forma de pagamento não deixa a antiga no caixa", async () => {
    await corrigir(await lancar(), { formaPagamentoId: dinheiro });
    expect(await caixa(DIA)).toEqual({ Dinheiro: "19.50" });
  });

  it("tirar a forma, e pôr de volta, também não deixa sobra", async () => {
    const id = await lancar();
    await corrigir(id, { formaPagamentoId: null });
    expect(await caixa(DIA)).toEqual({ sem: "19.50" });
    await corrigir(id, {});
    expect(await caixa(DIA)).toEqual({ Pix: "19.50" });
  });

  it("passar para a mensalidade tira do caixa só a parte dele", async () => {
    await lancar({ quantidade: 1 });
    await corrigir(await lancar(), { momento: "NA_MENSALIDADE" });
    expect(await caixa(DIA)).toEqual({ Pix: "6.50" });
  });

  it("barrinha que era café perde a baixa; café que era barrinha ganha", async () => {
    const id = await lancar({ quantidade: 1 });
    await corrigir(id, { produtoId: cafe, quantidade: 1 });
    expect(await estoque(kitkat)).toBe(0);
    expect(await estoque(cafe)).toBe(0);
    await corrigir(id, { quantidade: 1 });
    expect(await estoque(kitkat)).toBe(-1);
  });

  it("virar avulso e deixar de ser avulso", async () => {
    const id = await lancar();
    expect((await corrigir(id, { clienteId: null })).consumo.clienteNome).toBeNull();
    expect((await corrigir(id, {})).consumo.clienteId).toBe(maria);
  });

  it("produto e cliente desligados DEPOIS não impedem corrigir a hora", async () => {
    const id = await lancar();
    await bancoDeTeste.produto.update({ where: { id: kitkat }, data: { ativo: false } });
    await bancoDeTeste.cliente.update({ where: { id: maria }, data: { ativo: false } });

    expect((await corrigir(id, { hora: "11:00" })).consumo.hora).toBe("11:00");
    // Mas trocar PARA um desligado continua recusado.
    const outro = await lancar({ produtoId: agua, clienteId: joao });
    const feito = await editarConsumo(outro, { ...base(), clienteId: joao }, operador);
    expect(feito.ok).toBe(false);
  });

  it("recusa a hora no futuro e não muda nada", async () => {
    const id = await lancar();
    const antes = await bancoDeTeste.consumoDoEmporio.findUnique({ where: { id } });
    const feito = await editarConsumo(id, { ...base(), dia: "2999-01-01" }, operador);

    expect(feito).toMatchObject({ ok: false, falha: { codigo: "DIA_NO_FUTURO" } });
    expect(await bancoDeTeste.consumoDoEmporio.findUnique({ where: { id } })).toEqual(antes);
  });

  it("consumo com estoque e SEM baixa ligada é recusado: cairia em dobro", async () => {
    const id = await lancar();
    await bancoDeTeste.movimentoDeEstoque.updateMany({
      where: { consumoId: id },
      data: { consumoId: null },
    });
    const feito = await editarConsumo(id, { ...base(), quantidade: 1 }, operador);
    expect(feito).toMatchObject({ ok: false, falha: { codigo: "SEM_BAIXA_LIGADA" } });
  });

  it("registra o antes e o depois — e salvar sem mudar não registra", async () => {
    const id = await lancar();
    await corrigir(id, {});
    expect(await acoes()).toHaveLength(0);
    await corrigir(id, { quantidade: 1 });
    expect(await acoes()).toMatchObject([
      {
        tipo: "CONSUMO_EDITADO",
        dados: { antes: { quantidade: 3 }, depois: { quantidade: 1 } },
      },
    ]);
  });
});

describe("os avisos antes de salvar", () => {
  const avisos = async (id: string) => {
    const lido = await lerConsumoParaCorrigir(id);
    if (!lido.ok) throw new Error(lido.falha.motivo);
    return lido.dados;
  };

  const documento = (dono: { clienteId: string } | { empresaId: string }) =>
    bancoDeTeste.demonstrativo.create({
      data: {
        ...dono,
        de: new Date("2025-03-01T00:00:00.000Z"),
        ate: new Date("2025-03-31T00:00:00.000Z"),
        itens: [],
        linhasExtras: [],
        horas: "0",
        enviadoEm: new Date(),
      },
    });

  it("avisa quando o documento ENVIADO é da pessoa, e só na mensalidade", async () => {
    const naHora = await lancar();
    const noMes = await lancar({ momento: "NA_MENSALIDADE" });
    expect((await avisos(noMes)).avisoDoDemonstrativo).toBeNull();
    await documento({ clienteId: maria });
    expect((await avisos(noMes)).avisoDoDemonstrativo).toMatch(/ENVIADO/);
    expect((await avisos(naHora)).avisoDoDemonstrativo).toBeNull();
  });

  it("avisa quando o documento enviado é da EMPRESA dela", async () => {
    const empresa = await bancoDeTeste.empresa.create({ data: { nome: `${ZZ} Toca` } });
    await bancoDeTeste.cliente.update({
      where: { id: maria },
      data: { empresaId: empresa.id },
    });
    const id = await lancar({ momento: "NA_MENSALIDADE" });
    await documento({ empresaId: empresa.id });
    expect((await avisos(id)).avisoDoDemonstrativo).toMatch(/ENVIADO/);
  });

  it("avisa quando a prateleira já foi contada depois", async () => {
    const id = await lancar();
    expect((await avisos(id)).avisoDaContagem).toBeNull();
    const contado = await registrarContagem({
      dia: DIA,
      itens: [{ produtoId: kitkat, quantidade: 5 }],
    });
    expect(contado.ok).toBe(true);
    expect((await avisos(id)).avisoDaContagem).toMatch(/conte a prateleira/);
  });
});

describe("apagar um consumo", () => {
  it("devolve ao estoque, tira do caixa e guarda a prova", async () => {
    const id = await lancar();
    const feito = await excluirConsumo(id, { motivo: "duplicado", usuario: operador });

    expect(feito).toEqual({ ok: true, dados: { avisoDoCaixa: null } });
    expect(await estoque(kitkat)).toBe(0);
    expect(await caixa(DIA)).toEqual({});
    expect(await acoes()).toMatchObject([
      { tipo: "CONSUMO_EXCLUIDO", motivo: "duplicado", dados: { valor: "19.50" } },
    ]);
  });

  it("apagar o duplicado deixa o outro inteiro no caixa", async () => {
    await lancar();
    await excluirConsumo(await lancar(), { motivo: "duplicado", usuario: operador });
    expect(await caixa(DIA)).toEqual({ Pix: "19.50" });
    expect(await estoque(kitkat)).toBe(-3);
  });

  it("sem motivo não apaga nada", async () => {
    const id = await lancar();
    const feito = await excluirConsumo(id, { motivo: "  ", usuario: operador });
    expect(feito).toMatchObject({ ok: false, falha: { codigo: "MOTIVO_OBRIGATORIO" } });
    expect(await estoque(kitkat)).toBe(-3);
  });
});

describe("corrigir reposição e perda", () => {
  async function repor(tipo: "REPOSICAO" | "PERDA", quantidade: number): Promise<string> {
    const feito = await registrarMovimento({ produtoId: agua, tipo, quantidade });
    if (!feito.ok) throw new Error(feito.falha.motivo);
    return feito.dados.id;
  }

  it("chegaram 12 e alguém digitou 21", async () => {
    const id = await repor("REPOSICAO", 21);
    const feito = await editarMovimento(id, { produtoId: agua, quantidade: 12 }, operador);
    expect(feito).toEqual({ ok: true, dados: { estoque: 12 } });
    expect(await acoes()).toMatchObject([{ tipo: "MOVIMENTO_EDITADO" }]);
  });

  it("a perda continua saindo do estoque", async () => {
    const id = await repor("PERDA", 2);
    await editarMovimento(id, { produtoId: agua, quantidade: 5 }, operador);
    expect(await estoque(agua)).toBe(-5);
  });

  it("trocar o produto acerta os dois estoques, mas café não aceita", async () => {
    const id = await repor("REPOSICAO", 4);
    const noCafe = await editarMovimento(id, { produtoId: cafe, quantidade: 4 }, operador);
    expect(noCafe).toMatchObject({ ok: false, falha: { codigo: "SEM_ESTOQUE" } });
    await editarMovimento(id, { produtoId: kitkat, quantidade: 4 }, operador);
    expect(await estoque(agua)).toBe(0);
    expect(await estoque(kitkat)).toBe(4);
  });

  it("a linha de consumo e a de ajuste não se corrigem por aqui", async () => {
    const consumoId = await lancar();
    const venda = await bancoDeTeste.movimentoDeEstoque.findUniqueOrThrow({
      where: { consumoId },
    });
    const ajuste = await bancoDeTeste.movimentoDeEstoque.create({
      data: { produtoId: agua, tipo: "AJUSTE", quantidade: 1, motivo: "contagem" },
    });
    const dados = { produtoId: agua, quantidade: 1 };

    expect(await editarMovimento(venda.id, dados, operador)).toMatchObject({
      falha: { codigo: "CORRIJA_PELO_CONSUMO" },
    });
    expect(await editarMovimento(ajuste.id, dados, operador)).toMatchObject({
      falha: { codigo: "CORRIJA_CONTANDO" },
    });
  });
});

describe("as rotas", () => {
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  it("sem login não lê, não corrige e não apaga", async () => {
    const id = await lancar();
    const url = `/api/admin/emporio/consumos/${id}`;
    const respostas = await Promise.all([
      rotaConsumo.GET(pedidoGet(url), params(id)),
      rotaConsumo.PATCH(pedidoPatch(url, base()), params(id)),
      rotaConsumo.DELETE(pedidoPost(url, { motivo: "x" }), params(id)),
      rotaMovimento.PATCH(pedidoPatch(url, { produtoId: agua, quantidade: 1 }), params(id)),
    ]);
    expect(respostas.map((resposta) => resposta.status)).toEqual([401, 401, 401, 401]);
    expect(await estoque(kitkat)).toBe(-3);
  });

  it("a recepção, sem acesso ao Financeiro, corrige e apaga", async () => {
    const id = await lancar();
    const url = `/api/admin/emporio/consumos/${id}`;
    const lido = await rotaConsumo.GET(pedidoGet(url, {}, { cookie }), params(id));
    expect((await lido.json()).consumo).toMatchObject({ formaPagamentoId: pix });

    const corrigido = await rotaConsumo.PATCH(
      pedidoPatch(url, { ...base(), quantidade: 1 }, { cookie }),
      params(id),
    );
    expect(corrigido.status).toBe(200);
    const apagado = await rotaConsumo.DELETE(
      pedidoPost(url, { motivo: "engano" }, { cookie }),
      params(id),
    );
    expect(apagado.status).toBe(200);
    expect(await estoque(kitkat)).toBe(0);
  });
});
