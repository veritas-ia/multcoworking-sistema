/**
 * O que as telas do financeiro recebem do servidor.
 *
 * Declarado aqui, e nao importado de "@/lib/financeiro", pela mesma razao que
 * a agenda e o emporio fazem igual: aquele modulo fala com o Prisma, e o tipo
 * que a tela precisa e so o formato do JSON que chega.
 */

export type TipoDeLancamento = "ENTRADA" | "SAIDA";

/**
 * Os tres estados que a equipe le.
 *
 * NENHUM DELES ESTA GRAVADO NO BANCO: o servidor os calcula a partir do
 * vencimento e da data de pagamento. A tela recebe pronto e NAO refaz a
 * conta — o navegador do operador pode estar em outro fuso, e aí ela mostraria
 * uma conta atrasada que não está (ou o contrário).
 */
export type SituacaoDoLancamento = "PAGO" | "PENDENTE" | "ATRASADO";

export type CategoriaNaTela = {
  id: string;
  nome: string;
  tipo: TipoDeLancamento;
  slug: string;
  ativa: boolean;
  ordem: number;
  /** Quantos lançamentos apontam para ela. A tela avisa antes de desligar. */
  lancamentos: number;
};

export type FornecedorNaTela = {
  id: string;
  nome: string;
  ativo: boolean;
  observacao: string | null;
  lancamentos: number;
};

export type LancamentoNaTela = {
  id: string;
  descricao: string;
  /** Em reais, com duas casas. Toda soma na tela passa por centavos. */
  valor: string;
  /** O lado, que vem da categoria — nunca do sinal do valor. */
  tipo: TipoDeLancamento;
  categoria: { id: string; nome: string };
  cliente: { id: string; nome: string } | null;
  empresa: { id: string; nome: string } | null;
  fornecedor: { id: string; nome: string } | null;
  formaPagamento: { id: string; nome: string } | null;
  /** "AAAA-MM-DD" no relógio de São Paulo. */
  vencimento: string;
  pagoEm: string | null;
  situacao: SituacaoDoLancamento;
  diasDeAtraso: number;
  observacao: string | null;
  lancadoPor: string | null;
  criadoEm: string;
  /** De onde a linha veio. Ver "OrigemDaLinha". */
  origem: OrigemDaLinha;
};

/**
 * DE ONDE A LINHA VEIO.
 *
 * MANUAL      — alguém digitou. Editável à vontade.
 * RESERVA     — nasceu do "Recebi no balcão", na agenda.
 * EMPORIO     — resume o consumo pago na hora de um dia.
 * MENSALIDADE — a cobrança do mês de um contrato de espaço mensal.
 *
 * A tela usa isto para NÃO oferecer "Corrigir" nem mexer no pagamento de uma
 * linha automática: ela é espelho da origem, e editar o espelho faria o
 * financeiro mostrar um valor e o relatório outro — a doença da planilha, onde
 * o total digitado dizia R$ 3.033 e as linhas somavam R$ 3.023.
 *
 * QUEM RECUSA DE VERDADE É O SERVIDOR ("recusaDeLinhaAutomatica"): esconder o
 * botão não para quem manda o pedido direto. Aqui é só para a pessoa não
 * tentar e levar um erro no meio do caminho.
 *
 * O "MENSALIDADE" FALTAVA AQUI até 01/12/2026, e a falha era silenciosa: a
 * cobrança do mensalista caía no "senão" do empório e a tela a etiquetava
 * como "do empório", mandando corrigir um consumo que não existe.
 */
export type OrigemDaLinha = "MANUAL" | "RESERVA" | "EMPORIO" | "MENSALIDADE";

/** Somado no SERVIDOR, em centavos. A tela só formata. */
export type ResumoDoPeriodo = {
  entradasCentavos: number;
  saidasCentavos: number;
  saldoCentavos: number;
  aReceberCentavos: number;
  aPagarCentavos: number;
  atrasadoAReceberCentavos: number;
  atrasadoAPagarCentavos: number;
  quantas: number;
};

export type FormaDePagamento = { id: string; nome: string; ativa: boolean };

export type EspacoNaTela = {
  id: string;
  nome: string;
  ativo: boolean;
  ordem: number;
  observacao: string | null;
  /** Quantos contratos apontam para ele. A tela avisa antes de desligar. */
  contratos: number;
  /**
   * Se há contrato VIGENTE nele, HOJE.
   *
   * Decidido pelo servidor, no relógio de São Paulo: um espaço cujo contrato
   * terminou em março está LIVRE, e mostrá-lo como ocupado faria a equipe
   * deixar de alugá-lo.
   */
  ocupado: boolean;
};

export type ContratoNaTela = {
  id: string;
  /** Quem paga. Exatamente um dos dois, nunca os dois. */
  cliente: { id: string; nome: string } | null;
  empresa: { id: string; nome: string } | null;
  espaco: { id: string; nome: string } | null;
  valorMensal: string;
  diaVencimento: number;
  /** Horas de sala inclusas. NULO = sem cota, toda hora é cobrada. */
  cotaHoras: number | null;
  inicio: string;
  fim: string | null;
  ativo: boolean;
  observacao: string | null;
  /** Se gera cobrança hoje. Vem do SERVIDOR — a tela não refaz conta de fuso. */
  vigente: boolean;
  cobrancas: number;
};

/** O que a geração do mês devolve. A equipe precisa saber o que NÃO entrou. */
export type RelatorioDaGeracao = {
  competencia: string;
  criadas: number;
  /** Já existiam — gerar de novo não cobra em dobro. */
  jaExistiam: number;
  pulados: { contratoId: string; quem: string; motivo: string }[];
  totalCentavos: number;
};

export type EmpresaParaEscolher = { id: string; nome: string; ativa: boolean };

// -----------------------------------------------------------------------------
// O painel (Fase 16, Parte E)
// -----------------------------------------------------------------------------

export type FatiaDoPainel = {
  categoria: string;
  centavos: number;
  /** Quantas linhas somaram nela — a equipe pergunta "de quantas contas?". */
  quantas: number;
};

export type MesDoPainel = {
  competencia: string;
  entradasCentavos: number;
  saidasCentavos: number;
  resultadoCentavos: number;
};

/** Quanto um produto do empório vendeu no mês. */
export type FatiaDoEmporio = {
  produtoId: string;
  produto: string;
  /** Unidades vendidas, somando as duas formas de fechar. */
  quantidade: number;
  centavos: number;
  /** O que JÁ ENTROU no caixa: o consumo pago na hora. */
  centavosNaHora: number;
  /** O que vai no demonstrativo do mensalista, e ainda não entrou no caixa. */
  centavosNaMensalidade: number;
};

export type PainelFinanceiro = {
  competencia: string;
  competenciaAnterior: string;
  /** O caixa do mês: só o que entrou e saiu DE VERDADE. */
  entradasCentavos: number;
  saidasCentavos: number;
  resultadoCentavos: number;
  /**
   * A margem em porcentagem, com uma casa. NULA quando não entrou nada —
   * "margem de 0%" é outra informação, e dividir por zero daria Infinity.
   */
  margem: number | null;
  anterior: {
    entradasCentavos: number;
    saidasCentavos: number;
    resultadoCentavos: number;
  };
  /** A inadimplência olha TODO o passado, não só o mês escolhido. */
  atrasadoAReceberCentavos: number;
  atrasadoAPagarCentavos: number;
  quantasAtrasadasAReceber: number;
  quantasAtrasadasAPagar: number;
  entradasPorCategoria: FatiaDoPainel[];
  saidasPorCategoria: FatiaDoPainel[];
  /**
   * O que o EMPÓRIO vendeu no mês, produto a produto, do que mais saiu para o
   * que menos saiu. Não sai do caixa: lá o empório é uma linha por dia e por
   * forma de pagamento, e não conhece produto nenhum.
   */
  emporioPorProduto: FatiaDoEmporio[];
  /** Os últimos meses. O mês escolhido é o último da lista. */
  evolucao: MesDoPainel[];
  projecao: {
    competencia: string;
    aReceberCentavos: number;
    aPagarCentavos: number;
  }[];
};
