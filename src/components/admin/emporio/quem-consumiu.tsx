"use client";

import {
  EscolherCliente,
  type ClienteParaEscolher,
} from "../escolher-cliente";

/**
 * QUEM CONSUMIU: um cliente do cadastro, ou ninguém — o lançamento AVULSO.
 *
 * Pedido do dono (28/12/2026): *"tem muitas situações que a gente não tem um
 * cliente cadastrado... mas que a pessoa acabou pagando no Pix ali o produto e
 * não é um cliente recorrente"*.
 *
 * É UMA CAIXA DE MARCAR, e não um campo de cliente que aceita vazio: assim quem
 * esqueceu de escolher o cliente continua sendo avisado, em vez de o consumo de
 * um mensalista entrar como avulso sem ninguém perceber.
 */
export function QuemConsumiu({
  cliente,
  aoMudarCliente,
  avulso,
  aoMudarAvulso,
}: {
  cliente: ClienteParaEscolher | null;
  aoMudarCliente: (cliente: ClienteParaEscolher | null) => void;
  avulso: boolean;
  aoMudarAvulso: (avulso: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border bg-bg-primary px-4 py-3">
        <input
          type="checkbox"
          checked={avulso}
          onChange={(evento) => aoMudarAvulso(evento.target.checked)}
          className="size-5 shrink-0 accent-black"
        />
        <span>
          <span className="block text-base font-semibold text-text-primary">
            Lançamento avulso
          </span>
          <span className="block text-sm text-text-secondary">
            A pessoa não é cliente cadastrada e pagou na hora.
          </span>
        </span>
      </label>

      {avulso ? null : (
        <EscolherCliente
          escolhido={cliente}
          aoEscolher={aoMudarCliente}
          aoLimpar={() => aoMudarCliente(null)}
        />
      )}
    </div>
  );
}
