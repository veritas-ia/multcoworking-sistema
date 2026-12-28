/**
 * OS TELEFONES NO CARTAO DO CLIENTE (28/12/2026).
 *
 * O telefone do cadastro e a identidade da pessoa: mexido errado, as proximas
 * reservas caem na conta de outra e ninguem desconfia.
 */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";

import { POST } from "@/app/api/admin/cadastro-clientes/[id]/telefones/route";
import {
  acrescentarTelefone,
  corrigirTelefone,
  tirarTelefone,
} from "@/lib/telefones-do-cliente";

import { aquecerConexao, bancoDeTeste, idDaProfissao, idDoCliente } from "./apoio/banco";
import { pedidoPost } from "./apoio/requisicao";

const ERRADO = "+5511900009201";
const CERTO = "+5511900009202";
const DO_OUTRO = "+5511900009203";
const BALCAO = "+5511900009204";
const TODOS = [ERRADO, CERTO, DO_OUTRO, BALCAO];

let clienteId: string;
let salaId: string;

async function limpar(): Promise<void> {
  await bancoDeTeste.reserva.deleteMany({ where: { telefone: { in: TODOS } } });
  await bancoDeTeste.cliente.deleteMany({ where: { nome: { startsWith: "ZZ Fone" } } });
  await bancoDeTeste.telefoneDeBalcao.deleteMany({ where: { telefone: BALCAO } });
}

beforeAll(async () => {
  await aquecerConexao();
  salaId = (await bancoDeTeste.sala.findFirstOrThrow({ orderBy: { ordem: "asc" } })).id;
});

beforeEach(async () => {
  await limpar();
  clienteId = await idDoCliente(ERRADO, "ZZ Fone Maria");
  await idDoCliente(DO_OUTRO, "ZZ Fone Joao");
  await bancoDeTeste.telefoneDeBalcao.create({
    data: { telefone: BALCAO, motivo: "teste" },
  });
});

afterEach(limpar);
afterAll(() => bancoDeTeste.$disconnect());

const numeros = async () =>
  (
    await bancoDeTeste.telefoneDoCliente.findMany({
      where: { clienteId },
      orderBy: { telefone: "asc" },
    })
  ).map((ligado) => ligado.telefone);

async function reservar(dias: number, status: "CONFIRMADA" | "CANCELADA" | "CONCLUIDA") {
  const inicio = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  inicio.setUTCHours(13, 0, 0, 0);
  return bancoDeTeste.reserva.create({
    data: {
      salaId,
      clienteId,
      telefone: ERRADO,
      nomeCliente: "ZZ Fone Maria",
      inicio,
      fim: new Date(inicio.getTime() + 60 * 60 * 1000),
      duracaoMinutos: 60,
      valor: "40.00",
      status,
      canceladoEm: status === "CANCELADA" ? new Date() : null,
      origem: "ADMIN",
      profissaoId: await idDaProfissao("MARKETING"),
    },
  });
}

it("corrigir muda o cadastro e as reservas FUTURAS, nunca as passadas", async () => {
  const passada = await reservar(-900, "CONCLUIDA");
  const futura = await reservar(900, "CONFIRMADA");
  const cancelada = await reservar(901, "CANCELADA");

  const feito = await corrigirTelefone(clienteId, "(11) 90000-9201", "(11) 90000-9202");

  expect(feito).toEqual({ ok: true, dados: { reservasFuturas: 1 } });
  expect(await numeros()).toEqual([CERTO]);
  const ler = (id: string) => bancoDeTeste.reserva.findUniqueOrThrow({ where: { id } });
  expect(await ler(passada.id)).toEqual(passada);
  expect(await ler(cancelada.id)).toEqual(cancelada);
  expect(await ler(futura.id)).toMatchObject({ telefone: CERTO, inicio: futura.inicio });
});

it("número de OUTRO cadastro é recusado, dizendo de quem é", async () => {
  for (const feito of [
    await corrigirTelefone(clienteId, ERRADO, DO_OUTRO),
    await acrescentarTelefone(clienteId, DO_OUTRO),
  ]) {
    expect(feito).toMatchObject({
      ok: false,
      falha: { codigo: "TELEFONE_DE_OUTRO", motivo: expect.stringContaining("ZZ Fone Joao") },
    });
  }
  expect(await numeros()).toEqual([ERRADO]);
});

it("telefone do balcão e número torto são recusados", async () => {
  expect(await acrescentarTelefone(clienteId, BALCAO)).toMatchObject({
    falha: { codigo: "TELEFONE_DE_BALCAO" },
  });
  expect(await corrigirTelefone(clienteId, ERRADO, "1234")).toMatchObject({
    falha: { codigo: "TELEFONE_INVALIDO" },
  });
});

it("acrescenta, tira, e não deixa tirar o único", async () => {
  await acrescentarTelefone(clienteId, CERTO);
  expect(await numeros()).toEqual([ERRADO, CERTO]);
  expect((await tirarTelefone(clienteId, ERRADO)).ok).toBe(true);
  expect(await numeros()).toEqual([CERTO]);
  expect(await tirarTelefone(clienteId, CERTO)).toMatchObject({
    falha: { codigo: "UNICO_TELEFONE" },
  });
});

it("não mexe no telefone de outro cadastro pelo id errado", async () => {
  expect((await corrigirTelefone(clienteId, DO_OUTRO, CERTO)).ok).toBe(false);
  expect((await tirarTelefone(clienteId, DO_OUTRO)).ok).toBe(false);
});

it("a rota exige login", async () => {
  const resposta = await POST(
    pedidoPost("/x", { acao: "tirar", telefone: ERRADO }),
    { params: Promise.resolve({ id: clienteId }) },
  );
  expect(resposta.status).toBe(401);
});
