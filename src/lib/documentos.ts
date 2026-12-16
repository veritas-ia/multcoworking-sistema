/**
 * CPF, CNPJ, CEP E CONTATO DA FICHA CADASTRAL.
 *
 * MÓDULO PURO, sem banco: é a mesma conta no servidor e na tela, e é a única.
 * Duas contas do mesmo número são o começo de dois resultados que discordam.
 *
 * POR QUE OS DÍGITOS VERIFICADORES SÃO CONFERIDOS, e a chave Pix não é: a
 * chave Pix pode ser CNPJ, CPF, telefone, e-mail ou aleatória, e recusar o
 * formato faria o sistema impedir uma chave que funciona. CPF e CNPJ, não: têm
 * tamanho fixo e dois dígitos que se calculam a partir dos outros. Um número
 * errado de um dígito **não dá erro em lugar nenhum** — vai para o contrato e
 * para a nota fiscal, e quem descobre é a contabilidade meses depois.
 *
 * O QUE FICA GUARDADO SÃO SÓ OS DÍGITOS. A pontuação é enfeite de leitura, e
 * guardá-la faria o mesmo CNPJ virar dois ("62.540.019/0001-88" e
 * "62540019000188") sem ninguém perceber.
 */

/** Tira tudo que não for dígito. */
export function somenteDigitos(bruto: string): string {
  return bruto.replace(/\D/g, "");
}

/**
 * O dígito verificador de um pedaço de CPF ou CNPJ.
 *
 * É a mesma conta nos dois: soma cada dígito pelo peso dele, tira o resto da
 * divisão por 11, e resto menor que 2 vira zero.
 */
function digitoVerificador(digitos: string, pesos: number[]): number {
  const soma = pesos.reduce(
    (total, peso, indice) => total + Number(digitos[indice]) * peso,
    0,
  );
  const resto = soma % 11;

  return resto < 2 ? 0 : 11 - resto;
}

/** "11111111111" e afins: passam na conta e não são documento de ninguém. */
function todosIguais(digitos: string): boolean {
  return new Set(digitos).size === 1;
}

/**
 * Um CPF de verdade: 11 dígitos, os dois últimos conferindo.
 *
 * "00000000000" e os outros dez repetidos são RECUSADOS de propósito: a conta
 * dos dígitos fecha neles, e eles são justamente o que alguém digita para
 * passar de um campo obrigatório.
 */
export function cpfValido(bruto: string): boolean {
  const d = somenteDigitos(bruto);

  if (d.length !== 11 || todosIguais(d)) {
    return false;
  }

  const primeiro = digitoVerificador(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const segundo = digitoVerificador(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);

  return Number(d[9]) === primeiro && Number(d[10]) === segundo;
}

/** Um CNPJ de verdade: 14 dígitos, os dois últimos conferindo. */
export function cnpjValido(bruto: string): boolean {
  const d = somenteDigitos(bruto);

  if (d.length !== 14 || todosIguais(d)) {
    return false;
  }

  const primeiro = digitoVerificador(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const segundo = digitoVerificador(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);

  return Number(d[12]) === primeiro && Number(d[13]) === segundo;
}

/** O CEP: oito dígitos, e mais nada. Não há dígito verificador em CEP. */
export function cepValido(bruto: string): boolean {
  return somenteDigitos(bruto).length === 8;
}

/** "62540019000188" -> "62.540.019/0001-88". Entrada torta volta como veio. */
export function cnpjVisivel(guardado: string): string {
  const d = somenteDigitos(guardado);

  return d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : guardado;
}

/** "12345678901" -> "123.456.789-01". Entrada torta volta como veio. */
export function cpfVisivel(guardado: string): string {
  const d = somenteDigitos(guardado);

  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
    : guardado;
}

/** "17012340" -> "17012-340". Entrada torta volta como veio. */
export function cepVisivel(guardado: string): string {
  const d = somenteDigitos(guardado);

  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : guardado;
}

/**
 * Um telefone de CONTATO da ficha, que NÃO é o telefone de identidade.
 *
 * Esta é a diferença que importa: o telefone da reserva é identidade — ele
 * agrupa o cliente, recebe a confirmação e os lembretes, e por isso é validado
 * com rigor (`normalizarTelefone` exige celular de 9 dígitos). O "TELEFONE
 * FIXO" da ficha é um recado escrito no papel: tem 8 dígitos, às vezes é um
 * ramal, e passá-lo pela mesma validação o recusaria.
 *
 * Então aqui a regra é só de tamanho: 8 a 13 dígitos. Guardar só os dígitos
 * mantém o mesmo número de virar dois por causa de pontuação.
 */
export function contatoValido(bruto: string): boolean {
  const d = somenteDigitos(bruto);

  return d.length >= 8 && d.length <= 13;
}

/**
 * Um e-mail com cara de e-mail.
 *
 * A conferência é FROUXA de propósito: as regras de verdade de um endereço de
 * e-mail aceitam coisas que ninguém escreve, e uma expressão rigorosa recusaria
 * endereços que funcionam. O que isto pega é o erro comum — faltou o arroba,
 * faltou o ponto, ficou espaço no meio.
 */
export function emailValido(bruto: string): boolean {
  const limpo = bruto.trim();

  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(limpo) && limpo.length <= 120;
}
