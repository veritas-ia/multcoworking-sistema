import { z } from "zod";

import { MomentoDoPagamento } from "@/lib/emporio";

export const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * O que a tela manda, ao LANCAR e ao CORRIGIR um consumo.
 *
 * REPARE NO QUE NAO ESTA AQUI: o VALOR. Ele e calculado no servidor, a partir
 * do preco do produto. Aceitar o total de quem chama devolveria exatamente o
 * problema que este lancamento veio resolver — um numero digitado que ninguem
 * confere.
 *
 * Fora do route.ts porque ele so pode exportar os metodos HTTP.
 */
export const CorpoDoConsumo = z.object({
  /**
   * O CADASTRO, nunca um nome digitado. NULO e o lancamento avulso — e tem de
   * vir ESCRITO: ausente e recusado, senao uma tela que esquecesse o campo
   * lancaria tudo como avulso, sem erro nenhum.
   */
  clienteId: z.string({ message: "Escolha o cliente." }).min(1, "Escolha o cliente.").nullable(),
  produtoId: z.string().min(1, "Escolha o produto."),
  quantidade: z.number().int().positive("A quantidade precisa ser maior que zero."),
  /** O dia da FICHA, não o do lançamento. */
  dia: z.string().regex(DIA, "Use a data no formato AAAA-MM-DD."),
  hora: z
    .string()
    .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "Use a hora como 09:40."),
  salaId: z.string().min(1).nullish(),
  momento: z.enum([
    MomentoDoPagamento.NA_HORA,
    MomentoDoPagamento.NA_MENSALIDADE,
  ]),
  formaPagamentoId: z.string().min(1).nullish(),
});
