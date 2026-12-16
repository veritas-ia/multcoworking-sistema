/**
 * A FICHA CADASTRAL DA EMPRESA (16/12/2026).
 *
 * POR QUE ISTO EXISTE
 *
 * Pedido do dono: o cadastro de empresa so tinha NOME, e a equipe preenchia a
 * mao um formulario de papel com razao social, CNPJ, endereco, quem assina o
 * contrato e os contatos. Palavra dele sobre os dois botoes que havia:
 * *"cara, esta muito simples. Tem que ter o botao de editar, que, ao editar, eu
 * consigo mudar o nome, de renomear de fato, e conseguir colocar outras
 * informacoes da empresa."*
 *
 * O QUE ESTES TESTES PROTEGEM
 *
 *  1. A FICHA NAO VAZA NA ROTA PUBLICA. E a razao de ela ser tabela separada:
 *     um `findMany()` do Prisma sem `select` traz todas as colunas escalares,
 *     mas NENHUMA relacao. Se a ficha morasse em "empresas", bastaria um
 *     descuido futuro para CPF e RG sairem na lista de mensalistas do site;
 *  2. O CNPJ ERRADO DE UM DIGITO E RECUSADO, e nada e gravado. Um documento
 *     errado nao da erro em lugar nenhum: vai para o contrato e para a nota
 *     fiscal, e quem descobre e a contabilidade meses depois;
 *  3. O NOME E A FICHA SAO GRAVADOS NA MESMA TRANSACAO. Em dois pedidos, um
 *     nome repetido recusado depois da ficha gravada deixaria metade salva;
 *  4. VAZIO APAGA, AUSENTE FICA. Sem apagar, um CNPJ digitado errado ficaria
 *     gravado para sempre;
 *  5. SALVAR A FICHA NAO ENCOSTA EM RESERVA NENHUMA — a linha inteira e
 *     comparada antes e depois;
 *  6. O VALOR DA MENSALIDADE so vai para quem tem acesso ao Financeiro. Esta
 *     tela e Configuracoes, aberta a quem nao ve o Financeiro.
 *
 * Precisa do banco no ar e com o seed carregado.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { GET as getEmpresas } from "@/app/api/admin/empresas/route";
import {
  criarEmpresa,
  editarEmpresa,
  listarEmpresas,
  listarEmpresasParaEscolher,
} from "@/lib/empresas";
import { assinarToken, COOKIE_ADMIN } from "@/lib/sessao-admin";
import { instanteDe } from "@/lib/tempo";

import { aquecerConexao, bancoDeTeste, idDaProfissao, idDoCliente } from "./apoio/banco";
import { pedidoGet } from "./apoio/requisicao";

const PREFIXO = "ZZ Ficha";
const USUARIO = "zz.ficha";
const TELEFONE = "+5511900008201";

/** O CNPJ da Alvitre, da ficha que o dono fotografou. */
const CNPJ = "62540019000188";
/** O mesmo, com a pontuação como a tela escreve. */
const CNPJ_BONITO = "62.540.019/0001-88";

let salaId: string;
let chefeId: string;
let recepcaoId: string;

beforeAll(async () => {
  await aquecerConexao();
  const sala = await bancoDeTeste.sala.findFirstOrThrow({
    orderBy: { ordem: "asc" },
    select: { id: true },
  });
  salaId = sala.id;
});

async function limpar(): Promise<void> {
  /*
   * A ORDEM IMPORTA: a reserva aponta para a empresa com ON DELETE RESTRICT,
   * então a empresa só sai depois das reservas dela. A FICHA sai sozinha, por
   * CASCADE — ela é a própria empresa escrita, e não histórico à parte.
   */
  await bancoDeTeste.reserva.deleteMany({
    where: { telefone: TELEFONE },
  });
  /*
   * O CONTRATO TAMBÉM SEGURA A EMPRESA (ON DELETE RESTRICT), e é de propósito:
   * apagar uma empresa com contrato tiraria a mensalidade do caixa em silêncio.
   * No teste, ele sai antes. As cobranças já geradas ficam de pé como manuais —
   * a chave delas é SET NULL.
   */
  await bancoDeTeste.contratoMensal.deleteMany({
    where: { empresa: { nome: { startsWith: PREFIXO } } },
  });
  await bancoDeTeste.empresa.deleteMany({ where: { nome: { startsWith: PREFIXO } } });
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
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: { startsWith: USUARIO } } });
}

beforeEach(async () => {
  await limpar();

  const chefe = await bancoDeTeste.usuario.create({
    data: { nome: "ZZ Chefe", usuario: `${USUARIO}.chefe`, senhaHash: "x", acessoFinanceiro: true },
    select: { id: true },
  });
  const recepcao = await bancoDeTeste.usuario.create({
    data: { nome: "ZZ Recepção", usuario: `${USUARIO}.recepcao`, senhaHash: "x", acessoFinanceiro: false },
    select: { id: true },
  });

  chefeId = chefe.id;
  recepcaoId = recepcao.id;
});

afterEach(limpar);

afterAll(async () => {
  await limpar();
  await bancoDeTeste.$disconnect();
});

/** Cria uma empresa e devolve o id. */
async function umaEmpresa(nome = `${PREFIXO} Alvitre`): Promise<string> {
  const feita = await criarEmpresa(nome);

  if (!feita.ok) throw new Error(`não criou: ${feita.falha.motivo}`);

  return feita.dados.id;
}

/** Uma reserva daquela empresa, para provar que salvar não a toca. */
async function umaReserva(empresaId: string): Promise<string> {
  const criada = await bancoDeTeste.reserva.create({
    data: {
      salaId,
      nomeCliente: "ZZ Ficha Cliente",
      telefone: TELEFONE,
      clienteId: await idDoCliente(TELEFONE, "ZZ Ficha Cliente"),
      inicio: instanteDe("2026-03-05", "10:00"),
      fim: instanteDe("2026-03-05", "11:00"),
      duracaoMinutos: 60,
      valor: "40.00",
      origem: "ADMIN",
      profissaoId: await idDaProfissao("OUTROS"),
      empresaId,
    },
    select: { id: true },
  });

  return criada.id;
}

// -----------------------------------------------------------------------------

describe("a ficha cadastral", () => {
  it("nasce nula e só existe depois que a equipe salva", async () => {
    // Criar uma ficha vazia junto com a empresa encheria a tabela de linhas sem
    // nada dentro, e a tela não saberia distinguir "ainda não preencheram" de
    // "preencheram e apagaram".
    const id = await umaEmpresa();

    expect((await listarEmpresas()).find((e) => e.id === id)?.ficha).toBeNull();

    const salva = await editarEmpresa(id, { ficha: { razaoSocial: "Alvitre Ltda" } });

    expect(salva.ok).toBe(true);
    if (!salva.ok) return;
    expect(salva.dados.ficha?.razaoSocial).toBe("Alvitre Ltda");
  });

  it("guarda o CNPJ só com os dígitos, venha com pontuação ou sem", async () => {
    /*
     * Guardando a pontuação, "62.540.019/0001-88" e "62540019000188" seriam dois
     * CNPJ diferentes para o banco, e a mesma empresa apareceria com documentos
     * que não batem — sem ninguém perceber.
     */
    const id = await umaEmpresa();

    const comPontos = await editarEmpresa(id, { ficha: { cnpj: CNPJ_BONITO } });
    expect(comPontos.ok && comPontos.dados.ficha?.cnpj).toBe(CNPJ);

    const semPontos = await editarEmpresa(id, { ficha: { cnpj: CNPJ } });
    expect(semPontos.ok && semPontos.dados.ficha?.cnpj).toBe(CNPJ);
  });

  it("recusa o CNPJ errado de um dígito, e NADA fica gravado", async () => {
    const id = await umaEmpresa();
    await editarEmpresa(id, { ficha: { cnpj: CNPJ, razaoSocial: "Alvitre Ltda" } });

    const recusa = await editarEmpresa(id, {
      ficha: { cnpj: "62.540.019/0001-89", razaoSocial: "Nome Novo" },
    });

    expect(recusa.ok).toBe(false);
    if (recusa.ok) return;
    expect(recusa.falha.motivo).toContain("CNPJ");

    // A RECUSA NÃO PODE TER GRAVADO METADE: o nome novo também não entrou.
    const depois = (await listarEmpresas()).find((e) => e.id === id);
    expect(depois?.ficha?.cnpj).toBe(CNPJ);
    expect(depois?.ficha?.razaoSocial).toBe("Alvitre Ltda");
  });

  it("recusa CPF e CEP tortos", async () => {
    const id = await umaEmpresa();

    expect((await editarEmpresa(id, { ficha: { representanteCpf: "111.111.111-11" } })).ok).toBe(
      false,
    );
    expect((await editarEmpresa(id, { ficha: { cep: "1701" } })).ok).toBe(false);
    expect((await editarEmpresa(id, { ficha: { email: "sem-arroba" } })).ok).toBe(false);

    // Nada disso gravou ficha nenhuma.
    expect((await listarEmpresas()).find((e) => e.id === id)?.ficha).toBeNull();
  });

  it("aceita telefone fixo de 8 dígitos, que o telefone de identidade recusaria", async () => {
    // O "TELEFONE FIXO" da ficha é um recado escrito no papel, não a identidade
    // que recebe confirmação e lembrete. Validá-lo como identidade o recusaria,
    // e a equipe não teria onde escrever o número do formulário.
    const id = await umaEmpresa();

    const salva = await editarEmpresa(id, { ficha: { telefoneFixo: "(14) 3223-4567" } });

    expect(salva.ok && salva.dados.ficha?.telefoneFixo).toBe("1432234567");
  });

  it("campo VAZIO apaga e campo AUSENTE fica como está", async () => {
    /*
     * Sem apagar, um CNPJ digitado errado ficaria gravado para sempre. E sem o
     * "ausente fica", salvar o contato limparia a razão social que a tela não
     * mandou.
     */
    const id = await umaEmpresa();
    await editarEmpresa(id, {
      ficha: { cnpj: CNPJ, razaoSocial: "Alvitre Ltda", cidade: "Bauru" },
    });

    const depois = await editarEmpresa(id, { ficha: { cnpj: "" } });

    expect(depois.ok).toBe(true);
    if (!depois.ok) return;
    expect(depois.dados.ficha?.cnpj).toBeNull();
    expect(depois.dados.ficha?.razaoSocial).toBe("Alvitre Ltda");
    expect(depois.dados.ficha?.cidade).toBe("Bauru");
  });

  it("grava o nome e a ficha na MESMA transação: nome repetido não salva a ficha", async () => {
    /*
     * ESTE É O TESTE DA ATOMICIDADE. A tela tem um botão "Salvar" e manda os
     * dois juntos. Em dois pedidos, o nome repetido recusado DEPOIS da ficha
     * gravada deixaria metade salva — e a pessoa veria um erro sem saber o que
     * entrou.
     */
    const primeira = await umaEmpresa(`${PREFIXO} Alvitre`);
    const segunda = await umaEmpresa(`${PREFIXO} Toca`);
    expect(primeira).toBeTruthy();

    const recusa = await editarEmpresa(segunda, {
      nome: `${PREFIXO} Alvitre`,
      ficha: { razaoSocial: "Toca Imobiliária Ltda" },
    });

    expect(recusa.ok).toBe(false);
    if (recusa.ok) return;
    expect(recusa.falha.codigo).toBe("NOME_REPETIDO");

    const depois = (await listarEmpresas()).find((e) => e.id === segunda);
    expect(depois?.nome).toBe(`${PREFIXO} Toca`);
    expect(depois?.ficha).toBeNull();
  });

  it("salvar a ficha não encosta em reserva nenhuma", async () => {
    // Salvar dados cadastrais não é gancho para mexer em reserva: há teste
    // comparando a LINHA INTEIRA, e não só um campo.
    const id = await umaEmpresa();
    const reservaId = await umaReserva(id);

    const antes = await bancoDeTeste.reserva.findUniqueOrThrow({ where: { id: reservaId } });

    await editarEmpresa(id, {
      nome: `${PREFIXO} Alvitre Engenharia`,
      ficha: { cnpj: CNPJ, representanteNome: "Joelma Maria Bertolini" },
    });

    expect(await bancoDeTeste.reserva.findUniqueOrThrow({ where: { id: reservaId } })).toEqual(
      antes,
    );
  });

  it("o banco recusa CNPJ torto gravado por fora da tela", async () => {
    // A aplicação confere os dígitos verificadores; o banco confere o formato.
    // Sem a trava, algo gravando por fora deixaria pontuação dentro da coluna, e
    // o mesmo documento viraria dois.
    const id = await umaEmpresa();

    await expect(
      bancoDeTeste.fichaDaEmpresa.create({
        data: { empresaId: id, cnpj: CNPJ_BONITO },
      }),
    ).rejects.toThrow();
  });
});

// -----------------------------------------------------------------------------

describe("a ficha não vaza para fora do painel", () => {
  it("a lista PÚBLICA de mensalistas continua com id e nome, e nada mais", async () => {
    /*
     * É A RAZÃO DE A FICHA SER TABELA SEPARADA. Um `findMany()` do Prisma sem
     * `select` devolve todas as colunas escalares da tabela, mas NENHUMA
     * relação. Morando em "empresas", bastaria um descuido futuro para CPF e RG
     * saírem na lista que o site mostra a qualquer um.
     */
    const id = await umaEmpresa();
    await editarEmpresa(id, {
      ficha: { cnpj: CNPJ, representanteCpf: "529.982.247-25", representanteRg: "12.345.678-9" },
    });

    const publica = (await listarEmpresasParaEscolher()).find((e) => e.id === id);

    expect(publica).toBeDefined();
    expect(Object.keys(publica!).sort()).toEqual(["id", "nome"]);
    expect(JSON.stringify(publica)).not.toContain("529");
    expect(JSON.stringify(publica)).not.toContain(CNPJ);
  });
});

// -----------------------------------------------------------------------------

describe("o valor da mensalidade no cartão da empresa", () => {
  /** Um contrato mensal vigente daquela empresa. */
  async function umContrato(empresaId: string): Promise<void> {
    await bancoDeTeste.contratoMensal.create({
      data: {
        empresaId,
        valorMensal: "1980.00",
        diaVencimento: 10,
        cotaHoras: 15,
        inicio: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
  }

  it("vai para quem tem o Financeiro e NÃO vai para quem não tem", async () => {
    /*
     * Esta tela é Configurações, aberta a quem NÃO vê o Financeiro — a recepção.
     * Mandar o valor para todo mundo furaria a fronteira de 17/11, que existe
     * porque o valor dos contratos é dinheiro.
     *
     * A divisão: QUE a empresa é mensalista e de qual espaço é informação de
     * trabalho; QUANTO ela paga é dinheiro. Por isso o contrato vai nos dois
     * casos, e só o valor some.
     */
    const id = await umaEmpresa();
    await umContrato(id);

    const doChefe = await getEmpresas(
      pedidoGet("/api/admin/empresas", {}, {
        cookie: `${COOKIE_ADMIN}=${await assinarToken(chefeId)}`,
      }),
    );
    const daRecepcao = await getEmpresas(
      pedidoGet("/api/admin/empresas", {}, {
        cookie: `${COOKIE_ADMIN}=${await assinarToken(recepcaoId)}`,
      }),
    );

    expect(doChefe.status).toBe(200);
    expect(daRecepcao.status).toBe(200);

    const comAcesso = await doChefe.json();
    const semAcesso = await daRecepcao.json();

    const meuDoChefe = comAcesso.contratos.find(
      (c: { empresaId: string }) => c.empresaId === id,
    );
    const meuDaRecepcao = semAcesso.contratos.find(
      (c: { empresaId: string }) => c.empresaId === id,
    );

    expect(comAcesso.mostraValores).toBe(true);
    expect(meuDoChefe.valorMensal).toBe("1980.00");

    expect(semAcesso.mostraValores).toBe(false);
    expect(meuDaRecepcao.valorMensal).toBeNull();
    // O contrato continua visível: a recepção precisa saber quem é mensalista.
    expect(meuDaRecepcao.diaVencimento).toBe(10);
    expect(meuDaRecepcao.cotaHoras).toBe(15);

    // E o valor não sai escondido em outro canto da resposta.
    expect(JSON.stringify(semAcesso)).not.toContain("1980.00");
  });
});
