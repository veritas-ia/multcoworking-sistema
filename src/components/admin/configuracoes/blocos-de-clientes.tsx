"use client";

import type { ClienteDoPainel, EmpresaParaAgrupar } from "./api";
import { agruparPorEmpresa, vincular } from "./clientes-agrupados";
import { AdicionarPessoa, Grupo } from "./clientes-por-empresa";
import { LinhaDoCliente, type ComAviso, type Comuns } from "./linha-do-cliente";
import { Secao } from "./pecas";

/*
 * OS DOIS BLOCOS DA TELA DE CLIENTES vivem aqui, e não em "clientes-por-empresa",
 * de propósito: eles usam `LinhaDoCliente`, e `LinhaDoCliente` usa o seletor de
 * empresa daquele arquivo. Juntos, os dois se importariam EM CÍRCULO — que é
 * justamente o jeito de um deles chegar vazio na hora de rodar. Aqui a direção é
 * uma só: blocos → (por-empresa, linha).
 */

/**
 * CLIENTES AGRUPADOS POR EMPRESA.
 *
 * Pedido do dono em 16/12/2026: *"mostrar as empresas cadastradas já no sistema.
 * Ao clicar na empresa dentro disso, abra uma aba com todos os números, cada um
 * inserido nessa empresa, com botão de adicionar novo número."*
 */
export function BlocoPorEmpresa({
  empresas,
  visiveis,
  procurando,
  salvando,
  comAviso,
  comuns,
}: {
  empresas: EmpresaParaAgrupar[];
  visiveis: ClienteDoPainel[];
  procurando: boolean;
  salvando: boolean;
  comAviso: ComAviso;
  comuns: Comuns;
}) {
  return (
    <Secao
      titulo="Por empresa"
      descricao="É este vínculo que faz a fatura da empresa cobrir as horas de todo mundo que trabalha nela. Clique na empresa para ver quem está dentro."
    >
      {empresas.length === 0 ? (
        <p className="text-sm text-text-secondary">
          Nenhuma empresa cadastrada ainda. Cadastre em Configurações → Empresas.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {agruparPorEmpresa(visiveis, empresas).map(({ empresa, pessoas }) => (
            <GrupoDaEmpresa
              key={empresa.id}
              empresa={empresa}
              pessoas={pessoas}
              procurando={procurando}
              salvando={salvando}
              comAviso={comAviso}
              comuns={comuns}
            />
          ))}
        </ul>
      )}
    </Secao>
  );
}

/** Uma empresa com a sua gente dentro, mais o botão de acrescentar alguém. */
function GrupoDaEmpresa({
  empresa,
  pessoas,
  procurando,
  salvando,
  comAviso,
  comuns,
}: {
  empresa: EmpresaParaAgrupar;
  pessoas: ClienteDoPainel[];
  procurando: boolean;
  salvando: boolean;
  comAviso: ComAviso;
  comuns: Comuns;
}) {
  return (
    <Grupo
      titulo={`${empresa.nome}${empresa.ativa ? "" : " (desligada)"}`}
      contagem={pessoas.length}
      abertoPorFora={procurando && pessoas.length > 0}
    >
      {pessoas.map((cliente) => (
        <LinhaDoCliente key={cliente.id} cliente={cliente} {...comuns} />
      ))}

      <AdicionarPessoa
        empresa={empresa}
        ocupado={salvando}
        aoVincular={(clienteId) =>
          comAviso(
            () => vincular(clienteId, empresa.id),
            "Não foi possível vincular à empresa.",
          )
        }
      />
    </Grupo>
  );
}

/**
 * QUEM NÃO ESTÁ EM EMPRESA NENHUMA — o "mapeamento de pendentes" que o dono
 * citou.
 *
 * O texto diz que isso NÃO é erro, e isso importa: a maior parte dos clientes é
 * de passagem mesmo. Sem a frase, a equipe tentaria esvaziar a lista pondo
 * gente em empresa que não é dela.
 */
export function BlocoSemEmpresa({
  soltos,
  procurando,
  comuns,
}: {
  soltos: ClienteDoPainel[];
  procurando: boolean;
  comuns: Comuns;
}) {
  return (
    <Secao
      titulo="Sem empresa"
      descricao="Quem ainda não está em empresa nenhuma. Não é erro: a maior parte dos clientes é de passagem mesmo. É a lista de quem falta vincular."
    >
      <ul className="flex flex-col gap-2">
        <Grupo
          titulo="Pessoas sem empresa"
          contagem={soltos.length}
          abertoPorFora={procurando && soltos.length > 0}
        >
          {soltos.length === 0 ? (
            <p className="text-sm text-text-secondary">Ninguém por aqui.</p>
          ) : (
            soltos.map((cliente) => (
              <LinhaDoCliente key={cliente.id} cliente={cliente} {...comuns} />
            ))
          )}
        </Grupo>
      </ul>
    </Secao>
  );
}
