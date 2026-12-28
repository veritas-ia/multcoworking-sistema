/**
 * CORRIGIR UM LANCAMENTO DO EMPORIO (28/12/2026)
 *
 * POR QUE ISTO EXISTE
 *
 * Ate aqui, consumo lancado errado nao se corrigia nem se apagava — estava
 * escrito como pendencia desde 01/12/2026. A unica saida era um movimento de
 * ajuste no estoque, que acerta a prateleira e NAO desfaz a cobranca: o
 * cliente continuava devendo uma barrinha que nao levou.
 *
 * Pedido do dono do coworking em 28/12/2026, junto com o lancamento avulso.
 *
 * O QUE TORNA ISTO DIFERENTE DE "EDITAR UMA LINHA"
 *
 * Um consumo nao e uma linha: sao TRES coisas amarradas.
 *
 *   1. o consumo em si, com o preco congelado e o cliente;
 *   2. a BAIXA NO ESTOQUE, que e o que permite a contagem do dia seguinte
 *      conferir a prateleira;
 *   3. a LINHA DO CAIXA do dia, quando foi pago na hora.
 *
 * Corrigir so a primeira deixaria o estoque e o caixa contando outra historia,
 * e as tres telas continuariam parecendo certas. Por isso toda funcao daqui
 * mexe nas tres — e a prova do que foi mexido vai para o Historico de acoes,
 * com o retrato de antes e o de depois.
 *
 * O PRECO: CONGELADO, MENOS QUANDO O PRODUTO MUDA
 *
 * Corrigir a hora ou a quantidade MANTEM o preco congelado no lancamento.
 * Recalcular pelo preco de hoje faria uma correcao de digitacao num consumo de
 * mes passado remarcar o valor sozinha — a mesma doenca do valor da reserva.
 *
 * Trocar o PRODUTO e outra coisa: o preco congelado era de outra barrinha, e
 * nao serve para esta. Ai vale o preco de hoje do produto novo, e a tela diz
 * qual dos dois casos esta acontecendo.
 */
import { TipoDeControle, TipoMovimentoEstoque } from "@/generated/prisma/enums";

import { registrarAcao, TipoDeAcao } from "./acoes";
import {
  conferirDadosDoConsumo,
  MOTIVO_MAXIMO,
  motivoDaVenda,
  type ConsumoLancado,
  type DadosPedidosDoConsumo,
  type Falha,
  type Resultado,
} from "./emporio";
import { sincronizarEmporioDoDia } from "./financeiro";
import { prisma } from "./prisma";
import { dataLocalDe, horaLocalDe } from "./tempo";

/** Quem esta corrigindo. O nome vai GRAVADO na evidencia. */
export type Operador = { id: string; nome: string };

const NAO_ENCONTRADO: Falha = {
  motivo: "Lançamento não encontrado.",
  codigo: "NAO_ENCONTRADO",
};

/**
 * O consumo com tudo que o formulario de correcao precisa.
 *
 * Tem os IDENTIFICADORES da sala e da forma de pagamento, e nao so os nomes
 * que o "ConsumoLancado" carrega: sem eles o formulario abriria com os campos
 * em branco, e salvar apagaria a sala e a forma sem ninguem pedir.
 */
export type ConsumoParaCorrigir = ConsumoLancado & {
  salaId: string | null;
  formaPagamentoId: string | null;
  /**
   * O aviso de que este consumo ja foi cobrado num documento ENVIADO, ou nulo.
   * Nao impede a correcao: a ficha da parede e a verdade. Mas o cliente ja
   * recebeu uma conta com ele dentro, e a equipe precisa saber disso ANTES de
   * salvar — o documento enviado congela e nao muda junto.
   */
  avisoDoDemonstrativo: string | null;
  /** O aviso de que a prateleira ja foi contada depois deste lancamento. */
  avisoDaContagem: string | null;
  /** Para o formulario mostrar de quem e, sem outra ida ao servidor. */
  clienteTelefones: string[];
};

const INCLUIR_O_CONSUMO = {
  cliente: { select: { nome: true } },
  produto: { select: { nome: true } },
  sala: { select: { nome: true } },
  formaPagamento: { select: { nome: true } },
  criadoPor: { select: { nome: true } },
} as const;

/** O consumo como a tela de correcao o recebe. */
export async function lerConsumoParaCorrigir(
  id: string,
): Promise<Resultado<ConsumoParaCorrigir>> {
  const consumo = await prisma.consumoDoEmporio.findUnique({
    where: { id },
    include: {
      ...INCLUIR_O_CONSUMO,
      cliente: {
        select: {
          nome: true,
          empresaId: true,
          telefones: { select: { telefone: true }, orderBy: { criadoEm: "asc" } },
        },
      },
      movimento: { select: { criadoEm: true } },
    },
  });

  if (!consumo) {
    return { ok: false, falha: NAO_ENCONTRADO };
  }

  return {
    ok: true,
    dados: {
      ...paraTela(consumo),
      salaId: consumo.salaId,
      formaPagamentoId: consumo.formaPagamentoId,
      clienteTelefones:
        consumo.cliente?.telefones.map((ligado) => ligado.telefone) ?? [],
      avisoDoDemonstrativo: await avisoDeDocumentoEnviado(consumo),
      avisoDaContagem: consumo.movimento
        ? await avisoDeContagemDepois(
            consumo.produtoId,
            consumo.movimento.criadoEm,
          )
        : null,
    },
  };
}

/**
 * Este consumo ja entrou num demonstrativo ENVIADO?
 *
 * Os demonstrativos nao guardam os identificadores dos consumos — eles congelam
 * o total na emissao. Entao a pergunta possivel e esta: existe documento
 * enviado que cobre o dia deste consumo, no nome da pessoa OU da empresa dela?
 * O da empresa junta os consumos de todos os funcionarios, e olhar so o da
 * pessoa calaria o aviso justamente nas faturas maiores.
 *
 * SO O "NA MENSALIDADE" entra em documento: o pago na hora nunca foi cobrado
 * por ali, e avisar seria mentira.
 */
async function avisoDeDocumentoEnviado(consumo: {
  clienteId: string | null;
  momento: ConsumoLancado["momento"];
  consumidoEm: Date;
  cliente: { empresaId: string | null } | null;
}): Promise<string | null> {
  if (!consumo.clienteId || consumo.momento !== "NA_MENSALIDADE") {
    return null;
  }

  const dia = new Date(`${dataLocalDe(consumo.consumidoEm)}T00:00:00.000Z`);
  const empresaId = consumo.cliente?.empresaId;

  const enviado = await prisma.demonstrativo.findFirst({
    where: {
      OR: [
        { clienteId: consumo.clienteId },
        ...(empresaId ? [{ empresaId }] : []),
      ],
      enviadoEm: { not: null },
      de: { lte: dia },
      ate: { gte: dia },
    },
    select: { id: true },
  });

  return enviado
    ? "Este consumo já entrou num demonstrativo ENVIADO ao cliente. O documento" +
        " enviado não muda — ele congela na emissão —, então corrigir aqui faz o" +
        " sistema discordar da conta que o cliente recebeu. Para acertar a" +
        " cobrança, emita um documento novo do mesmo período."
    : null;
}

/**
 * A prateleira ja foi contada depois deste lancamento?
 *
 * A contagem acerta o estoque com um AJUSTE. Se ela veio depois do lancamento
 * errado, o ajuste JA compensou o erro — e corrigir agora o compensa de novo,
 * para o outro lado. A proxima contagem conserta, mas ate la o numero engana.
 */
async function avisoDeContagemDepois(
  produtoId: string,
  lancadoEm: Date,
): Promise<string | null> {
  const contado = await prisma.itemDaContagem.findFirst({
    where: { produtoId, contagem: { criadoEm: { gt: lancadoEm } } },
    select: { contagemId: true },
  });

  return contado
    ? "Este produto já foi contado depois deste lançamento. Se você mudar o" +
        " produto ou a quantidade, ou apagar, conte a prateleira de novo para" +
        " o estoque ficar certo."
    : null;
}

/** Monta o consumo no formato que as telas do emporio ja conhecem. */
function paraTela(consumo: {
  id: string;
  clienteId: string | null;
  produtoId: string;
  quantidade: number;
  precoUnitario: { toFixed: (casas: number) => string };
  valor: { toFixed: (casas: number) => string };
  consumidoEm: Date;
  momento: ConsumoLancado["momento"];
  cliente: { nome: string } | null;
  produto: { nome: string };
  sala: { nome: string } | null;
  formaPagamento: { nome: string } | null;
  criadoPor: { nome: string } | null;
}): ConsumoLancado {
  return {
    id: consumo.id,
    clienteId: consumo.clienteId,
    clienteNome: consumo.cliente?.nome ?? null,
    produtoId: consumo.produtoId,
    produtoNome: consumo.produto.nome,
    quantidade: consumo.quantidade,
    precoUnitario: consumo.precoUnitario.toFixed(2),
    valor: consumo.valor.toFixed(2),
    dia: dataLocalDe(consumo.consumidoEm),
    hora: horaLocalDe(consumo.consumidoEm),
    sala: consumo.sala?.nome ?? null,
    momento: consumo.momento,
    formaPagamento: consumo.formaPagamento?.nome ?? null,
    lancadoPor: consumo.criadoPor?.nome ?? null,
  };
}

// -----------------------------------------------------------------------------
// O retrato congelado, que e a evidencia
// -----------------------------------------------------------------------------

/** O consumo como ele fica GRAVADO no Historico de acoes. */
type RetratoDoConsumo = {
  produto: string;
  cliente: string;
  quantidade: number;
  dia: string;
  hora: string;
  valor: string;
  momento: string;
  formaPagamento: string | null;
  sala: string | null;
};

/**
 * CONGELADO no momento da acao, nunca recalculado na leitura.
 *
 * Mesma razao do retrato da reserva excluida: o consumo apagado nao existe
 * mais para ser consultado, e o cliente dele pode ter sido desligado depois.
 * Montar a frase na hora de LER deixaria o historico em branco justamente no
 * caso que mais importa.
 */
function retratoDoConsumo(consumo: ConsumoLancado): RetratoDoConsumo {
  return {
    produto: consumo.produtoNome,
    cliente: consumo.clienteNome ?? "avulso",
    quantidade: consumo.quantidade,
    dia: consumo.dia,
    hora: consumo.hora,
    valor: consumo.valor,
    momento:
      consumo.momento === "NA_HORA" ? "pago na hora" : "na mensalidade",
    formaPagamento: consumo.formaPagamento,
    sala: consumo.sala,
  };
}

/** "3× Kit Kat · Maria Silva · 14/12 09:40 · R$ 19,50 · pago na hora (Pix)". */
function frasePara(retrato: RetratoDoConsumo): string {
  const dia = retrato.dia.split("-").reverse().slice(0, 2).join("/");
  const forma = retrato.formaPagamento ? ` (${retrato.formaPagamento})` : "";

  return (
    `${retrato.quantidade}× ${retrato.produto} · ${retrato.cliente} · ` +
    `${dia} ${retrato.hora} · R$ ${retrato.valor.replace(".", ",")} · ` +
    `${retrato.momento}${forma}`
  );
}

// -----------------------------------------------------------------------------
// Corrigir
// -----------------------------------------------------------------------------

/** O resultado de uma correcao. */
export type ConsumoCorrigido = {
  consumo: ConsumoLancado;
  /**
   * Nulo quando o caixa foi refeito. Texto quando nao deu: a correcao esta
   * salva, mas a linha do dia no Financeiro ficou com o valor velho, e isso
   * NAO pode passar calado — o caixa estaria afirmando um dinheiro que a
   * correcao acabou de desmentir.
   */
  avisoDoCaixa: string | null;
};

const AVISO_DO_CAIXA =
  "A mudança foi salva, mas a linha deste dia no Financeiro não foi refeita." +
  " Abra Financeiro → Contas e confira o valor do dia.";

/**
 * CORRIGE UM CONSUMO JA LANCADO, com as tres pontas de uma vez.
 *
 * Aceita trocar tudo: produto, cliente, dia, hora, quantidade, sala e a forma
 * de fechar. As conferencias sao as MESMAS do lancamento — ver
 * "conferirDadosDoConsumo" —, de proposito: escritas duas vezes, a correcao
 * acabaria aceitando o que o lancamento recusa.
 */
export async function editarConsumo(
  id: string,
  entrada: DadosPedidosDoConsumo,
  usuario: Operador,
): Promise<Resultado<ConsumoCorrigido>> {
  const atual = await prisma.consumoDoEmporio.findUnique({
    where: { id },
    include: {
      ...INCLUIR_O_CONSUMO,
      produto: { select: { nome: true, controle: true } },
      movimento: { select: { id: true } },
    },
  });

  if (!atual) {
    return { ok: false, falha: NAO_ENCONTRADO };
  }

  // O QUE JA ESTAVA NO LANCAMENTO CONTINUA VALENDO, mesmo desligado depois:
  // sem isto, corrigir a hora de um consumo antigo seria recusado por causa do
  // produto, que nao e o que a pessoa esta tentando mudar.
  const conferido = await conferirDadosDoConsumo(entrada, {
    produtoId: atual.produtoId,
    clienteId: atual.clienteId,
    formaPagamentoId: atual.formaPagamentoId,
  });

  if (!conferido.ok) {
    return conferido;
  }

  const recusa = recusaDaBaixaPerdida(atual);

  if (recusa) {
    return { ok: false, falha: recusa };
  }

  return gravarACorrecao(atual, conferido.dados, usuario);
}

/**
 * A BAIXA NO ESTOQUE SUMIU: nao da para corrigir sem ela.
 *
 * Um consumo de produto com estoque tem de ter a baixa dele amarrada. Quando
 * nao tem, e lancamento antigo que a migracao de 28/12/2026 nao conseguiu
 * religar sem ambiguidade. Corrigir assim mesmo criaria uma SEGUNDA baixa ao
 * lado da que esta solta por ai, e o estoque cairia em dobro — com as duas
 * linhas parecendo certas.
 */
function recusaDaBaixaPerdida(atual: {
  produto: { controle: TipoDeControle };
  movimento: { id: string } | null;
}): Falha | null {
  if (atual.produto.controle !== TipoDeControle.ESTOQUE || atual.movimento) {
    return null;
  }

  return {
    motivo:
      "Este é um lançamento antigo e o sistema não consegue dizer qual baixa" +
      " no estoque veio dele, então corrigi-lo faria o estoque cair duas vezes." +
      " Apague este lançamento, faça outro no lugar e conte a prateleira de" +
      " novo — a contagem acerta a diferença.",
    codigo: "SEM_BAIXA_LIGADA",
  };
}

/** O consumo como ele esta no banco, com o que a correcao precisa saber. */
type ConsumoAtual = Parameters<typeof paraTela>[0] & {
  salaId: string | null;
  formaPagamentoId: string | null;
  produto: { nome: string; controle: TipoDeControle };
  movimento: { id: string } | null;
};

/** O que vai gravado no consumo depois da correcao. */
type ConsumoNovo = Awaited<ReturnType<typeof conferirDadosDoConsumo>> extends
  | { ok: true; dados: infer D }
  | { ok: false; falha: Falha }
  ? D
  : never;

/**
 * O PRECO: congelado, menos quando o produto muda.
 *
 * Corrigir a hora ou a quantidade mantem o preco do lancamento — recalcular
 * pelo de hoje faria uma correcao de digitacao num consumo de mes passado
 * remarcar o valor sozinha. Trocando o PRODUTO, o congelado era de outra
 * barrinha e nao serve: vale o preco de hoje do produto novo.
 */
function precoDaCorrecao(atual: ConsumoAtual, novo: ConsumoNovo): string {
  return novo.produto.id === atual.produtoId
    ? atual.precoUnitario.toFixed(2)
    : novo.produto.preco;
}

/** Nada mudou de verdade? */
function nadaMudou(atual: ConsumoAtual, novo: ConsumoNovo): boolean {
  return (
    atual.produtoId === novo.produto.id &&
    atual.clienteId === (novo.cliente?.id ?? null) &&
    atual.quantidade === novo.quantidade &&
    atual.consumidoEm.getTime() === novo.quando.getTime() &&
    atual.salaId === novo.salaId &&
    atual.momento === novo.momento &&
    atual.formaPagamentoId === novo.formaPagamentoId
  );
}

/**
 * Acerta a BAIXA NO ESTOQUE junto com o consumo.
 *
 * Quatro casos, e tres deles sao faceis de esquecer: trocar uma barrinha por um
 * cafe tem de APAGAR a baixa (contador nao tem estoque), trocar um cafe por
 * uma barrinha tem de CRIAR uma, e trocar barrinha por barrinha tem de mudar
 * de produto. Sem isso o estoque de um produto ficaria baixo para sempre e o
 * do outro alto, e so a contagem da prateleira acusaria — dias depois.
 */
async function acertarABaixa(
  tx: Parameters<typeof registrarAcao>[0],
  atual: ConsumoAtual,
  novo: ConsumoNovo,
): Promise<void> {
  const temEstoque = novo.produto.controle === TipoDeControle.ESTOQUE;

  if (!temEstoque) {
    if (atual.movimento) {
      await tx.movimentoDeEstoque.delete({ where: { id: atual.movimento.id } });
    }
    return;
  }

  const dados = {
    produtoId: novo.produto.id,
    quantidade: -novo.quantidade,
    motivo: motivoDaVenda(novo.cliente?.nome ?? null),
  };

  if (atual.movimento) {
    // ATUALIZA NO LUGAR, sem mexer em "criadoEm": apagar e recriar jogaria a
    // linha para o alto do extrato, e a equipe leria como se a venda tivesse
    // acontecido agora.
    await tx.movimentoDeEstoque.update({
      where: { id: atual.movimento.id },
      data: dados,
    });
    return;
  }

  await tx.movimentoDeEstoque.create({
    data: { ...dados, tipo: TipoMovimentoEstoque.VENDA, consumoId: atual.id },
  });
}

/**
 * A TROCA EM SI: o consumo, a baixa no estoque e a evidencia, numa transacao.
 *
 * O "antes" chega pronto de quem chamou porque ele tem de ser lido ANTES do
 * update — depois dele a linha antiga nao existe mais para ser retratada.
 */
async function trocarOConsumo(
  atual: ConsumoAtual,
  novo: ConsumoNovo,
  usuario: Operador,
  antes: RetratoDoConsumo,
) {
  const precoUnitario = precoDaCorrecao(atual, novo);
  const centavos = Math.round(Number(precoUnitario) * 100) * novo.quantidade;

  return prisma.$transaction(async (tx) => {
    const consumo = await tx.consumoDoEmporio.update({
      where: { id: atual.id },
      data: {
        clienteId: novo.cliente?.id ?? null,
        produtoId: novo.produto.id,
        quantidade: novo.quantidade,
        precoUnitario,
        valor: (centavos / 100).toFixed(2),
        consumidoEm: novo.quando,
        salaId: novo.salaId,
        momento: novo.momento,
        formaPagamentoId: novo.formaPagamentoId,
      },
      include: INCLUIR_O_CONSUMO,
    });

    await acertarABaixa(tx, atual, novo);

    const depois = retratoDoConsumo(paraTela(consumo));

    await registrarAcao(tx, {
      tipo: TipoDeAcao.CONSUMO_EDITADO,
      resumo: `Consumo corrigido: ${frasePara(antes)} → ${frasePara(depois)}`,
      dados: { antes, depois },
      usuario,
    });

    return consumo;
  });
}

/**
 * Grava a correcao, a evidencia e refaz o caixa dos dias envolvidos.
 *
 * CORRECAO QUE NAO CORRIGE NADA NAO VIRA REGISTRO: abrir a tela e salvar sem
 * mexer em nada sujaria o historico com uma linha que nao conta nada — mesma
 * razao de a contagem nao gerar movimento quando a diferenca e zero.
 */
async function gravarACorrecao(
  atual: ConsumoAtual,
  novo: ConsumoNovo,
  usuario: Operador,
): Promise<Resultado<ConsumoCorrigido>> {
  const antes = retratoDoConsumo(paraTela(atual));

  if (nadaMudou(atual, novo)) {
    return {
      ok: true,
      dados: { consumo: paraTela(atual), avisoDoCaixa: null },
    };
  }

  const gravado = await trocarOConsumo(atual, novo, usuario, antes);

  const refeito = await refazerOCaixa([
    { dia: antes.dia, contava: atual.momento === "NA_HORA" },
    { dia: dataLocalDe(novo.quando), contava: novo.momento === "NA_HORA" },
  ]);

  return {
    ok: true,
    dados: {
      consumo: paraTela(gravado),
      avisoDoCaixa: refeito ? null : AVISO_DO_CAIXA,
    },
  };
}

/**
 * Refaz a linha do caixa dos dias que a correcao tocou.
 *
 * SAO DOIS DIAS quando a equipe muda a data: o dia de onde o consumo saiu
 * precisa encolher tanto quanto o dia para onde ele foi precisa crescer.
 * Refazendo so o novo, o dinheiro apareceria DUAS vezes no caixa.
 *
 * So entra o dia em que havia ou passou a haver dinheiro "na hora": o
 * NA_MENSALIDADE nao mora no caixa, ele vai no demonstrativo.
 */
async function refazerOCaixa(
  dias: { dia: string; contava: boolean }[],
): Promise<boolean> {
  const aRefazer = [
    ...new Set(dias.filter((item) => item.contava).map((item) => item.dia)),
  ];

  for (const dia of aRefazer) {
    try {
      // A RECUSA TAMBEM CONTA como "nao refez": sem a categoria "Emporio" a
      // sincronizacao devolve ok:false sem levantar erro nenhum, e o caixa
      // ficaria com o valor velho em silencio.
      const refeito = await sincronizarEmporioDoDia(dia, null);

      if (!refeito.ok) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

// -----------------------------------------------------------------------------
// As conferencias que as duas correcoes compartilham
// -----------------------------------------------------------------------------

/**
 * O motivo escrito.
 *
 * "obrigatorio" e verdadeiro so ao APAGAR: ali o registro no Historico de
 * acoes e a UNICA prova de que a linha existiu. Na correcao nao e — o
 * antes-e-depois ja esta nos dados, e pedir texto a cada clique faria a equipe
 * escrever "a" para passar da tela.
 */
function recusaDoMotivo(motivo: string, obrigatorio: boolean): Falha | null {
  if (obrigatorio && !motivo) {
    return {
      motivo: "Escreva por que este lançamento está sendo apagado.",
      codigo: "MOTIVO_OBRIGATORIO",
    };
  }

  if (motivo.length > MOTIVO_MAXIMO) {
    return {
      motivo: `O motivo passa de ${MOTIVO_MAXIMO} caracteres.`,
      codigo: "MOTIVO_LONGO",
    };
  }

  return null;
}

/** Quantidade sempre inteira e maior que zero — o sinal sai do tipo. */
function recusaDaQuantidade(quantidade: number): Falha | null {
  return Number.isInteger(quantidade) && quantidade > 0
    ? null
    : {
        motivo: "A quantidade precisa ser um número inteiro maior que zero.",
        codigo: "QUANTIDADE_INVALIDA",
      };
}

// -----------------------------------------------------------------------------
// Apagar
// -----------------------------------------------------------------------------

/**
 * APAGA UM CONSUMO lancado por engano, com motivo obrigatorio.
 *
 * POR QUE APAGAR EXISTE, ALEM DE CORRIGIR: nao da para corrigir uma linha
 * DUPLICADA ate ela sumir. E zerar a quantidade nao serve — o banco recusa
 * (trava "consumo_quantidade_positiva"), e com razao: um consumo de zero
 * unidades nao quer dizer nada.
 *
 * O MOTIVO E OBRIGATORIO porque aqui o registro no Historico de acoes e a
 * UNICA prova de que este consumo existiu. Na correcao nao e: la o
 * antes-e-depois ja esta nos dados, e pedir texto a cada clique faria a equipe
 * escrever "a" para passar da tela.
 *
 * A BAIXA NO ESTOQUE SOME JUNTO, em cascata (ver a chave "consumo_id"), e e
 * assim que a unidade volta para a prateleira: neste sistema o estoque e a
 * soma dos movimentos.
 */
export async function excluirConsumo(
  id: string,
  entrada: { motivo: string; usuario: Operador },
): Promise<Resultado<{ avisoDoCaixa: string | null }>> {
  const motivo = entrada.motivo.trim();
  const torto = recusaDoMotivo(motivo, true);

  if (torto) {
    return { ok: false, falha: torto };
  }

  const consumo = await prisma.consumoDoEmporio.findUnique({
    where: { id },
    include: INCLUIR_O_CONSUMO,
  });

  if (!consumo) {
    return { ok: false, falha: NAO_ENCONTRADO };
  }

  const retrato = retratoDoConsumo(paraTela(consumo));

  await prisma.$transaction(async (tx) => {
    // REGISTRO E EXCLUSAO NA MESMA TRANSACAO. Gravando por fora, uma falha no
    // meio deixaria o consumo apagado sem registro nenhum — exatamente o que
    // esta evidencia existe para impedir.
    await registrarAcao(tx, {
      tipo: TipoDeAcao.CONSUMO_EXCLUIDO,
      resumo: `Consumo apagado: ${frasePara(retrato)}`,
      dados: retrato,
      usuario: entrada.usuario,
      motivo,
    });

    await tx.consumoDoEmporio.delete({ where: { id } });
  });

  const refeito = await refazerOCaixa([
    { dia: retrato.dia, contava: consumo.momento === "NA_HORA" },
  ]);

  return {
    ok: true,
    dados: { avisoDoCaixa: refeito ? null : AVISO_DO_CAIXA },
  };
}

// -----------------------------------------------------------------------------
// Corrigir uma reposicao ou uma perda
// -----------------------------------------------------------------------------

/**
 * CORRIGE UMA REPOSICAO OU UMA PERDA.
 *
 * O caso do dono: chegaram 12 aguas e a recepcionista digitou 21. Nao mexe em
 * dinheiro nenhum — reposicao so registra quantidade, por decisao de
 * 12/11/2026 — entao nao ha caixa nem cobranca para refazer aqui.
 *
 * A QUANTIDADE CHEGA SEMPRE POSITIVA e quem poe o sinal e o TIPO, igual no
 * lancamento. O banco confere que os dois combinam (trava
 * "movimento_sinal_do_tipo"): uma reposicao negativa diminuiria o estoque ao
 * ser somada, e o numero continuaria parecendo certo.
 */
export async function editarMovimento(
  id: string,
  entrada: { produtoId: string; quantidade: number; motivo?: string | null },
  usuario: Operador,
): Promise<Resultado<{ estoque: number }>> {
  const movimento = await prisma.movimentoDeEstoque.findUnique({
    where: { id },
    select: {
      id: true,
      tipo: true,
      quantidade: true,
      motivo: true,
      produtoId: true,
      produto: { select: { nome: true } },
    },
  });

  if (!movimento) {
    return { ok: false, falha: NAO_ENCONTRADO };
  }

  const recusa = recusaDoTipo(movimento.tipo);

  if (recusa) {
    return { ok: false, falha: recusa };
  }

  return gravarOMovimento(movimento, entrada, usuario);
}

/**
 * Que movimentos NAO se corrigem por aqui, e por que cada um.
 *
 * VENDA: ela e a sombra de um consumo. Mexer so nela deixaria o consumo
 * dizendo "3 Kit Kat" e o estoque dizendo "2" — e o cliente continuaria sendo
 * cobrado pelos 3. Corrige-se pelo consumo, que acerta as tres pontas.
 *
 * AJUSTE: ele NASCEU da contagem do dia, e a ficha guarda o "esperado"
 * congelado de cada linha. Corrigindo o ajuste a mao, a ficha passaria a
 * contar uma historia diferente do extrato. Conserta-se contando de novo — a
 * contagem e autocorretiva de proposito.
 */
function recusaDoTipo(tipo: TipoMovimentoEstoque): Falha | null {
  if (tipo === TipoMovimentoEstoque.VENDA) {
    return {
      motivo:
        "Esta linha veio de um consumo. Use o botão de corrigir o consumo:" +
        " assim o preço, a cobrança e o estoque mudam juntos.",
      codigo: "CORRIJA_PELO_CONSUMO",
    };
  }

  if (tipo === TipoMovimentoEstoque.AJUSTE) {
    return {
      motivo:
        "Esta linha nasceu da contagem do dia e não se corrige à mão. Para" +
        " acertar o estoque, faça uma contagem nova — ela se corrige sozinha.",
      codigo: "CORRIJA_CONTANDO",
    };
  }

  return null;
}

/** O movimento como ele esta, para o retrato de antes. */
type MovimentoAtual = {
  id: string;
  tipo: TipoMovimentoEstoque;
  quantidade: number;
  motivo: string | null;
  produtoId: string;
  produto: { nome: string };
};

/** "+12 Água · chegou mercadoria", a frase que vai no historico. */
function fraseDoMovimento(retrato: {
  quantidade: number;
  produto: string;
  motivo: string | null;
}): string {
  const sinal = retrato.quantidade > 0 ? "+" : "";
  const porque = retrato.motivo ? ` · ${retrato.motivo}` : "";

  return `${sinal}${retrato.quantidade} ${retrato.produto}${porque}`;
}

/** Confere o produto e a quantidade, grava e registra a evidencia. */
async function gravarOMovimento(
  movimento: MovimentoAtual,
  entrada: { produtoId: string; quantidade: number; motivo?: string | null },
  usuario: Operador,
): Promise<Resultado<{ estoque: number }>> {
  const motivo = entrada.motivo?.trim() || null;
  const torto =
    recusaDaQuantidade(entrada.quantidade) ??
    recusaDoMotivo(motivo ?? "", false);

  if (torto) {
    return { ok: false, falha: torto };
  }

  const produto = await prisma.produto.findUnique({
    where: { id: entrada.produtoId },
    select: { id: true, nome: true, ativo: true, controle: true },
  });

  const recusa = recusaDoProduto(produto, movimento.produtoId);

  if (!produto || recusa) {
    return { ok: false, falha: recusa ?? NAO_ENCONTRADO };
  }

  // O SINAL SAI DO TIPO, nunca da tela. Reposicao entra, perda sai.
  const quantidade =
    movimento.tipo === TipoMovimentoEstoque.REPOSICAO
      ? entrada.quantidade
      : -entrada.quantidade;

  const antes = {
    produto: movimento.produto.nome,
    quantidade: movimento.quantidade,
    motivo: movimento.motivo,
  };
  const depois = { produto: produto.nome, quantidade, motivo };

  await trocarOMovimento(movimento.id, antes, { ...depois, produtoId: produto.id }, usuario);

  return { ok: true, dados: { estoque: await estoqueDe(produto.id) } };
}

/**
 * O estoque de um produto: a soma dos movimentos dele.
 *
 * Na correcao, e o do produto NOVO. Trocando o produto da linha os DOIS
 * estoques mudam; a tela recarrega a lista inteira depois de salvar e ve os
 * dois, e este numero e o do produto que a pessoa acabou de escolher.
 */
async function estoqueDe(produtoId: string): Promise<number> {
  const soma = await prisma.movimentoDeEstoque.aggregate({
    where: { produtoId },
    _sum: { quantidade: true },
  });

  return soma._sum.quantidade ?? 0;
}

type RetratoDoMovimento = {
  produto: string;
  quantidade: number;
  motivo: string | null;
};

/** A troca e a evidencia, na mesma transacao. */
async function trocarOMovimento(
  id: string,
  antes: RetratoDoMovimento,
  novo: RetratoDoMovimento & { produtoId: string },
  usuario: Operador,
): Promise<void> {
  const { produtoId, ...depois } = novo;

  if (JSON.stringify(antes) === JSON.stringify(depois)) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.movimentoDeEstoque.update({
      where: { id },
      data: {
        produtoId,
        quantidade: depois.quantidade,
        motivo: depois.motivo,
      },
    });

    await registrarAcao(tx, {
      tipo: TipoDeAcao.MOVIMENTO_EDITADO,
      resumo:
        `Movimento corrigido: ${fraseDoMovimento(antes)} → ` +
        fraseDoMovimento(depois),
      dados: { antes, depois },
      usuario,
    });
  });
}

/**
 * O produto desligado vale quando ja era o da linha; produto NOVO tem de estar
 * ligado. E cafe nao recebe reposicao: a maquina tem contador, nao estoque.
 */
function recusaDoProduto(
  produto: { ativo: boolean; controle: TipoDeControle; id: string } | null,
  produtoAtualId: string,
): Falha | null {
  if (produto?.id === produtoAtualId) {
    return null;
  }

  if (!produto?.ativo) {
    return {
      motivo: "Produto não encontrado ou desligado.",
      codigo: "NAO_ENCONTRADO",
    };
  }

  return produto.controle === TipoDeControle.ESTOQUE
    ? null
    : {
        motivo:
          "Este produto é medido pelo contador da máquina e não tem estoque.",
        codigo: "SEM_ESTOQUE",
      };
}
