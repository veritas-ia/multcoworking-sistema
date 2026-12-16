"use client";

import { useState } from "react";

import { Botao } from "@/components/ui/botao";

import { juntarClientes, type SugestaoDeJuncao } from "./api";
import type { ComAviso } from "./linha-do-cliente";
import { Secao } from "./pecas";

/**
 * JUNTAR CADASTROS — a MESMA PESSOA cadastrada duas vezes.
 *
 * FICA POR ÚLTIMO NA TELA, e com este nome, por causa de um problema relatado
 * pelo dono em 16/12/2026: *"as atendentes estão ficando muito confusas com
 * isso"*. A lista misturava juntar cadastros com pôr na mesma empresa, e as
 * duas coisas parecem a mesma.
 *
 * NÃO SÃO: pôr duas pessoas da mesma empresa é o caso de todo dia e é
 * reversível; juntar duas pessoas diferentes APAGA quem reservou o quê — e
 * ninguém reclamaria, porque o total da empresa continuaria certo.
 *
 * O sistema SUGERE e nunca junta sozinho.
 */
export function BlocoDeJuncao({
  sugestoes,
  salvando,
  comAviso,
}: {
  sugestoes: SugestaoDeJuncao[];
  salvando: boolean;
  comAviso: ComAviso;
}) {
  return (
    <Secao
      titulo="A mesma pessoa cadastrada duas vezes?"
      descricao="Só use aqui quando for a MESMA PESSOA com dois telefones. Duas pessoas da mesma empresa NÃO se juntam — elas se põem na mesma empresa, ali em cima."
    >
      {sugestoes.length === 0 ? (
        <p className="text-sm text-text-secondary">
          Nenhum cadastro com nome parecido em telefones diferentes.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sugestoes.slice(0, 12).map((sugestao) => (
            <Sugestao
              key={sugestao.palavra}
              sugestao={sugestao}
              salvando={salvando}
              comAviso={comAviso}
            />
          ))}
        </ul>
      )}
    </Secao>
  );
}

function Sugestao({
  sugestao,
  salvando,
  comAviso,
}: {
  sugestao: SugestaoDeJuncao;
  salvando: boolean;
  comAviso: ComAviso;
}) {
  const [principal, setPrincipal] = useState(sugestao.clientes[0]?.id ?? "");

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-bg-primary p-3">
      <p className="text-sm text-text-secondary">
        Parecidos por <strong className="text-text-primary">{sugestao.palavra}</strong>
      </p>

      <EscolhaDoPrincipal
        sugestao={sugestao}
        principal={principal}
        aoEscolher={setPrincipal}
      />

      <p className="text-sm text-text-secondary">
        Escolha qual cadastro FICA. Os outros entram nele, um de cada vez.
      </p>

      <BotoesDeJuntar
        sugestao={sugestao}
        principal={principal}
        salvando={salvando}
        comAviso={comAviso}
      />
    </li>
  );
}

/** Qual cadastro FICA. Os outros entram nele. */
function EscolhaDoPrincipal({
  sugestao,
  principal,
  aoEscolher,
}: {
  sugestao: SugestaoDeJuncao;
  principal: string;
  aoEscolher: (id: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {sugestao.clientes.map((cliente) => (
        <li key={cliente.id}>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`principal-${sugestao.palavra}`}
              checked={principal === cliente.id}
              onChange={() => aoEscolher(cliente.id)}
            />
            <span className="text-text-primary">
              {cliente.nome}{" "}
              <span className="text-text-secondary">
                ({cliente.reservas} {cliente.reservas === 1 ? "reserva" : "reservas"})
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/**
 * Um botão por cadastro a absorver.
 *
 * UM DE CADA VEZ, e não num pedido só: assim uma falha no meio não deixa
 * metade do grupo pendurada sem ninguém saber quais entraram.
 */
function BotoesDeJuntar({
  sugestao,
  principal,
  salvando,
  comAviso,
}: {
  sugestao: SugestaoDeJuncao;
  principal: string;
  salvando: boolean;
  comAviso: ComAviso;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {sugestao.clientes
        .filter((cliente) => cliente.id !== principal)
        .map((cliente) => (
          <Botao
            key={cliente.id}
            largura="conteudo"
            aparencia="secundario"
            disabled={salvando || !principal}
            onClick={() =>
              void comAviso(async () => {
                const feito = await juntarClientes(principal, cliente.id);
                return `"${feito.juncao.nomeAbsorvido}" entrou em "${feito.juncao.nomePrincipal}": ${feito.juncao.reservas} ${
                  feito.juncao.reservas === 1 ? "reserva" : "reservas"
                }.`;
              }, "Não foi possível juntar os cadastros.")
            }
          >
            É a mesma pessoa — juntar {cliente.nome}
          </Botao>
        ))}
    </div>
  );
}
