"use client";

import { Campo } from "@/components/ui/campo";

/**
 * Um bloco de campos da ficha, como na folha de papel.
 *
 * `C` é a chave do campo na ficha, então a lista de blocos e os valores não
 * conseguem discordar: escrever um nome de campo que não existe vira erro de
 * compilação, e não um campo que aparece sempre em branco.
 */
export type BlocoDeCampos<C extends string> = {
  titulo: string;
  campos: readonly { campo: C; etiqueta: string; dica?: string; limite?: number }[];
};

/** O tamanho padrão de um campo da ficha. */
const LIMITE_PADRAO = 160;

/**
 * O formulário de uma ficha cadastral, nos blocos do papel.
 *
 * COMPARTILHADO entre a ficha da empresa e a da pessoa. As duas têm campos
 * completamente diferentes, mas desenham igual — e escrito duas vezes, uma
 * correção de acessibilidade ou de limite de texto seria feita só num dos
 * lados, sem ninguém notar o outro.
 *
 * A ORDEM DOS BLOCOS É A DO PAPEL, e isso não é enfeite: a recepcionista
 * preenche com o formulário impresso na frente, e qualquer outra ordem a faria
 * procurar campo por campo.
 */
export function CamposEmBlocos<C extends string>({
  blocos,
  valores,
  aoMudar,
  desabilitado,
}: {
  blocos: readonly BlocoDeCampos<C>[];
  valores: Record<C, string>;
  aoMudar: (campo: C, valor: string) => void;
  desabilitado: boolean;
}) {
  return (
    <div className="flex flex-col gap-5">
      {blocos.map((bloco) => (
        <div key={bloco.titulo} className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-text-primary">{bloco.titulo}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            {bloco.campos.map((item) => (
              <Campo
                key={item.campo}
                etiqueta={item.etiqueta}
                value={valores[item.campo]}
                maxLength={item.limite ?? LIMITE_PADRAO}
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

/**
 * Todos os campos dos blocos, numa lista só.
 *
 * Sai da MESMA lista que desenha o formulário: montada à parte, um campo novo
 * apareceria na tela e nunca seria enviado ao servidor — a pessoa digitaria e
 * o dado sumiria ao salvar, sem erro nenhum.
 */
export function camposDosBlocos<C extends string>(
  blocos: readonly BlocoDeCampos<C>[],
): C[] {
  return blocos.flatMap((bloco) => bloco.campos.map((campo) => campo.campo));
}
