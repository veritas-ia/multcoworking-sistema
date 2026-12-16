/**
 * A FICHA CADASTRAL DA PESSOA, e o PDF dela (16/12/2026).
 *
 * POR QUE ISTO EXISTE
 *
 * Pedido do dono do coworking: *"os clientes precisam ter um cartao de cliente,
 * que seria um cartao que mostra todas as informacoes do cliente. E como se
 * fosse uma ficha cadastral... tambem ter a possibilidade de enviar o anexo do
 * PDF desse cadastro... tem que ser possivel baixar o PDF tambem depois de
 * anexar, se quiser. Vai que perde o PDF no computador."*
 *
 * O QUE ESTES TESTES PROTEGEM
 *
 *  1. A FICHA NAO VAZA NA BUSCA DO BALCAO. E a razao de ela ser tabela
 *     separada: um `findMany()` do Prisma sem `select` traz todas as colunas
 *     escalares, mas NENHUMA relacao. Morando em "clientes", bastaria um
 *     descuido futuro para CPF e RG sairem na busca que a recepcao usa;
 *  2. O CPF ERRADO DE UM DIGITO E RECUSADO, e nada e gravado. Documento errado
 *     nao da erro em lugar nenhum: vai para o contrato, e quem descobre e a
 *     contabilidade meses depois;
 *  3. A "PROFISSAO" DA FICHA NAO E A AREA DE ATUACAO DA RESERVA. Sao duas
 *     coisas com o mesmo nome, e misturar faria o relatorio mudar sozinho
 *     quando alguem corrigisse o cadastro;
 *  4. VAZIO APAGA, AUSENTE FICA. Sem apagar, um CPF digitado errado ficaria
 *     gravado para sempre;
 *  5. SALVAR A FICHA NAO ENCOSTA EM RESERVA NENHUMA — a linha inteira e
 *     comparada antes e depois;
 *  6. O PDF DE UM CLIENTE NAO E BAIXADO PELA FICHA DE OUTRO. O id do anexo e
 *     sequencial no tempo (uuid v7): adivinhar um vizinho nao e dificil;
 *  7. ARQUIVO QUE SO TEM NOME DE PDF E RECUSADO. O `Content-Type` do upload e
 *     escrito por quem envia — uma foto renomeada passaria pela conferencia de
 *     nome e o arquivo guardado nao abriria depois, sem erro nenhum;
 *  8. A LISTA DA TELA NAO CARREGA OS BYTES. Um `select` esquecido traria
 *     megabytes para dentro da resposta, e isso nao daria erro: a tela so
 *     ficaria lenta e ninguem ligaria uma coisa a outra;
 *  9. O BANCO TAMBEM TRAVA o teto de 5 MB e a coerencia do tamanho declarado.
 *
 * Precisa do banco no ar e com o seed carregado.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { DELETE as apagarAnexo, GET as baixar } from "@/app/api/admin/cadastro-clientes/[id]/anexos/[anexoId]/route";
import { POST as enviar } from "@/app/api/admin/cadastro-clientes/[id]/anexos/route";
import { POST as acaoDoPainel } from "@/app/api/admin/cadastro-clientes/route";
import { procurarClientesCadastrados } from "@/lib/clientes";
import { listarClientes } from "@/lib/clientes-painel";
import {
  anexarPdf,
  baixarAnexo,
  listarAnexos,
  MAXIMO_DE_ANEXOS,
  MAXIMO_DO_ANEXO,
  removerAnexo,
  salvarFicha,
  SELECT_DO_ANEXO,
} from "@/lib/ficha-do-cliente";
import { assinarToken, COOKIE_ADMIN } from "@/lib/sessao-admin";
import { instanteDe } from "@/lib/tempo";

import { aquecerConexao, bancoDeTeste, idDaProfissao, idDoCliente } from "./apoio/banco";
import { pedidoArquivo, pedidoDelete, pedidoGet, pedidoPost } from "./apoio/requisicao";

const NOME = "ZZ Ficha Pessoa";
const TELEFONE = "+5511900008301";
const OUTRO_TELEFONE = "+5511900008302";
const USUARIO = "zz.fichapessoa";

/** O CPF é inventado, mas com os dígitos de controle certos. */
const CPF = "52998224725";
/** O mesmo, com a pontuação que a tela escreve. */
const CPF_BONITO = "529.982.247-25";
/** O mesmo com um dígito trocado: tem de ser recusado. */
const CPF_ERRADO = "52998224726";

/** Um PDF mínimo de verdade — começa com "%PDF", que é o que o motor confere. */
const PDF = new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "latin1"));
/** Uma imagem PNG renomeada para ".pdf": o caso do item 7. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let salaId: string;
let clienteId: string;
let outroClienteId: string;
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
  /*
   * A FICHA E OS ANEXOS SAEM SOZINHOS, por CASCADE. Diferente de
   * `consumos_emporio`, `demonstrativos`, `lancamentos` e `contratos_mensais`,
   * que sao RESTRICT e por isso precisam estar na lista do `none` — tabela
   * nova que aponte para `clientes` em CASCADE nao quebra esta limpeza.
   */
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

  clienteId = await idDoCliente(TELEFONE, NOME);
  outroClienteId = await idDoCliente(OUTRO_TELEFONE, "ZZ Ficha Outra");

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

/** Uma reserva da pessoa, para provar que salvar a ficha não a toca. */
async function umaReserva(): Promise<string> {
  const criada = await bancoDeTeste.reserva.create({
    data: {
      salaId,
      nomeCliente: NOME,
      telefone: TELEFONE,
      clienteId,
      inicio: instanteDe("2026-03-05", "10:00"),
      fim: instanteDe("2026-03-05", "11:00"),
      duracaoMinutos: 60,
      valor: "40.00",
      origem: "ADMIN",
      profissaoId: await idDaProfissao("MARKETING"),
    },
    select: { id: true },
  });

  return criada.id;
}

// -----------------------------------------------------------------------------
// A ficha
// -----------------------------------------------------------------------------

describe("a ficha cadastral da pessoa", () => {
  it("nasce nula e só existe depois que a equipe salva", async () => {
    const antes = await listarClientes();
    expect(antes.find((c) => c.id === clienteId)?.ficha).toBeNull();

    const feito = await salvarFicha(clienteId, { cpf: CPF_BONITO, profissao: "Advogado" });

    expect(feito.ok).toBe(true);

    const depois = await listarClientes();
    const ficha = depois.find((c) => c.id === clienteId)?.ficha;

    expect(ficha?.cpf).toBe(CPF);
    expect(ficha?.profissao).toBe("Advogado");
    // Campo não preenchido vem nulo, nunca ausente: a tela desenha todos.
    expect(ficha?.rg).toBeNull();
  });

  it("guarda o CPF e o CEP só com os dígitos, e a pontuação não vira outro documento", async () => {
    await salvarFicha(clienteId, { cpf: CPF_BONITO, cep: "17500-000", celular: "(14) 99604-0233" });

    const linha = await bancoDeTeste.fichaDoCliente.findUniqueOrThrow({ where: { clienteId } });

    expect(linha.cpf).toBe(CPF);
    expect(linha.cep).toBe("17500000");
    expect(linha.celular).toBe("14996040233");
  });

  it("recusa o CPF errado de um dígito, e não grava nada", async () => {
    const feito = await salvarFicha(clienteId, { cpf: CPF_ERRADO, rg: "12.345.678-9" });

    expect(feito.ok).toBe(false);
    if (!feito.ok) {
      expect(feito.falha.codigo).toBe("REGRA");
      expect(feito.falha.motivo).toContain("CPF");
    }

    // O RG da mesma chamada também não entrou: é tudo ou nada.
    expect(await bancoDeTeste.fichaDoCliente.findUnique({ where: { clienteId } })).toBeNull();
  });

  it("aceita RG em qualquer formato, de propósito", async () => {
    // Cada estado emite o seu de um jeito; uma regra aqui recusaria documento
    // que existe de verdade.
    for (const rg of ["12.345.678-9", "MG-14.567.890", "1234567X"]) {
      const feito = await salvarFicha(clienteId, { rg });
      expect(feito.ok).toBe(true);
    }
  });

  it("recusa e-mail torto e CEP curto", async () => {
    expect((await salvarFicha(clienteId, { email: "nao-e-email" })).ok).toBe(false);
    expect((await salvarFicha(clienteId, { cep: "1750" })).ok).toBe(false);
  });

  it("vazio apaga e ausente fica como está", async () => {
    await salvarFicha(clienteId, { cpf: CPF, rg: "123456", cidade: "Marília" });

    // Só o CPF é mandado vazio: o resto nem aparece no pedido.
    await salvarFicha(clienteId, { cpf: "" });

    const linha = await bancoDeTeste.fichaDoCliente.findUniqueOrThrow({ where: { clienteId } });

    expect(linha.cpf).toBeNull();
    expect(linha.rg).toBe("123456");
    expect(linha.cidade).toBe("Marília");
  });

  it("recusa cliente que não existe", async () => {
    const feito = await salvarFicha("00000000-0000-7000-8000-000000000000", { cpf: CPF });

    expect(feito.ok).toBe(false);
    if (!feito.ok) expect(feito.falha.codigo).toBe("NAO_ENCONTRADO");
  });
});

describe("a fronteira com o resto do sistema", () => {
  it("salvar a ficha não encosta na reserva — a linha inteira fica igual", async () => {
    const reservaId = await umaReserva();
    const antes = await bancoDeTeste.reserva.findUniqueOrThrow({ where: { id: reservaId } });

    await salvarFicha(clienteId, { cpf: CPF, profissao: "Contador", observacoes: "x" });

    const depois = await bancoDeTeste.reserva.findUniqueOrThrow({ where: { id: reservaId } });

    expect(depois).toEqual(antes);
  });

  it('a "profissão" da ficha não é a área de atuação da reserva', async () => {
    const reservaId = await umaReserva();
    const marketing = await idDaProfissao("MARKETING");

    await salvarFicha(clienteId, { profissao: "Fisioterapeuta" });

    const reserva = await bancoDeTeste.reserva.findUniqueOrThrow({
      where: { id: reservaId },
      select: { profissaoId: true },
    });

    // A reserva continua apontando para a ÁREA de atuação respondida naquele
    // dia. São duas coisas com o mesmo nome, e nenhuma mexe na outra.
    expect(reserva.profissaoId).toBe(marketing);
  });

  it("o CPF e o RG não saem na busca de cliente do balcão", async () => {
    await salvarFicha(clienteId, { cpf: CPF, rg: "123456789" });

    const achados = await procurarClientesCadastrados("ZZ Ficha");
    const texto = JSON.stringify(achados);

    expect(achados.length).toBeGreaterThan(0);
    expect(texto).not.toContain(CPF);
    expect(texto).not.toContain("123456789");
    expect(texto).not.toContain("ficha");
  });

  it("a rota do painel salva a ficha e devolve o erro do documento", async () => {
    const boa = await acaoDoPainel(
      pedidoPost("/api/admin/cadastro-clientes", {
        acao: "ficha",
        id: clienteId,
        ficha: { cpf: CPF_BONITO, cidade: "Marília" },
      }, { cookie }),
    );

    expect(boa.status).toBe(200);
    expect((await boa.json()).ficha.cpf).toBe(CPF);

    const ruim = await acaoDoPainel(
      pedidoPost("/api/admin/cadastro-clientes", {
        acao: "ficha",
        id: clienteId,
        ficha: { cpf: CPF_ERRADO },
      }, { cookie }),
    );

    expect(ruim.status).toBe(422);
    // O CPF bom de antes continua gravado: a recusa não apagou nada.
    const linha = await bancoDeTeste.fichaDoCliente.findUniqueOrThrow({ where: { clienteId } });
    expect(linha.cpf).toBe(CPF);
  });
});

// -----------------------------------------------------------------------------
// Os anexos
// -----------------------------------------------------------------------------

describe("o PDF da ficha", () => {
  it("é guardado, aparece na lista e volta inteiro no download", async () => {
    const feito = await anexarPdf(
      clienteId,
      { nome: "ficha-assinada.pdf", tipo: "application/pdf", bytes: PDF },
      "ZZ Recepção",
    );

    expect(feito.ok).toBe(true);
    if (!feito.ok) return;

    expect(feito.dados.anexo.tamanho).toBe(PDF.length);
    expect(feito.dados.anexo.enviadoPorNome).toBe("ZZ Recepção");

    const lista = await listarAnexos(clienteId);
    expect(lista).toHaveLength(1);

    const baixado = await baixarAnexo(clienteId, feito.dados.anexo.id);
    expect(baixado?.nomeArquivo).toBe("ficha-assinada.pdf");
    expect(Buffer.from(baixado!.conteudo).equals(Buffer.from(PDF))).toBe(true);
  });

  it("a consulta da lista não pede os bytes ao banco", () => {
    /*
     * ESTE TESTE OLHA A CONSULTA, E NÃO A RESPOSTA — de propósito, e porque a
     * primeira versão dele estava errada: ela conferia os campos do objeto que
     * a tela recebe, e `anexoParaTela` monta esse objeto do zero. Com
     * `conteudo` acrescentado ao `select` por descuido, os megabytes seriam
     * lidos do Postgres e carregados na memória, e a conferência de saída
     * PASSARIA do mesmo jeito. Conferido degradando o código: 24 testes verdes
     * com os bytes sendo carregados.
     *
     * Quem evita o custo é a lista de campos, então é ela que o teste trava.
     */
    expect(Object.keys(SELECT_DO_ANEXO).sort()).toEqual(
      ["enviadoEm", "enviadoPorNome", "id", "nomeArquivo", "tamanho"],
    );
  });

  it("o que chega na tela não tem o conteúdo do arquivo", async () => {
    await anexarPdf(clienteId, { nome: "a.pdf", tipo: "application/pdf", bytes: PDF }, null);

    const lista = await listarAnexos(clienteId);
    const doPainel = (await listarClientes()).find((c) => c.id === clienteId);

    expect(Object.keys(lista[0]!).sort()).toEqual(
      ["enviadoEm", "enviadoPorNome", "id", "nomeArquivo", "tamanho"],
    );
    expect(JSON.stringify(doPainel?.anexos)).not.toContain("conteudo");
    expect(doPainel?.anexos).toHaveLength(1);
  });

  it("recusa arquivo que só tem nome de PDF", async () => {
    const feito = await anexarPdf(
      clienteId,
      { nome: "foto.pdf", tipo: "application/pdf", bytes: PNG },
      null,
    );

    expect(feito.ok).toBe(false);
    if (!feito.ok) expect(feito.falha.motivo).toContain("não é um PDF");
    expect(await listarAnexos(clienteId)).toHaveLength(0);
  });

  it("recusa outro tipo de arquivo e arquivo vazio", async () => {
    const tipoErrado = await anexarPdf(
      clienteId,
      { nome: "foto.png", tipo: "image/png", bytes: PNG },
      null,
    );
    expect(tipoErrado.ok).toBe(false);

    const vazio = await anexarPdf(
      clienteId,
      { nome: "a.pdf", tipo: "application/pdf", bytes: new Uint8Array() },
      null,
    );
    expect(vazio.ok).toBe(false);
  });

  it(`para no ${MAXIMO_DE_ANEXOS}º arquivo`, async () => {
    for (let i = 0; i < MAXIMO_DE_ANEXOS; i += 1) {
      const feito = await anexarPdf(
        clienteId,
        { nome: `f${i}.pdf`, tipo: "application/pdf", bytes: PDF },
        null,
      );
      expect(feito.ok).toBe(true);
    }

    const sexto = await anexarPdf(
      clienteId,
      { nome: "f6.pdf", tipo: "application/pdf", bytes: PDF },
      null,
    );

    expect(sexto.ok).toBe(false);
    expect(await listarAnexos(clienteId)).toHaveLength(MAXIMO_DE_ANEXOS);
  });

  it("o PDF de um cliente não é baixado nem apagado pela ficha de outro", async () => {
    const feito = await anexarPdf(
      clienteId,
      { nome: "a.pdf", tipo: "application/pdf", bytes: PDF },
      null,
    );
    if (!feito.ok) throw new Error("não anexou");

    // Mesmo id de anexo, cliente errado: não acha.
    expect(await baixarAnexo(outroClienteId, feito.dados.anexo.id)).toBeNull();

    const tentativa = await removerAnexo(outroClienteId, feito.dados.anexo.id);
    expect(tentativa.ok).toBe(false);

    // E o arquivo continua lá, com o dono certo.
    expect(await listarAnexos(clienteId)).toHaveLength(1);
  });

  it("é removido quando a equipe pede", async () => {
    const feito = await anexarPdf(
      clienteId,
      { nome: "a.pdf", tipo: "application/pdf", bytes: PDF },
      null,
    );
    if (!feito.ok) throw new Error("não anexou");

    expect((await removerAnexo(clienteId, feito.dados.anexo.id)).ok).toBe(true);
    expect(await listarAnexos(clienteId)).toHaveLength(0);
  });
});

describe("as travas do banco", () => {
  it("recusa tamanho que não bate com os bytes gravados", async () => {
    await expect(
      bancoDeTeste.anexoDoCliente.create({
        data: {
          clienteId,
          nomeArquivo: "mentira.pdf",
          // Diz 2 MB e manda 34 bytes: a tela prometeria um arquivo que não é.
          tamanho: 2_000_000,
          conteudo: PDF,
        },
      }),
    ).rejects.toThrow();
  });

  it("recusa arquivo acima de 5 MB mesmo escrevendo direto no banco", async () => {
    await expect(
      bancoDeTeste.anexoDoCliente.create({
        data: {
          clienteId,
          nomeArquivo: "enorme.pdf",
          tamanho: MAXIMO_DO_ANEXO + 1,
          conteudo: new Uint8Array(MAXIMO_DO_ANEXO + 1),
        },
      }),
    ).rejects.toThrow();
  });

  it("recusa CPF com pontuação gravado direto no banco", async () => {
    await expect(
      bancoDeTeste.fichaDoCliente.create({ data: { clienteId, cpf: CPF_BONITO } }),
    ).rejects.toThrow();
  });
});

describe("as rotas do anexo", () => {
  it("envia, baixa e apaga pela rota, e recusa sem login", async () => {
    const contexto = { params: Promise.resolve({ id: clienteId }) };

    const envio = await enviar(
      pedidoArquivo(
        `/api/admin/cadastro-clientes/${clienteId}/anexos`,
        { nome: "ficha.pdf", tipo: "application/pdf", bytes: PDF },
        { cookie },
      ),
      contexto,
    );

    expect(envio.status).toBe(200);
    const anexoId = (await envio.json()).anexo.id as string;

    const caminho = `/api/admin/cadastro-clientes/${clienteId}/anexos/${anexoId}`;
    const doAnexo = { params: Promise.resolve({ id: clienteId, anexoId }) };

    const semLogin = await baixar(pedidoGet(caminho), doAnexo);
    expect(semLogin.status).toBe(401);

    const comLogin = await baixar(
      pedidoGet(caminho, {}, { cookie }),
      { params: Promise.resolve({ id: clienteId, anexoId }) },
    );

    expect(comLogin.status).toBe(200);
    expect(comLogin.headers.get("content-type")).toBe("application/pdf");
    expect(comLogin.headers.get("content-disposition")).toContain('filename="ficha.pdf"');
    // Tem CPF dentro: não fica em cache nenhum pelo caminho.
    expect(comLogin.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await comLogin.arrayBuffer()).equals(Buffer.from(PDF))).toBe(true);

    const apagado = await apagarAnexo(
      pedidoDelete(caminho, { cookie }),
      { params: Promise.resolve({ id: clienteId, anexoId }) },
    );

    expect(apagado.status).toBe(200);
    expect(await listarAnexos(clienteId)).toHaveLength(0);
  });

  it("recusa envio sem login, e nada é gravado", async () => {
    const resposta = await enviar(
      pedidoArquivo(
        `/api/admin/cadastro-clientes/${clienteId}/anexos`,
        { nome: "ficha.pdf", tipo: "application/pdf", bytes: PDF },
        {},
      ),
      { params: Promise.resolve({ id: clienteId }) },
    );

    expect(resposta.status).toBe(401);
    expect(await listarAnexos(clienteId)).toHaveLength(0);
  });

  it("recusa pedido sem arquivo nenhum", async () => {
    const resposta = await enviar(
      pedidoArquivo(
        `/api/admin/cadastro-clientes/${clienteId}/anexos`,
        { nome: "x.txt", tipo: "text/plain", bytes: new Uint8Array([1]) },
        { cookie, campo: "errado" },
      ),
      { params: Promise.resolve({ id: clienteId }) },
    );

    expect(resposta.status).toBe(400);
  });
});
