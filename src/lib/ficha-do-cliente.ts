/**
 * A FICHA CADASTRAL DA PESSOA, e o PDF dela.
 *
 * Pedido do dono do coworking em 16/12/2026: *"os clientes precisam ter um
 * cartao de cliente, que seria um cartao que mostra todas as informacoes do
 * cliente. E como se fosse uma ficha cadastral."* O papel que a equipe
 * preenche a mao hoje tem duas versoes — uma de empresa e uma de pessoa. A de
 * empresa virou `fichas_empresa`; esta e a de pessoa.
 *
 * MODULO PROPRIO, e nao mais uma secao de `clientes-painel.ts`: aquele arquivo
 * ja trata de juntar, separar e renomear cadastro, que e outro assunto. Junto,
 * ficaria um arquivo que ninguem le inteiro.
 *
 * CPF, RG, CEP E TELEFONE VEM SO COM OS DIGITOS. Quem escreve a pontuacao e a
 * tela: guardar o enfeite faria o mesmo CPF virar dois sem ninguem perceber.
 */
import {
  cepValido,
  contatoValido,
  cpfValido,
  emailValido,
  somenteDigitos,
} from "./documentos";
import { prisma } from "./prisma";

export type Falha = { motivo: string; codigo: string };
export type Resultado<T> = { ok: true; dados: T } | { ok: false; falha: Falha };

/**
 * Os campos do papel, na versao de pessoa fisica.
 *
 * O NOME NAO ESTA AQUI: ele e `clientes.nome`, que ja existe e e o rotulo do
 * relatorio. Repeti-lo faria o mesmo cliente ter dois nomes que um dia
 * discordariam — e a equipe nao saberia qual vale.
 */
export type FichaDoCliente = {
  cpf: string | null;
  rg: string | null;
  nacionalidade: string | null;
  estadoCivil: string | null;
  /**
   * A PROFISSAO ESCRITA NO PAPEL — advogado, contador, fisioterapeuta.
   *
   * NAO CONFUNDIR com a "area de atuacao" (`reservas.profissao_id`, tabela
   * `profissoes`), que e perguntada em cada reserva e serve ao relatorio. Sao
   * duas coisas com o mesmo nome: uma e do cadastro da pessoa, a outra e da
   * reserva daquele dia. Mexer numa nunca mexe na outra.
   */
  profissao: string | null;
  celular: string | null;
  telefoneFixo: string | null;
  email: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  cep: string | null;
  observacoes: string | null;
};

/** Os campos da ficha, na ordem do papel. É a lista que o salvar percorre. */
export const CAMPOS_DA_FICHA = [
  "cpf",
  "rg",
  "nacionalidade",
  "estadoCivil",
  "profissao",
  "celular",
  "telefoneFixo",
  "email",
  "endereco",
  "numero",
  "bairro",
  "cidade",
  "cep",
  "observacoes",
] as const satisfies readonly (keyof FichaDoCliente)[];

/**
 * O `select` da ficha, com a garantia do COMPILADOR.
 *
 * `satisfies Record<keyof FichaDoCliente, true>` é o que faz esquecer um campo
 * virar erro de compilação. Escrito à mão numa consulta, o campo faltando não
 * daria erro nenhum: a tela só mostraria aquele dado sempre em branco, e
 * ninguém ligaria uma coisa à outra.
 */
export const SELECT_DA_FICHA = {
  cpf: true,
  rg: true,
  nacionalidade: true,
  estadoCivil: true,
  profissao: true,
  celular: true,
  telefoneFixo: true,
  email: true,
  endereco: true,
  numero: true,
  bairro: true,
  cidade: true,
  cep: true,
  observacoes: true,
} as const satisfies Record<keyof FichaDoCliente, true>;

/** Um PDF guardado, SEM os bytes: é o que a lista da tela precisa. */
export type AnexoDoCliente = {
  id: string;
  nomeArquivo: string;
  tamanho: number;
  enviadoPorNome: string | null;
  /** Instante ISO, para a tela escrever a data no fuso de São Paulo. */
  enviadoEm: string;
};

/**
 * A lista de campos do anexo que NÃO traz `conteudo`.
 *
 * Constante, e não escrita em cada consulta: um `select` esquecido traria
 * megabytes de PDF para dentro da resposta da tela, e isso não daria erro —
 * a tela só ficaria lenta e ninguém ligaria uma coisa à outra.
 */
export const SELECT_DO_ANEXO = {
  id: true,
  nomeArquivo: true,
  tamanho: true,
  enviadoPorNome: true,
  enviadoEm: true,
} as const;

/** O maior texto que um campo da ficha aceita. */
const MAXIMO_DO_CAMPO = 160;
/** As observações são o campo livre do papel, e cabem mais. */
const MAXIMO_DA_OBSERVACAO = 1000;

/** Cinco arquivos por cliente, mesmo teto das fotos da sala. */
export const MAXIMO_DE_ANEXOS = 5;
/** 5 MB por arquivo. O banco tem a mesma trava. */
export const MAXIMO_DO_ANEXO = 5 * 1024 * 1024;

/**
 * A regra de cada campo que não é texto solto.
 *
 * TABELA, e não uma pilha de `if`: acrescentar um campo é acrescentar uma
 * linha, e nenhum caminho de validação fica esquecido para trás. Campo que não
 * aparece aqui é texto livre — só é aparado e tem o tamanho conferido.
 *
 * O RG FICA DE FORA DE PROPÓSITO: cada estado emite o dele num formato
 * diferente, com letra, com ponto, com dígito "X". Uma regra aqui recusaria
 * documento que existe de verdade, e a equipe não teria como cadastrar a
 * pessoa.
 */
const REGRA_DO_CAMPO: Partial<
  Record<
    keyof FichaDoCliente,
    { valida: (bruto: string) => boolean; guarda: (bruto: string) => string; erro: string }
  >
> = {
  cpf: {
    valida: cpfValido,
    guarda: somenteDigitos,
    erro: "O CPF não confere. Verifique os números — os dois últimos são de controle.",
  },
  cep: {
    valida: cepValido,
    guarda: somenteDigitos,
    erro: "O CEP precisa ter oito números.",
  },
  celular: {
    valida: contatoValido,
    guarda: somenteDigitos,
    erro: "O celular precisa ter de 8 a 13 números.",
  },
  telefoneFixo: {
    valida: contatoValido,
    guarda: somenteDigitos,
    erro: "O telefone fixo precisa ter de 8 a 13 números.",
  },
  email: {
    valida: emailValido,
    guarda: (bruto) => bruto.trim(),
    erro: "O e-mail não parece um endereço válido.",
  },
};

/** O que vai para o banco, depois de conferido. */
type FichaConferida = { [K in keyof FichaDoCliente]?: string | null };

/**
 * Confere e normaliza o que a tela mandou.
 *
 * TRÊS ESTADOS POR CAMPO, igual à ficha da empresa:
 *  - **ausente**: fica como está no banco;
 *  - **vazio**: a equipe apagou de propósito, e o campo é limpo;
 *  - **com texto**: vale ele.
 *
 * O VAZIO APAGA, ao contrário da regra do "preço especial por hora" — e de
 * propósito. Lá o campo vinha em branco por descuido da tela e apagá-lo
 * tiraria em silêncio um preço negociado. Aqui o formulário manda sempre o que
 * está na tela, e apagar um CPF digitado errado precisa ser possível: sem
 * isso, o erro ficaria gravado para sempre.
 */
export function conferirFicha(dados: Partial<FichaDoCliente>): Resultado<FichaConferida> {
  const conferida: FichaConferida = {};

  for (const campo of CAMPOS_DA_FICHA) {
    const bruto = dados[campo];

    if (bruto === undefined) {
      continue;
    }

    const texto = (bruto ?? "").trim();

    if (texto === "") {
      conferida[campo] = null;
      continue;
    }

    const limite = campo === "observacoes" ? MAXIMO_DA_OBSERVACAO : MAXIMO_DO_CAMPO;

    if (texto.length > limite) {
      return {
        ok: false,
        falha: { codigo: "REGRA", motivo: `Texto longo demais (máximo ${limite}).` },
      };
    }

    const regra = REGRA_DO_CAMPO[campo];

    if (regra && !regra.valida(texto)) {
      return { ok: false, falha: { codigo: "REGRA", motivo: regra.erro } };
    }

    conferida[campo] = regra ? regra.guarda(texto) : texto;
  }

  return { ok: true, dados: conferida };
}

/** Arruma a ficha do banco para a tela: todo campo presente, nulo quando vazio. */
export function fichaParaTela(
  ficha: Partial<Record<keyof FichaDoCliente, string | null>> | null,
): FichaDoCliente | null {
  if (!ficha) {
    return null;
  }

  return Object.fromEntries(
    CAMPOS_DA_FICHA.map((campo) => [campo, ficha[campo] ?? null]),
  ) as FichaDoCliente;
}

/**
 * Grava a ficha de um cliente.
 *
 * `upsert`, e não `update`: a primeira vez que a equipe preenche, a linha
 * ainda não existe. Com `update` o salvar falharia justamente no cadastro novo,
 * que é o caso mais comum.
 */
export async function salvarFicha(
  clienteId: string,
  dados: Partial<FichaDoCliente>,
): Promise<Resultado<{ ficha: FichaDoCliente }>> {
  const conferida = conferirFicha(dados);

  if (!conferida.ok) {
    return conferida;
  }

  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });

  if (!cliente) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADO", motivo: "Cliente não encontrado." } };
  }

  const gravada = await prisma.fichaDoCliente.upsert({
    where: { clienteId },
    create: { clienteId, ...conferida.dados },
    update: conferida.dados,
  });

  return { ok: true, dados: { ficha: fichaParaTela(gravada) as FichaDoCliente } };
}

// -----------------------------------------------------------------------------
// Os anexos
// -----------------------------------------------------------------------------

/** Só PDF. É o que o dono pediu, e é o que a ficha assinada é. */
const TIPO_ACEITO = "application/pdf";
/** Os quatro primeiros bytes de todo PDF: "%PDF" (0x25 0x50 0x44 0x46). */
const ASSINATURA_DO_PDF = [0x25, 0x50, 0x44, 0x46];

/**
 * `Uint8Array`, e não `Buffer`, em toda esta parte: é o tipo que o Prisma usa
 * para a coluna `Bytes`. Convertendo nas bordas, a conversão apareceria em
 * cinco lugares e um deles ficaria esquecido.
 */
function comecaComoPdf(bytes: Uint8Array): boolean {
  return ASSINATURA_DO_PDF.every((esperado, i) => bytes[i] === esperado);
}

type ArquivoEnviado = { nome: string; tipo: string; bytes: Uint8Array<ArrayBuffer> };

/**
 * O que recusa o arquivo, ou nulo quando ele passa.
 *
 * O TIPO É CONFERIDO PELO CONTEÚDO, não só pelo que o navegador diz. O
 * `Content-Type` de um upload é escrito por quem envia: renomear uma foto para
 * `.pdf` passaria pela conferência de nome e o arquivo guardado não abriria
 * depois, sem erro nenhum aparecer na hora de enviar.
 */
function recusaDoArquivo(arquivo: ArquivoEnviado): Falha | null {
  if (arquivo.tipo !== TIPO_ACEITO || !arquivo.nome.toLowerCase().endsWith(".pdf")) {
    return { codigo: "REGRA", motivo: "Só aceita arquivo PDF." };
  }

  if (!comecaComoPdf(arquivo.bytes)) {
    return { codigo: "REGRA", motivo: "O arquivo não é um PDF de verdade." };
  }

  if (arquivo.bytes.length === 0 || arquivo.bytes.length > MAXIMO_DO_ANEXO) {
    return { codigo: "REGRA", motivo: "O PDF precisa ter até 5 MB." };
  }

  return null;
}

/** Guarda o PDF da ficha assinada. */
export async function anexarPdf(
  clienteId: string,
  arquivo: ArquivoEnviado,
  enviadoPorNome: string | null,
): Promise<Resultado<{ anexo: AnexoDoCliente }>> {
  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });

  if (!cliente) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADO", motivo: "Cliente não encontrado." } };
  }

  const recusa = recusaDoArquivo(arquivo);

  if (recusa) {
    return { ok: false, falha: recusa };
  }

  const quantos = await prisma.anexoDoCliente.count({ where: { clienteId } });

  if (quantos >= MAXIMO_DE_ANEXOS) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: `Este cliente já tem ${MAXIMO_DE_ANEXOS} arquivos. Remova um antes de anexar outro.`,
      },
    };
  }

  const anexo = await prisma.anexoDoCliente.create({
    data: {
      clienteId,
      nomeArquivo: arquivo.nome.slice(0, MAXIMO_DO_CAMPO),
      tamanho: arquivo.bytes.length,
      conteudo: arquivo.bytes,
      enviadoPorNome,
    },
    select: SELECT_DO_ANEXO,
  });

  return { ok: true, dados: { anexo: anexoParaTela(anexo) } };
}

export function anexoParaTela(anexo: {
  id: string;
  nomeArquivo: string;
  tamanho: number;
  enviadoPorNome: string | null;
  enviadoEm: Date;
}): AnexoDoCliente {
  return {
    id: anexo.id,
    nomeArquivo: anexo.nomeArquivo,
    tamanho: anexo.tamanho,
    enviadoPorNome: anexo.enviadoPorNome,
    enviadoEm: anexo.enviadoEm.toISOString(),
  };
}

/** Os PDFs de um cliente, sem os bytes. */
export async function listarAnexos(clienteId: string): Promise<AnexoDoCliente[]> {
  const anexos = await prisma.anexoDoCliente.findMany({
    where: { clienteId },
    orderBy: { enviadoEm: "desc" },
    select: SELECT_DO_ANEXO,
  });

  return anexos.map(anexoParaTela);
}

/**
 * Os bytes de UM anexo, para baixar.
 *
 * O cliente vai junto na conferência de propósito: sem ele, bastaria ter o id
 * do anexo para baixar o PDF de outra pessoa. O id é sequencial no tempo
 * (uuid v7), então adivinhar um vizinho não é difícil.
 */
export async function baixarAnexo(
  clienteId: string,
  anexoId: string,
): Promise<{ nomeArquivo: string; conteudo: Uint8Array } | null> {
  const anexo = await prisma.anexoDoCliente.findFirst({
    where: { id: anexoId, clienteId },
    select: { nomeArquivo: true, conteudo: true },
  });

  if (!anexo) {
    return null;
  }

  return { nomeArquivo: anexo.nomeArquivo, conteudo: anexo.conteudo };
}

/**
 * Remove um PDF.
 *
 * REMOVER EXISTE AQUI, e isso não fere a regra de "nunca excluir": a regra
 * protege o HISTÓRICO — reserva, cliente, empresa, lançamento. Um PDF anexado
 * à ficha errada precisa sair, do mesmo jeito que a foto da sala sai. Nenhum
 * número do relatório depende dele.
 */
export async function removerAnexo(
  clienteId: string,
  anexoId: string,
): Promise<Resultado<{ removido: true }>> {
  const quantos = await prisma.anexoDoCliente.deleteMany({
    where: { id: anexoId, clienteId },
  });

  if (quantos.count === 0) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADO", motivo: "Arquivo não encontrado." } };
  }

  return { ok: true, dados: { removido: true } };
}
