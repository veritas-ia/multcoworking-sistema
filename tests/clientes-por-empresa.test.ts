/**
 * A TELA DE CLIENTES AGRUPADA POR EMPRESA (16/12/2026).
 *
 * POR QUE ISTO EXISTE
 *
 * Pedido do dono do coworking: *"seria muito mais interessante, nessa parte de
 * clientes, mostrar as empresas cadastradas ja no sistema. Ao clicar na empresa
 * dentro disso, abra uma aba com todos os numeros, cada um inserido nessa
 * empresa, com botao de adicionar novo numero... a gente tem que pensar junto
 * comigo numa alternativa melhor que fique menos confuso, porque as atendentes
 * estao ficando muito confusas com isso."*
 *
 * O QUE ESTES TESTES PROTEGEM
 *
 *  1. A LISTA QUE AGRUPA NAO LEVA A FICHA DA EMPRESA JUNTO. A ficha tem o CPF e
 *     o RG de quem assina o contrato, e esta tela so precisa do nome. Documento
 *     nao deve viajar para onde ninguem vai usa-lo;
 *  2. A EMPRESA DESLIGADA APARECE NO AGRUPAMENTO. Sem ela, quem trabalha numa
 *     empresa que saiu do coworking cairia em "sem empresa", e a equipe poria a
 *     pessoa noutra empresa achando que ela nao tinha nenhuma — as horas
 *     passadas dela iriam para a fatura errada, caladas;
 *  3. A EMPRESA SEM NINGUEM CONTINUA NA LISTA: e dentro dela que fica o botao de
 *     acrescentar a primeira pessoa;
 *  4. A BUSCA ACHA PELO NOME E PELO TELEFONE EM QUALQUER FORMATO, e diz em que
 *     empresa a pessoa ja esta — vincular alguem por cima mudaria a fatura dela
 *     de dono sem ninguem perceber;
 *  5. VINCULAR NAO ENCOSTA EM RESERVA NENHUMA — a linha inteira e comparada
 *     antes e depois. O vinculo e lido na hora de montar o documento.
 *
 * Precisa do banco no ar e com o seed carregado.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { GET as getCadastro } from "@/app/api/admin/cadastro-clientes/route";
import {
  agruparPorEmpresa,
  semEmpresa,
} from "@/components/admin/configuracoes/clientes-agrupados";
import type { ClienteDoPainel } from "@/components/admin/configuracoes/api";
import { procurarClientesCadastrados } from "@/lib/clientes";
import { definirEmpresaDoCliente, listarClientes } from "@/lib/clientes-painel";
import { criarEmpresa, editarEmpresa, empresasParaAgrupar } from "@/lib/empresas";
import { assinarToken, COOKIE_ADMIN } from "@/lib/sessao-admin";
import { instanteDe } from "@/lib/tempo";

import { aquecerConexao, bancoDeTeste, idDaProfissao, idDoCliente } from "./apoio/banco";
import { pedidoGet } from "./apoio/requisicao";

const PREFIXO = "ZZ Grupo";
const USUARIO = "zz.grupo";
const TELEFONE = "+5511900008401";
const OUTRO_TELEFONE = "+5511900008402";

let salaId: string;
let cookie: string;

beforeAll(async () => {
  await aquecerConexao();
  const sala = await bancoDeTeste.sala.findFirstOrThrow({
    orderBy: { ordem: "asc" },
    select: { id: true },
  });
  salaId = sala.id;
});

async function limpar(): Promise<void> {
  await bancoDeTeste.reserva.deleteMany({
    where: { telefone: { in: [TELEFONE, OUTRO_TELEFONE] } },
  });
  await bancoDeTeste.telefoneDoCliente.deleteMany({
    where: { telefone: { in: [TELEFONE, OUTRO_TELEFONE] } },
  });
  await bancoDeTeste.cliente.updateMany({
    where: { empresa: { nome: { startsWith: PREFIXO } } },
    data: { empresaId: null },
  });
  await bancoDeTeste.contratoMensal.deleteMany({
    where: { empresa: { nome: { startsWith: PREFIXO } } },
  });
  await bancoDeTeste.empresa.deleteMany({ where: { nome: { startsWith: PREFIXO } } });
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
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: { startsWith: USUARIO } } });
}

beforeEach(async () => {
  await limpar();

  const admin = await bancoDeTeste.usuario.create({
    data: { nome: "ZZ Recepção", usuario: `${USUARIO}.1`, senhaHash: "x" },
    select: { id: true },
  });

  cookie = `${COOKIE_ADMIN}=${await assinarToken(admin.id)}`;
});

afterEach(limpar);

afterAll(async () => {
  await limpar();
  await bancoDeTeste.$disconnect();
});

async function umaEmpresa(nome: string): Promise<string> {
  const feita = await criarEmpresa(nome);
  if (!feita.ok) throw new Error(`não criou: ${feita.falha.motivo}`);
  return feita.dados.id;
}

/** Uma pessoa com uma reserva, para ela aparecer na lista e na busca. */
async function umaPessoa(telefone: string, nome: string): Promise<string> {
  const clienteId = await idDoCliente(telefone, nome);

  await bancoDeTeste.reserva.create({
    data: {
      salaId,
      nomeCliente: nome,
      telefone,
      clienteId,
      inicio: instanteDe("2026-03-05", telefone === TELEFONE ? "10:00" : "14:00"),
      fim: instanteDe("2026-03-05", telefone === TELEFONE ? "11:00" : "15:00"),
      duracaoMinutos: 60,
      valor: "40.00",
      origem: "ADMIN",
      profissaoId: await idDaProfissao("OUTROS"),
    },
  });

  return clienteId;
}

// -----------------------------------------------------------------------------

describe("a lista de empresas para agrupar", () => {
  it("não leva a ficha cadastral junto", async () => {
    const id = await umaEmpresa(`${PREFIXO} Alvitre`);

    await editarEmpresa(id, {
      nome: `${PREFIXO} Alvitre`,
      ficha: { cnpj: "62540019000188", representanteCpf: "52998224725" },
    });

    const lista = await empresasParaAgrupar();
    const nossa = lista.find((empresa) => empresa.id === id);

    expect(nossa).toBeDefined();
    // Os campos são exatamente estes três, e nenhum documento entre eles.
    expect(Object.keys(nossa!).sort()).toEqual(["ativa", "id", "nome"]);
    expect(JSON.stringify(lista)).not.toContain("52998224725");
    expect(JSON.stringify(lista)).not.toContain("62540019000188");
  });

  it("traz também a empresa desligada", async () => {
    const id = await umaEmpresa(`${PREFIXO} Saiu`);

    await editarEmpresa(id, { ativa: false });

    const lista = await empresasParaAgrupar();
    const nossa = lista.find((empresa) => empresa.id === id);

    expect(nossa?.ativa).toBe(false);
  });
});

describe("o agrupamento", () => {
  it("devolve a empresa de cada pessoa, inclusive a desligada", async () => {
    const empresaId = await umaEmpresa(`${PREFIXO} Toca`);
    const clienteId = await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    const vinculado = await definirEmpresaDoCliente(clienteId, empresaId);
    expect(vinculado.ok).toBe(true);

    const antes = (await listarClientes()).find((c) => c.id === clienteId);
    expect(antes?.empresa).toEqual({ id: empresaId, nome: `${PREFIXO} Toca`, ativa: true });

    // A empresa sai do coworking: o vínculo continua, e a tela precisa saber.
    await editarEmpresa(empresaId, { ativa: false });

    const depois = (await listarClientes()).find((c) => c.id === clienteId);
    expect(depois?.empresa).toEqual({
      id: empresaId,
      nome: `${PREFIXO} Toca`,
      ativa: false,
    });
  });

  it("quem não tem empresa vem com empresa nula", async () => {
    const clienteId = await umaPessoa(TELEFONE, "ZZ Grupo Avulso");

    const naLista = (await listarClientes()).find((c) => c.id === clienteId);

    expect(naLista?.empresa).toBeNull();
  });

  it("a rota devolve clientes, sugestões e empresas de uma vez só", async () => {
    const empresaId = await umaEmpresa(`${PREFIXO} Vazia`);

    const resposta = await getCadastro(pedidoGet("/api/admin/cadastro-clientes", {}, { cookie }));
    const corpo = (await resposta.json()) as {
      clientes: unknown[];
      sugestoes: unknown[];
      empresas: { id: string }[];
    };

    expect(resposta.status).toBe(200);
    // A empresa SEM NINGUÉM vem na lista: é dentro dela que fica o botão de
    // acrescentar a primeira pessoa.
    expect(corpo.empresas.some((empresa) => empresa.id === empresaId)).toBe(true);
    expect(Array.isArray(corpo.clientes)).toBe(true);
    expect(Array.isArray(corpo.sugestoes)).toBe(true);
  });

  it("a rota recusa sem login", async () => {
    const resposta = await getCadastro(pedidoGet("/api/admin/cadastro-clientes"));

    expect(resposta.status).toBe(401);
  });
});

/** Um cliente de mentira, só com o que o agrupamento olha. */
function pessoa(nome: string, empresa: ClienteDoPainel["empresa"]): ClienteDoPainel {
  return {
    id: nome,
    nome,
    ativo: true,
    telefones: [],
    nomesNasReservas: [],
    reservas: 0,
    horas: 0,
    ultimaReserva: null,
    empresa,
    ficha: null,
    anexos: [],
  };
}

describe("as regras de agrupar da tela", () => {
  const toca = { id: "toca", nome: "Toca", ativa: true };
  const saiu = { id: "saiu", nome: "Saiu", ativa: false };

  const matheus = pessoa("Matheus", toca);
  const vinicius = pessoa("Vinícius", toca);
  const antigo = pessoa("Antigo", { ...saiu });
  const avulso = pessoa("Avulso", null);

  const todos = [matheus, vinicius, antigo, avulso];

  it("põe cada pessoa na empresa dela e deixa a empresa vazia na lista", () => {
    const grupos = agruparPorEmpresa(todos, [
      toca,
      saiu,
      { id: "vazia", nome: "Vazia", ativa: true },
    ]);

    expect(grupos.map((g) => g.empresa.id)).toEqual(["toca", "saiu", "vazia"]);
    expect(grupos[0]!.pessoas.map((p) => p.nome)).toEqual(["Matheus", "Vinícius"]);
    expect(grupos[1]!.pessoas.map((p) => p.nome)).toEqual(["Antigo"]);
    // A empresa SEM NINGUÉM continua: é dentro dela que fica o botão de
    // acrescentar a primeira pessoa.
    expect(grupos[2]!.pessoas).toEqual([]);
  });

  it('"sem empresa" não inclui quem está numa empresa desligada', () => {
    // O vínculo continua existindo. Tratá-lo como "sem empresa" faria a equipe
    // pôr a pessoa noutra empresa achando que ela não tinha nenhuma, e as horas
    // passadas dela iriam para a fatura errada.
    expect(semEmpresa(todos).map((p) => p.nome)).toEqual(["Avulso"]);
  });
});

describe("a busca que põe alguém numa empresa", () => {
  it("acha pelo nome e pelo telefone em qualquer formato", async () => {
    await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    const porNome = await procurarClientesCadastrados("ZZ Grupo Matheus");
    const porNumeroSolto = await procurarClientesCadastrados("90000840");
    const porNumeroBonito = await procurarClientesCadastrados("(11) 90000-8401");
    const porInternacional = await procurarClientesCadastrados(TELEFONE);

    for (const achados of [porNome, porNumeroSolto, porNumeroBonito, porInternacional]) {
      expect(achados.some((quem) => quem.telefones.includes(TELEFONE))).toBe(true);
    }
  });

  it("diz em que empresa a pessoa já está", async () => {
    const empresaId = await umaEmpresa(`${PREFIXO} Toca`);
    const clienteId = await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    await definirEmpresaDoCliente(clienteId, empresaId);

    const achados = await procurarClientesCadastrados("ZZ Grupo Matheus");
    const nosso = achados.find((quem) => quem.id === clienteId);

    // Sem isto, a equipe mudaria alguém de empresa sem perceber, e as horas
    // passadas dela iriam para a fatura errada.
    expect(nosso?.empresa).toEqual({ id: empresaId, nome: `${PREFIXO} Toca` });
  });

  it("não acha com menos de dois caracteres", async () => {
    await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    expect(await procurarClientesCadastrados("Z")).toEqual([]);
  });
});

describe("vincular", () => {
  it("não encosta na reserva — a linha inteira fica igual", async () => {
    const empresaId = await umaEmpresa(`${PREFIXO} Toca`);
    const clienteId = await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    const reserva = await bancoDeTeste.reserva.findFirstOrThrow({
      where: { clienteId },
    });

    await definirEmpresaDoCliente(clienteId, empresaId);
    const noMeio = await bancoDeTeste.reserva.findUniqueOrThrow({ where: { id: reserva.id } });
    expect(noMeio).toEqual(reserva);

    await definirEmpresaDoCliente(clienteId, null);
    const noFim = await bancoDeTeste.reserva.findUniqueOrThrow({ where: { id: reserva.id } });
    expect(noFim).toEqual(reserva);
  });

  it("recusa empresa desligada", async () => {
    const empresaId = await umaEmpresa(`${PREFIXO} Saiu`);
    const clienteId = await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    await editarEmpresa(empresaId, { ativa: false });

    const feito = await definirEmpresaDoCliente(clienteId, empresaId);

    expect(feito.ok).toBe(false);
    if (!feito.ok) expect(feito.falha.codigo).toBe("EMPRESA_DESLIGADA");

    const naLista = (await listarClientes()).find((c) => c.id === clienteId);
    expect(naLista?.empresa).toBeNull();
  });

  it("tira a pessoa da empresa sem apagar nada", async () => {
    const empresaId = await umaEmpresa(`${PREFIXO} Toca`);
    const clienteId = await umaPessoa(TELEFONE, "ZZ Grupo Matheus");

    await definirEmpresaDoCliente(clienteId, empresaId);
    await definirEmpresaDoCliente(clienteId, null);

    const naLista = (await listarClientes()).find((c) => c.id === clienteId);

    expect(naLista?.empresa).toBeNull();
    expect(naLista?.reservas).toBe(1);
    expect(naLista?.horas).toBe(1);
  });
});
