/**
 * COMO A TELA DE CLIENTES AGRUPA a lista por empresa.
 *
 * ARQUIVO `.ts` SEM JSX, de propósito: o Vitest não consegue abrir um `.tsx`
 * neste projeto (o Next exige `jsx: "preserve"`), e estas três regras precisam
 * de teste — errar qualquer uma delas não dá erro nenhum, só deixa gente no
 * grupo errado na tela. Mesma razão de `metadados.ts` e `manifesto.ts`.
 */
import { vincularClienteAEmpresa, type ClienteDoPainel, type EmpresaParaAgrupar } from "./api";

/**
 * Agrupa os clientes por empresa, na ordem em que as empresas vêm.
 *
 * A EMPRESA SEM NINGUÉM CONTINUA NA LISTA, e isso é necessário: é dentro dela
 * que fica o botão de acrescentar a primeira pessoa. Escondendo as vazias, uma
 * empresa recém-cadastrada não teria por onde receber gente.
 */
export function agruparPorEmpresa(
  clientes: ClienteDoPainel[],
  empresas: EmpresaParaAgrupar[],
): { empresa: EmpresaParaAgrupar; pessoas: ClienteDoPainel[] }[] {
  return empresas.map((empresa) => ({
    empresa,
    pessoas: clientes.filter((cliente) => cliente.empresa?.id === empresa.id),
  }));
}

/**
 * Quem ainda não está em empresa nenhuma — a lista de trabalho da equipe.
 *
 * QUEM ESTÁ NUMA EMPRESA DESLIGADA NÃO ENTRA AQUI. O vínculo continua existindo,
 * e tratá-lo como "sem empresa" faria a equipe pôr a pessoa noutra empresa
 * achando que ela não tinha nenhuma — as horas passadas dela iriam para a fatura
 * errada, caladas.
 */
export function semEmpresa(clientes: ClienteDoPainel[]): ClienteDoPainel[] {
  return clientes.filter((cliente) => cliente.empresa === null);
}

/** Vincular, com a mensagem pronta para o aviso da tela. */
export async function vincular(
  clienteId: string,
  empresaId: string | null,
): Promise<string> {
  await vincularClienteAEmpresa(clienteId, empresaId);
  return empresaId ? "Pessoa vinculada à empresa." : "Pessoa tirada da empresa.";
}
