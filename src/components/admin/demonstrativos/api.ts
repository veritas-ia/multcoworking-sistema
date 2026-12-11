/** Conversa da tela de demonstrativos com o servidor. */
import { pedir } from "@/components/admin/configuracoes/api";

export type ItemDoDemonstrativo = {
  dia: string;
  sala: string;
  pessoa: string;
  inicio: string;
  fim: string;
  horas: number;
};

export type LinhaExtra = { descricao: string; valor: string };

/**
 * O EMPÓRIO do período, somado pelo sistema.
 *
 * ELE FALTAVA NESTE TIPO até 11/12/2026, e a consequência era silenciosa: a
 * tela somava horas + linhas digitadas e dizia um "Valor total" MENOR que o
 * do PDF e o do documento salvo, que já incluíam o empório. Dois totais do
 * mesmo documento na mão da mesma pessoa.
 */
export type LinhaDoEmporio = {
  descricao: string;
  itens: { produto: string; quantidade: number; valor: string }[];
  valorCentavos: number;
};

/**
 * UM CANCELAMENTO COBRADO no período (09/12/2026).
 *
 * Não é hora usada: soma no total, mas fica fora das horas e não consome a
 * cota do plano — a pessoa não usou a sala.
 */
export type LinhaDeCancelamento = {
  /** O dia da RESERVA cancelada, não o do cancelamento. */
  dia: string;
  sala: string;
  inicio: string;
  fim: string;
  percentual: number;
  valorCentavos: number;
};

export type Demonstrativo = {
  id: string | null;
  clienteId: string | null;
  empresaId: string | null;
  clienteNome: string;
  porPessoa: { nome: string; horas: number }[];
  de: string;
  ate: string;
  valorHora: string | null;
  /** Horas inclusas na mensalidade. NULA = sem cota, tudo cobrado. */
  cotaHoras: number | null;
  /** Quantas horas couberam na cota — já pagas na mensalidade. */
  horasNaCota: number;
  /** Quantas sobraram para cobrar. Sem cota, é igual ao total. */
  horasCobradas: number;
  itens: ItemDoDemonstrativo[];
  porSala: { sala: string; horas: number }[];
  horas: number;
  /** Nulo quando não houve consumo no período. */
  emporio: LinhaDoEmporio | null;
  /** Vazio é o caso normal. */
  cancelamentos: LinhaDeCancelamento[];
  linhasExtras: LinhaExtra[];
  valorDasHorasCentavos: number;
  valorDosCancelamentosCentavos: number;
  valorDasLinhasCentavos: number;
  totalCalculadoCentavos: number;
  totalAjustado: string | null;
  totalCentavos: number;
  enviadoEm: string | null;
};

export type DemonstrativoNaLista = {
  id: string;
  clienteNome: string;
  de: string;
  ate: string;
  horas: number;
  totalCentavos: number;
  enviadoEm: string | null;
};

/**
 * A pré-visualização, montada a partir das reservas. NÃO grava nada: a gestão
 * mexe no período e no preço à vontade antes de salvar.
 */
export function previsualizar(
  entrada: {
    clienteId?: string | null;
    empresaId?: string | null;
    de: string;
    ate: string;
    valorHora?: string;
    /** Vazio = a gestão apagou de propósito; ausente = vale a do contrato. */
    cotaHoras?: string;
  },
  sinal?: AbortSignal,
): Promise<{ demonstrativo: Demonstrativo }> {
  const busca = new URLSearchParams({ de: entrada.de, ate: entrada.ate });

  if (entrada.clienteId) {
    busca.set("clienteId", entrada.clienteId);
  }
  if (entrada.empresaId) {
    busca.set("empresaId", entrada.empresaId);
  }

  // VAZIO TAMBEM VAI, e e diferente de nao mandar: nao mandar pede o preco
  // cadastrado do cliente (para a tela sugerir), e mandar vazio diz que a
  // gestao apagou o campo de proposito.
  if (entrada.valorHora !== undefined) {
    busca.set("valorHora", entrada.valorHora);
  }

  // A COTA SEGUE A MESMA MECÂNICA de três estados do preço, e pela mesma
  // razão: sem ela, apagar o campo não teria efeito — ele se preencheria de
  // novo sozinho com a cota do contrato a cada atualização da prévia.
  if (entrada.cotaHoras !== undefined) {
    busca.set("cotaHoras", entrada.cotaHoras);
  }

  return pedir(`/api/admin/demonstrativos?${busca}`, { signal: sinal });
}

export function listarEmitidos(
  dono?: { clienteId?: string | null; empresaId?: string | null },
  sinal?: AbortSignal,
): Promise<{ emitidos: DemonstrativoNaLista[] }> {
  const busca = new URLSearchParams();

  if (dono?.clienteId) {
    busca.set("clienteId", dono.clienteId);
  }
  if (dono?.empresaId) {
    busca.set("empresaId", dono.empresaId);
  }

  return pedir(`/api/admin/demonstrativos?${busca}`, { signal: sinal });
}

export function salvarDemonstrativo(entrada: {
  id?: string | null;
  clienteId?: string | null;
  empresaId?: string | null;
  de: string;
  ate: string;
  valorHora: string | null;
  cotaHoras: number | null;
  linhasExtras: LinhaExtra[];
  totalAjustado: string | null;
  lembrarPreco: boolean;
}): Promise<{ demonstrativo: Demonstrativo }> {
  return pedir("/api/admin/demonstrativos", {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

export function enviarPeloWhatsapp(
  id: string,
  telefone: string,
): Promise<{ mensagem: string }> {
  return pedir(`/api/admin/demonstrativos/${id}/enviar`, {
    method: "POST",
    body: JSON.stringify({ telefone }),
  });
}

/** O endereço do PDF. A tela abre numa aba nova para o navegador baixar. */
export function enderecoDoPdf(id: string): string {
  return `/api/admin/demonstrativos/${id}/pdf`;
}
