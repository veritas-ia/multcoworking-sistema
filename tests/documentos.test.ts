/**
 * CPF, CNPJ, CEP E CONTATO (16/12/2026).
 *
 * POR QUE ISTO TEM TESTE PROPRIO: um CPF ou CNPJ errado de UM digito nao da
 * erro em lugar nenhum. Ele e gravado, vai para o contrato e para a nota
 * fiscal, e quem descobre e a contabilidade meses depois. Os dois digitos do
 * fim existem exatamente para pegar esse erro — e so servem se a conta
 * estiver certa.
 *
 * Os numeros usados aqui sao os das fichas que o dono fotografou (o CNPJ da
 * Alvitre e o Pix da Mult), mais variacoes propositais de um digito.
 */
import { describe, expect, it } from "vitest";

import {
  cepValido,
  cepVisivel,
  cnpjValido,
  cnpjVisivel,
  contatoValido,
  cpfValido,
  cpfVisivel,
  emailValido,
  somenteDigitos,
} from "@/lib/documentos";

describe("CNPJ", () => {
  it("aceita os CNPJ reais das fichas, com e sem pontuação", () => {
    // Alvitre Engenharia, da ficha fotografada.
    expect(cnpjValido("62.540.019/0001-88")).toBe(true);
    expect(cnpjValido("62540019000188")).toBe(true);
    // A chave Pix da Mult, que está na plaquinha do empório.
    expect(cnpjValido("42.154.362/0001-87")).toBe(true);
  });

  it("recusa o mesmo CNPJ com um dígito trocado", () => {
    // É ISTO QUE A CONFERÊNCIA EXISTE PARA PEGAR: o erro de digitação que
    // passaria despercebido e iria para o contrato.
    expect(cnpjValido("62.540.019/0001-89")).toBe(false);
    expect(cnpjValido("62.540.018/0001-88")).toBe(false);
  });

  it("recusa tamanho errado e dígitos todos iguais", () => {
    expect(cnpjValido("6254001900018")).toBe(false);
    expect(cnpjValido("625400190001888")).toBe(false);
    expect(cnpjValido("")).toBe(false);
    // Passa na conta dos dígitos e não é documento de ninguém: é o que alguém
    // digita para escapar de um campo obrigatório.
    expect(cnpjValido("00000000000000")).toBe(false);
    expect(cnpjValido("11111111111111")).toBe(false);
  });

  it("escreve com pontuação e devolve torto como veio", () => {
    expect(cnpjVisivel("62540019000188")).toBe("62.540.019/0001-88");
    expect(cnpjVisivel("abc")).toBe("abc");
  });
});

describe("CPF", () => {
  it("aceita CPF válido com e sem pontuação", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("52998224725")).toBe(true);
  });

  it("recusa um dígito trocado, tamanho errado e repetidos", () => {
    expect(cpfValido("529.982.247-26")).toBe(false);
    expect(cpfValido("5299822472")).toBe(false);
    expect(cpfValido("00000000000")).toBe(false);
    expect(cpfValido("11111111111")).toBe(false);
  });

  it("escreve com pontuação", () => {
    expect(cpfVisivel("52998224725")).toBe("529.982.247-25");
    expect(cpfVisivel("")).toBe("");
  });
});

describe("CEP", () => {
  it("são oito dígitos, e CEP não tem dígito verificador", () => {
    // O CEP da Mult, do cabeçalho da ficha.
    expect(cepValido("17012-340")).toBe(true);
    expect(cepValido("17012340")).toBe(true);
    expect(cepValido("1701234")).toBe(false);
    expect(cepVisivel("17012340")).toBe("17012-340");
  });
});

describe("telefone de contato da ficha", () => {
  it("aceita fixo de 8 dígitos, que o telefone de identidade recusaria", () => {
    /*
     * A DIFERENÇA QUE IMPORTA: o telefone da reserva é IDENTIDADE — agrupa o
     * cliente, recebe a confirmação e os lembretes —, e por isso exige celular
     * de 9 dígitos. O "TELEFONE FIXO" da ficha é um recado escrito no papel.
     * Passá-lo pela validação de identidade o recusaria, e a equipe não teria
     * onde escrever o número que está no formulário.
     */
    expect(contatoValido("3223-4567")).toBe(true);
    expect(contatoValido("(14) 99617-3797")).toBe(true);
    expect(contatoValido("123456")).toBe(false);
    expect(contatoValido("")).toBe(false);
  });
});

describe("e-mail", () => {
  it("pega o erro comum e não recusa endereço que funciona", () => {
    expect(emailValido("financeiro@tocaimoveis.com.br")).toBe(true);
    expect(emailValido("joelma+nf@alvitre.eng.br")).toBe(true);
    expect(emailValido("sem-arroba.com")).toBe(false);
    expect(emailValido("sem@ponto")).toBe(false);
    expect(emailValido("com espaco@teste.com")).toBe(false);
  });
});

describe("somenteDigitos", () => {
  it("é o que fica guardado: o mesmo número nunca vira dois", () => {
    // Guardando a pontuação, "62.540.019/0001-88" e "62540019000188" seriam
    // duas empresas diferentes para o banco, sem ninguém perceber.
    expect(somenteDigitos("62.540.019/0001-88")).toBe("62540019000188");
    expect(somenteDigitos("(14) 99617-3797")).toBe("14996173797");
  });
});
