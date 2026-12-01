/**
 * OS CAMPOS DO DOCUMENTO, num lugar só (01/12/2026).
 *
 * POR QUE ISTO EXISTE
 *
 * A tela do controle de horas guardava cada campo do documento num estado
 * SOLTO. A função que limpa a escolha zerava o preço combinado, o total
 * ajustado e as linhas extras — e ESQUECIA a cota de horas.
 *
 * O estrago: abrir um mensalista com cota de 15 h deixava o campo com "15";
 * trocar para um cliente sem contrato mantinha o "15" na tela, e o "Salvar"
 * gravava o documento desse cliente com 15 horas de desconto. Deixava de
 * cobrar horas que deviam ser cobradas, e ninguém via — nem na tela, nem no
 * documento, que sai coerente consigo mesmo.
 *
 * A DOENÇA É O ESQUECIMENTO, não a cota. Por isso os campos passaram a viver
 * juntos: trocar de dono devolve o objeto INTEIRO ao início, e não há mais um
 * campo avulso para alguém deixar para trás. Um campo novo acrescentado ao
 * tipo nasce zerado junto, e o teste percorre todos sem precisar ser editado.
 *
 * Mora aqui, e não dentro do componente, pelo mesmo motivo de "menu-admin.ts"
 * e "manifesto.ts": a tela é um arquivo .tsx, que a suíte de testes não
 * consegue abrir. Em TypeScript puro a regra fica testada.
 */
import type { LinhaExtra } from "@/lib/demonstrativos";

/**
 * Tudo que a equipe digita e que vale para UM documento, de UM dono.
 *
 * O período (de/ate) NÃO entra de propósito: ele costuma ser o mesmo quando a
 * equipe passa de um cliente para o outro no fechamento do mês, e zerá-lo
 * obrigaria a redigitar as datas a cada troca.
 */
export type CamposDoDocumento = {
  /** O preço combinado por hora. Vazio = vale o valor de cada reserva. */
  valorHora: string;
  /** As horas inclusas na mensalidade. Vazio = sem cota, cobra tudo. */
  cotaHoras: string;
  /** O total escrito à mão, para renegociação. Vazio = vale o calculado. */
  totalAjustado: string;
  /** Posições, impressões e o que mais for cobrado fora das horas. */
  linhas: LinhaExtra[];
};

export const CAMPOS_DO_DOCUMENTO_VAZIOS: CamposDoDocumento = {
  valorHora: "",
  cotaHoras: "",
  totalAjustado: "",
  linhas: [],
};

/**
 * O estado dos campos quando a equipe troca o dono do documento.
 *
 * Devolve uma CÓPIA, nunca a constante: as linhas extras são uma lista que a
 * tela altera no lugar, e entregar sempre o mesmo objeto faria o documento
 * seguinte nascer com as linhas do anterior dentro — o mesmo defeito, por
 * outra porta.
 */
export function aoTrocarDeDono(): CamposDoDocumento {
  return { ...CAMPOS_DO_DOCUMENTO_VAZIOS, linhas: [] };
}
