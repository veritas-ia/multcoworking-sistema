"use client";

import { Campo } from "@/components/ui/campo";
import { cepVisivel, cnpjVisivel, cpfVisivel } from "@/lib/documentos";

import type { ContratoDaEmpresa, FichaDaEmpresa } from "./api";

/** A ficha com tudo em texto, que é como o formulário a edita. */
export type FichaEmTexto = Record<keyof FichaDaEmpresa, string>;

/**
 * Os campos da ficha, na ORDEM DO PAPEL.
 *
 * A ordem não é enfeite: a recepcionista preenche com o formulário impresso na
 * frente, e qualquer outra ordem a faria procurar campo por campo. Os grupos
 * são os mesmos blocos da folha.
 */
export const BLOCOS_DA_FICHA: readonly {
  titulo: string;
  campos: readonly { campo: keyof FichaDaEmpresa; etiqueta: string; dica?: string }[];
}[] = [
  {
    titulo: "A empresa",
    campos: [
      { campo: "razaoSocial", etiqueta: "Razão social" },
      {
        campo: "cnpj",
        etiqueta: "CNPJ",
        dica: "Os dois últimos números são de controle: um dígito errado é recusado.",
      },
      { campo: "inscricaoEstadual", etiqueta: "Inscrição estadual" },
      { campo: "endereco", etiqueta: "Endereço" },
      { campo: "numero", etiqueta: "Número" },
      { campo: "bairro", etiqueta: "Bairro" },
      { campo: "cidade", etiqueta: "Cidade" },
      { campo: "cep", etiqueta: "CEP" },
    ],
  },
  {
    titulo: "Quem assina",
    campos: [
      { campo: "representanteNome", etiqueta: "Representante" },
      { campo: "representanteCpf", etiqueta: "CPF" },
      { campo: "representanteRg", etiqueta: "RG" },
      { campo: "representanteNacionalidade", etiqueta: "Nacionalidade" },
      { campo: "representanteEstadoCivil", etiqueta: "Estado civil" },
      { campo: "representanteEndereco", etiqueta: "Endereço" },
      { campo: "representanteNumero", etiqueta: "Número" },
      { campo: "representanteBairro", etiqueta: "Bairro" },
      { campo: "representanteCidade", etiqueta: "Cidade" },
      { campo: "representanteCep", etiqueta: "CEP" },
    ],
  },
  {
    titulo: "Contato",
    campos: [
      { campo: "celular", etiqueta: "Celular" },
      {
        campo: "telefoneFixo",
        etiqueta: "Telefone fixo",
        dica: "Aceita 8 dígitos: é um recado, não o telefone que recebe as mensagens.",
      },
      { campo: "email", etiqueta: "E-mail" },
      { campo: "observacoes", etiqueta: "Observações" },
    ],
  },
];

/** Todos os campos, numa lista só. */
export const CAMPOS_DA_FICHA = BLOCOS_DA_FICHA.flatMap((bloco) =>
  bloco.campos.map((campo) => campo.campo),
);

/** Como cada campo aparece no formulário: com pontuação, quando tem. */
const COMO_ESCREVER: Partial<Record<keyof FichaDaEmpresa, (guardado: string) => string>> = {
  cnpj: cnpjVisivel,
  cep: cepVisivel,
  representanteCpf: cpfVisivel,
  representanteCep: cepVisivel,
};

/**
 * A ficha do servidor vira texto editável.
 *
 * Os documentos ganham a pontuação na ida: o banco guarda "62540019000188" e a
 * pessoa precisa ler "62.540.019/0001-88". Na volta, quem tira a pontuação é o
 * servidor — a tela pode mandar como quiser.
 *
 * NULO VIRA VAZIO. É o que faz o campo em branco aparecer em branco, e é o
 * mesmo vazio que, ao salvar, apaga o que estava lá.
 */
export function fichaEmTexto(ficha: FichaDaEmpresa | null): FichaEmTexto {
  return Object.fromEntries(
    CAMPOS_DA_FICHA.map((campo) => {
      const guardado = ficha?.[campo] ?? "";
      const escrever = COMO_ESCREVER[campo];

      return [campo, guardado && escrever ? escrever(guardado) : guardado];
    }),
  ) as FichaEmTexto;
}

/** O formulário da ficha, nos blocos do papel. */
export function FormularioDaFicha({
  valores,
  aoMudar,
  desabilitado,
}: {
  valores: FichaEmTexto;
  aoMudar: (campo: keyof FichaDaEmpresa, valor: string) => void;
  desabilitado: boolean;
}) {
  return (
    <div className="flex flex-col gap-5">
      {BLOCOS_DA_FICHA.map((bloco) => (
        <div key={bloco.titulo} className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-text-primary">{bloco.titulo}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            {bloco.campos.map((item) => (
              <Campo
                key={item.campo}
                etiqueta={item.etiqueta}
                value={valores[item.campo]}
                maxLength={item.campo === "observacoes" ? 1000 : 160}
                disabled={desabilitado}
                dica={item.dica}
                onChange={(evento) => aoMudar(item.campo, evento.target.value)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** "2026-04-10" -> "10/04/2026". */
function dataVisivel(iso: string): string {
  return iso.split("-").reverse().join("/");
}

/**
 * O CARTÃO DA EMPRESA: o resumo que a equipe lê sem abrir nada.
 *
 * O VALOR DA MENSALIDADE SÓ APARECE PARA QUEM TEM O FINANCEIRO. Esta tela é
 * Configurações, aberta a quem não vê o Financeiro — e o valor dos contratos é
 * dinheiro. Quem não tem acesso vê QUE a empresa é mensalista e de qual espaço,
 * que é informação de trabalho, e lê "valor não exibido" no lugar do número: um
 * buraco faria a pessoa achar que o contrato está incompleto.
 *
 * Quem decide é o SERVIDOR — ele nem manda o número. A tela só escreve o que
 * recebeu.
 */
export function CartaoDaEmpresa({
  ficha,
  contratos,
  mostraValores,
}: {
  ficha: FichaDaEmpresa | null;
  contratos: ContratoDaEmpresa[];
  mostraValores: boolean;
}) {
  const linhas: string[] = [];

  if (ficha?.razaoSocial) {
    linhas.push(ficha.razaoSocial);
  }
  if (ficha?.cnpj) {
    linhas.push(`CNPJ ${cnpjVisivel(ficha.cnpj)}`);
  }
  if (ficha?.representanteNome) {
    linhas.push(`Representante: ${ficha.representanteNome}`);
  }

  for (const contrato of contratos) {
    const espaco = contrato.espaco ? ` · ${contrato.espaco}` : "";
    const valor = contrato.valorMensal
      ? `R$ ${contrato.valorMensal.replace(".", ",")}`
      : mostraValores
        ? "sem valor"
        : "valor não exibido";
    const cota =
      contrato.cotaHoras === null ? "" : ` · ${contrato.cotaHoras} h inclusas`;

    linhas.push(
      `Mensalista${espaco} · ${valor}/mês · vence dia ${contrato.diaVencimento}${cota} · desde ${dataVisivel(contrato.inicio)}`,
    );
  }

  if (linhas.length === 0) {
    return null;
  }

  return (
    <ul className="flex flex-col gap-0.5 text-sm text-text-secondary">
      {linhas.map((linha) => (
        <li key={linha}>{linha}</li>
      ))}
    </ul>
  );
}
