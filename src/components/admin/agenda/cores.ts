/**
 * Cores da agenda.
 *
 * So a paleta do CLAUDE.md, com uma excecao consciente: cancelada usa o
 * vermelho de erro que ja existe (--destructive) e concluida usa cinza. As
 * quatro situacoes tambem se distinguem por TEXTURA e TEXTO, nunca so por cor
 * — quem nao enxerga bem cores continua conseguindo ler a agenda.
 */
export type EstiloDoItem = {
  caixa: string;
  rotulo: string;
};

const POR_STATUS: Record<string, EstiloDoItem> = {
  CONFIRMADA: {
    caixa: "border-black bg-brand text-black",
    rotulo: "Confirmada",
  },
  REAGENDADA: {
    // Mesma familia da confirmada (esta ativa), com borda tracejada para
    // dizer "esta foi remarcada" sem depender de enxergar a cor.
    caixa: "border-black border-dashed bg-brand/60 text-black",
    rotulo: "Remarcada",
  },
  CANCELADA: {
    caixa: "border-destructive bg-bg-primary text-text-secondary line-through",
    rotulo: "Cancelada",
  },
  /*
   * CANCELAMENTO COBRADO (09/12/2026). Pedido do dono, com as palavras dele:
   * "se eu entro as 21h e cancelo, o meu nome fica la, Vinicius, e vai ficar
   * em vermelho".
   *
   * Diferente da cancelada comum: fundo vermelho claro, borda grossa e o nome
   * SEM risco. O risco diz "isto nao vale mais"; aqui ainda vale — ha dinheiro
   * a receber, e e o unico bloco cancelado que a equipe precisa ver. A
   * situacao continua nao dependendo so da cor: o bloco escreve "Cancelada ·
   * cobrar" e a frase com a hora e o valor aparece dentro dele.
   */
  CANCELADA_COBRADA: {
    caixa: "border-destructive border-2 bg-destructive/10 text-destructive",
    rotulo: "Cancelada · cobrar",
  },
  /*
   * A cobranca foi DISPENSADA. Fica visivel, porque a equipe precisa ver que
   * aquele cancelamento foi dentro do prazo de cobranca — mas sem o vermelho
   * forte: nao ha mais nada a receber, e pintar igual faria a recepcao cobrar
   * de novo quem a propria equipe perdoou.
   */
  CANCELADA_DISPENSADA: {
    caixa: "border-destructive border-dashed bg-bg-primary text-text-secondary",
    rotulo: "Cancelada · dispensada",
  },
  CONCLUIDA: {
    caixa: "border-border bg-bg-secondary text-text-secondary",
    rotulo: "Concluída",
  },
};

const BLOQUEIO: EstiloDoItem = {
  caixa:
    "border-text-primary bg-[repeating-linear-gradient(45deg,#E5E5E5_0px,#E5E5E5_6px,#F7F7F7_6px,#F7F7F7_12px)] text-text-primary",
  rotulo: "Bloqueio",
};

/**
 * A cor da SALA, para o fundo do bloco na agenda.
 *
 * So vale para reserva ATIVA. Cancelada e concluida continuam apagadas, e
 * bloqueio continua com a textura listrada: pintar tudo com a cor da sala
 * faria as quatro situacoes virarem a mesma coisa aos olhos.
 *
 * A situacao NUNCA depende so da cor — borda, textura e texto continuam
 * dizendo qual e (CLAUDE.md). A cor da sala responde outra pergunta: "de quem
 * e este bloco?".
 */
export function fundoDaSala(
  tipo: string,
  status: string | undefined,
  cor: string | undefined,
): { backgroundColor: string } | undefined {
  if (tipo !== "RESERVA" || !cor) {
    return undefined;
  }

  if (status !== "CONFIRMADA" && status !== "REAGENDADA") {
    return undefined;
  }

  return { backgroundColor: cor };
}

/**
 * O estilo de um bloco da agenda.
 *
 * `cancelamento` separa os tres cancelamentos que existem agora: o cobrado
 * (vermelho forte), o dispensado (apagado, mas visivel) e o de graca, que nem
 * chega aqui — ele e filtrado antes, porque o dono pediu que sumisse da vista.
 */
export function estiloDoItem(
  tipo: string,
  status?: string,
  cancelamento?: { dispensadoEm: string | null } | null,
): EstiloDoItem {
  if (tipo === "BLOQUEIO") {
    return BLOQUEIO;
  }

  if (status === "CANCELADA" && cancelamento) {
    return cancelamento.dispensadoEm
      ? POR_STATUS.CANCELADA_DISPENSADA
      : POR_STATUS.CANCELADA_COBRADA;
  }

  return POR_STATUS[status ?? ""] ?? POR_STATUS.CONFIRMADA;
}

/**
 * ESTE BLOCO APARECE NA AGENDA DO DIA?
 *
 * Pedido do dono (09/12/2026), com o exemplo dele: cancelando com folga, "vai
 * sumir do sistema... nem aparece como cancelado". Cancelamento cobrado FICA.
 *
 * `mostrarCanceladas` e a chavinha do dia. Ela existe porque o botao "Desfazer
 * cancelamento" so aparece clicando no bloco: sem ela, um cancelamento feito
 * por engano ficaria sem volta.
 */
export function apareceNaAgenda(
  item: { tipo: string; status?: string; cancelamento?: { dispensadoEm: string | null } | null },
  mostrarCanceladas: boolean,
): boolean {
  if (item.tipo !== "RESERVA" || item.status !== "CANCELADA") {
    return true;
  }

  return mostrarCanceladas || Boolean(item.cancelamento);
}

export function rotuloDoStatus(status: string): string {
  return POR_STATUS[status]?.rotulo ?? status;
}
