/** Conversa da agenda do painel com o servidor. */
import { ErroDaApi } from "@/components/reserva/api";

import type { ItemDaAgenda, ReservaDetalhada, ResumoDaSerie } from "./tipos";

type CorpoDeErro = { erro?: string; codigo?: string };

function lerErro(corpo: unknown): CorpoDeErro {
  return typeof corpo === "object" && corpo !== null ? (corpo as CorpoDeErro) : {};
}

async function pedir<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;

  try {
    resposta = await fetch(caminho, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ErroDaApi(0, "Não conseguimos falar com o servidor. Verifique sua conexão.");
  }

  const corpo: unknown = await resposta.json().catch(() => null);

  if (!resposta.ok) {
    const { erro, codigo } = lerErro(corpo);
    throw new ErroDaApi(
      resposta.status,
      erro ?? "Algo deu errado por aqui. Tente de novo.",
      codigo ?? null,
    );
  }

  return corpo as T;
}

export function buscarAgendaAdmin(
  entrada: { de: string; ate: string; salaId?: string },
  sinal?: AbortSignal,
): Promise<{ itens: ItemDaAgenda[] }> {
  const busca = new URLSearchParams({ de: entrada.de, ate: entrada.ate });
  if (entrada.salaId) {
    busca.set("salaId", entrada.salaId);
  }
  return pedir(`/api/admin/agenda?${busca}`, { signal: sinal });
}

export function buscarReserva(
  id: string,
  sinal?: AbortSignal,
): Promise<ReservaDetalhada> {
  return pedir(`/api/admin/reservas/${id}`, { signal: sinal });
}

export function criarNaRecepcao(entrada: {
  salaId: string;
  /** O identificador da area de atuacao. Obrigatorio. */
  profissaoId: string;
  /** A empresa mensalista, ou nulo. So afeta o relatorio. */
  empresaId?: string | null;
  telefone: string;
  nome: string;
  data: string;
  inicio: string;
  fim: string;
  /** O cadastro escolhido na busca, quando houve escolha. */
  clienteId?: string | null;
}): Promise<{ id: string }> {
  return pedir("/api/admin/reservas", {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

export function editarCadastroDaReserva(
  id: string,
  entrada: { nome: string; telefone: string },
): Promise<{ id: string }> {
  return pedir(`/api/admin/reservas/${id}`, {
    method: "PATCH",
    body: JSON.stringify(entrada),
  });
}

/**
 * Muda o status da reserva NA MAO.
 *
 * Tres caminhos com nome, e nao uma lista solta de status: marcar como
 * concluida uma reserva de amanha faria o sistema dizer que algo que nao
 * aconteceu, aconteceu. O servidor confere de novo.
 */
export function mudarStatusDaReserva(
  id: string,
  mudanca: "CONCLUIR" | "REABRIR" | "DESFAZER_CANCELAMENTO",
): Promise<{ id: string; status: string }> {
  return pedir(`/api/admin/reservas/${id}/status`, {
    method: "POST",
    body: JSON.stringify({ mudanca }),
  });
}

/**
 * EXCLUI a reserva de vez — para lancamento errado.
 *
 * O motivo e obrigatorio: a reserva some, e o registro no historico de acoes
 * passa a ser a unica prova de que ela existiu.
 */
export function excluirReservaComoAdmin(
  id: string,
  motivo: string,
): Promise<{ id: string; resumo: string }> {
  return pedir(`/api/admin/reservas/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ motivo }),
  });
}

/**
 * CANCELA a reserva pelo painel.
 *
 * `pedidoEm` e QUANDO O CLIENTE PEDIU, no relogio de Sao Paulo
 * ("2026-12-11T10:30"), para a cobranca sair da faixa certa quando a recepcao
 * registra o cancelamento depois. Ausente = agora.
 */
export function cancelarComoAdmin(
  id: string,
  pedidoEm?: string,
): Promise<{ id: string }> {
  return pedir(`/api/admin/reservas/${id}/cancelar`, {
    method: "POST",
    body: JSON.stringify(pedidoEm ? { pedidoEm } : {}),
  });
}

/**
 * DISPENSA a cobranca de um cancelamento.
 *
 * O motivo e obrigatorio: daqui a seis meses ninguem lembra por que aquela
 * cliente nao foi cobrada, e sem explicacao o relatorio pareceria dizer que o
 * coworking perdoa todo mundo.
 */
export function dispensarCobranca(
  id: string,
  motivo: string,
): Promise<{ id: string; valorDispensado: string }> {
  return pedir(`/api/admin/reservas/${id}/dispensar-cobranca`, {
    method: "POST",
    body: JSON.stringify({ motivo }),
  });
}

export function reagendarComoAdmin(
  id: string,
  entrada: { salaId: string; data: string; inicio: string; fim: string },
): Promise<{ id: string }> {
  return pedir(`/api/admin/reservas/${id}/reagendar`, {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

/**
 * As areas de atuacao, para o campo do balcao.
 *
 * Reaproveita a rota publica de proposito: e a mesma lista que o cliente ve,
 * e duas rotas devolvendo a mesma coisa acabariam discordando.
 */
export function buscarProfissoesAtivas(sinal?: AbortSignal): Promise<{
  profissoes: { id: string; nome: string; bloqueada: boolean; avisoBloqueio: string }[];
}> {
  return pedir("/api/publico/profissoes", { signal: sinal });
}

/**
 * As empresas mensalistas ativas, para o campo do balcao.
 *
 * Reaproveita a rota publica de proposito: e a mesma lista que o cliente ve
 * no site, e duas rotas devolvendo a mesma coisa acabariam discordando.
 */
export function buscarEmpresasAtivas(
  sinal?: AbortSignal,
): Promise<{ empresas: { id: string; nome: string }[] }> {
  return pedir("/api/publico/empresas", { signal: sinal });
}

/**
 * O nome e a empresa que este telefone usou na ultima reserva. Nulos se
 * nunca reservou.
 */
export function buscarNomeDoCliente(
  telefone: string,
  sinal?: AbortSignal,
): Promise<{ nome: string | null; empresa: { id: string; nome: string } | null }> {
  return pedir(`/api/admin/clientes?telefone=${encodeURIComponent(telefone)}`, {
    signal: sinal,
  });
}

export type ClienteConhecido = {
  id: string;
  nome: string;
  /**
   * Os telefones do cadastro. PODE SER VAZIO: é o cliente que só tem reserva
   * lançada no telefone do balcão e nunca deixou o número dele.
   */
  telefones: string[];
  outrosNomes: string[];
  reservas: number;
  ultimaReserva: string | null;
  /** A empresa em que esta pessoa trabalha, quando há uma. */
  empresa: { id: string; nome: string } | null;
};

/**
 * Procura quem ja reservou, por um pedaco do nome ou do telefone.
 *
 * E o caminho inverso do "buscarNomeDoCliente": ali a recepcao tem o numero e
 * quer o nome; aqui ela tem o nome e quer o numero. Sem isto, quando ela nao
 * tem o telefone do cliente na mao, acaba lancando a reserva no numero da
 * propria recepcao — e o cliente nunca recebe lembrete nenhum.
 */
export function procurarClientes(
  termo: string,
  sinal?: AbortSignal,
): Promise<{ clientes: ClienteConhecido[] }> {
  return pedir(`/api/admin/clientes?q=${encodeURIComponent(termo)}`, { signal: sinal });
}

/**
 * Estica o termino porque o cliente ficou mais tempo.
 *
 * Devolve a quebra do valor para a tela poder mostrar de onde veio a
 * diferenca, em vez de so trocar o numero.
 */
export function esticarTermino(
  id: string,
  entrada: { data: string; fim: string },
): Promise<{
  id: string;
  fim: string;
  valor: string;
  valorAnterior: string;
  valorExtra: string;
  minutosExtras: number;
}> {
  return pedir(`/api/admin/reservas/${id}/estender`, {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

// -----------------------------------------------------------------------------
// Bloqueios (Fase 9)
// -----------------------------------------------------------------------------

export type ReservaNoCaminho = {
  id: string;
  sala: string;
  nomeCliente: string;
  telefone?: string;
  data: string;
  inicio: string;
  fim: string;
  status?: string;
};

export type BloqueioDetalhado = {
  id: string;
  salaId: string;
  sala: string;
  data: string;
  dataFim: string;
  inicio: string;
  fim: string;
  motivo: string | null;
  grupoId: string | null;
  /** Quantas salas o feriado cobre. 1 = bloqueio de uma sala so. */
  salasNoGrupo: number;
};

export type DadosDoBloqueio = {
  salaIds: string[];
  data: string;
  dataFim?: string;
  inicio: string;
  fim: string;
  motivo?: string;
};

/** Quais reservas atrapalhariam este bloqueio. Consultado ANTES de tentar. */
export function conferirBloqueio(
  entrada: Omit<DadosDoBloqueio, "motivo">,
  sinal?: AbortSignal,
): Promise<{ reservas: ReservaNoCaminho[] }> {
  const busca = new URLSearchParams({
    data: entrada.data,
    inicio: entrada.inicio,
    fim: entrada.fim,
  });
  if (entrada.dataFim) {
    busca.set("dataFim", entrada.dataFim);
  }
  for (const salaId of entrada.salaIds) {
    busca.append("salaId", salaId);
  }
  return pedir(`/api/admin/bloqueios?${busca}`, { signal: sinal });
}

export function criarBloqueio(
  entrada: DadosDoBloqueio,
): Promise<{ grupoId: string; ids: string[]; salas: string[] }> {
  return pedir("/api/admin/bloqueios", {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

export function buscarBloqueio(
  id: string,
  sinal?: AbortSignal,
): Promise<BloqueioDetalhado> {
  return pedir(`/api/admin/bloqueios/${id}`, { signal: sinal });
}

export function editarBloqueio(
  id: string,
  entrada: { data: string; dataFim?: string; inicio: string; fim: string; motivo?: string },
): Promise<{ id: string }> {
  return pedir(`/api/admin/bloqueios/${id}`, {
    method: "PATCH",
    body: JSON.stringify(entrada),
  });
}

/** "oGrupoInteiro" apaga o feriado em todas as salas de uma vez. */
export function removerBloqueio(
  id: string,
  oGrupoInteiro = false,
): Promise<{ removidos: number }> {
  return pedir(`/api/admin/bloqueios/${id}${oGrupoInteiro ? "?grupo=1" : ""}`, {
    method: "DELETE",
  });
}

// -----------------------------------------------------------------------------
// Recorrencias (Fase 9, parte 2)
// -----------------------------------------------------------------------------

export type OcorrenciaPulada = {
  data: string;
  tipo: "DIA_FECHADO" | "CONFLITO";
  motivo: string;
};

export type RelatorioDaSerie = {
  recorrenciaId: string;
  /** "toda terça e quarta", "a última sexta de cada mês"... */
  resumo: string;
  criadas: { id: string; data: string }[];
  puladas: OcorrenciaPulada[];
};

export type DadosDaSerie = {
  salaId: string;
  /** A area de atuacao, perguntada uma vez para a serie. */
  profissaoId: string;
  /** A empresa mensalista da serie, perguntada uma vez. */
  empresaId?: string | null;
  telefone: string;
  nome: string;
  inicio: string;
  fim: string;
  diasDaSemana: number[];
  frequencia: "SEMANAL" | "QUINZENAL" | "MENSAL";
  semanaDoMes?: number | null;
  dataInicio: string;
  dataFim: string;
};

export function criarSerie(entrada: DadosDaSerie): Promise<RelatorioDaSerie> {
  return pedir("/api/admin/recorrencias", {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

export function buscarSerie(
  id: string,
  sinal?: AbortSignal,
): Promise<ResumoDaSerie> {
  return pedir(`/api/admin/recorrencias/${id}`, { signal: sinal });
}

export function cancelarSerie(id: string): Promise<{ canceladas: number }> {
  return pedir(`/api/admin/recorrencias/${id}/cancelar`, { method: "POST" });
}

/**
 * A recepcao RECEBEU o pagamento desta reserva no balcao.
 *
 * NAO E AUTOMATICO de proposito: o sistema nao tem como saber que alguem pagou
 * R$ 40 no balcao. E o mensalista nao e marcado aqui — ele paga no fim do mes
 * pelo demonstrativo, e marcar os dois contaria o mesmo dinheiro duas vezes.
 *
 * Chamar duas vezes nao cria duas linhas no caixa.
 */
export function registrarRecebimento(
  reservaId: string,
  entrada?: { formaPagamentoId?: string | null },
): Promise<{ lancamento: { id: string; valor: string } }> {
  return pedir(`/api/admin/reservas/${reservaId}/recebimento`, {
    method: "POST",
    body: JSON.stringify(entrada ?? {}),
  });
}

/**
 * A RESERVA MUDOU DEPOIS DE PAGA, e o cliente acertou a diferenca no balcao.
 *
 * NAO MANDA VALOR, de proposito: quem calcula a diferenca e o servidor,
 * olhando a reserva e o que ja entrou no caixa. Mandar o numero da tela
 * devolveria o total digitado sem conferencia que isto veio resolver.
 */
export function registrarComplemento(
  reservaId: string,
  entrada?: { formaPagamentoId?: string | null },
): Promise<{ lancamento: { id: string; valor: string } }> {
  return pedir(`/api/admin/reservas/${reservaId}/recebimento/complemento`, {
    method: "POST",
    body: JSON.stringify(entrada ?? {}),
  });
}

/** Desfaz o recebimento. A acao fica registrada no historico. */
export function desfazerRecebimento(reservaId: string): Promise<{ ok: true }> {
  return pedir(`/api/admin/reservas/${reservaId}/recebimento`, {
    method: "DELETE",
  });
}
