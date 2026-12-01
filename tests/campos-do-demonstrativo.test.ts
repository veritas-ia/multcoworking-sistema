/**
 * OS CAMPOS QUE PERTENCEM AO DONO DO DOCUMENTO (01/12/2026).
 *
 * POR QUE ISTO EXISTE, e é um defeito real que já aconteceu:
 *
 * A tela do controle de horas guardava cada campo do documento num estado
 * SOLTO — preço combinado, cota de horas, total ajustado, linhas extras — e a
 * função que limpava a escolha zerava três deles e **esquecia a cota**.
 *
 * O estrago: abrir a Toca (contrato de 15 h) deixava o campo com "15". Trocar
 * para um cliente SEM contrato mantinha o "15" na tela, e o "Salvar" gravava o
 * documento DESSE cliente com 15 horas de desconto — ou seja, deixava de
 * cobrar horas que deviam ser cobradas, e ninguém via.
 *
 * O esquecimento é a doença, não a cota. Por isso os campos passaram a viver
 * JUNTOS, num objeto só: trocar de dono devolve o objeto inteiro ao início, e
 * não há mais um campo avulso para alguém deixar para trás.
 */
import { describe, expect, it } from "vitest";

import {
  CAMPOS_DO_DOCUMENTO_VAZIOS,
  aoTrocarDeDono,
  type CamposDoDocumento,
} from "@/lib/campos-do-demonstrativo";

/** Uma tela com tudo preenchido, como fica depois de abrir um mensalista. */
const PREENCHIDO: CamposDoDocumento = {
  valorHora: "30,00",
  cotaHoras: "15",
  totalAjustado: "1500,00",
  linhas: [{ descricao: "Impressões", valor: "12,00" }],
};

describe("trocar de dono devolve o documento ao início", () => {
  /**
   * O CASO QUE DEU O DEFEITO: a cota de um cliente não pode sobrar na tela do
   * próximo. Era só este campo que escapava.
   */
  it("zera a cota de horas", () => {
    expect(aoTrocarDeDono().cotaHoras).toBe("");
  });

  it("zera o preço combinado", () => {
    expect(aoTrocarDeDono().valorHora).toBe("");
  });

  it("zera o total ajustado", () => {
    expect(aoTrocarDeDono().totalAjustado).toBe("");
  });

  it("zera as linhas extras", () => {
    expect(aoTrocarDeDono().linhas).toEqual([]);
  });

  /**
   * A PROVA QUE PEGA O PRÓXIMO CAMPO ESQUECIDO.
   *
   * Em vez de listar os campos à mão — que é como o defeito nasceu —, este
   * teste percorre TODOS os campos do documento e exige que nenhum sobreviva à
   * troca. Um campo novo que alguém acrescente ao tipo e esqueça de zerar cai
   * aqui, sem ninguém precisar lembrar de escrever um teste para ele.
   */
  it("nenhum campo do documento sobrevive à troca, seja qual for", () => {
    const depois = aoTrocarDeDono();

    for (const campo of Object.keys(PREENCHIDO) as (keyof CamposDoDocumento)[]) {
      expect(depois[campo]).toEqual(CAMPOS_DO_DOCUMENTO_VAZIOS[campo]);
      expect(depois[campo]).not.toEqual(PREENCHIDO[campo]);
    }
  });

  it("não devolve o mesmo objeto, para a tela não compartilhar estado", () => {
    const uma = aoTrocarDeDono();
    const outra = aoTrocarDeDono();

    uma.linhas.push({ descricao: "sujeira", valor: "1,00" });

    expect(outra.linhas).toEqual([]);
  });
});
