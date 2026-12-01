"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import {
  abasDeConfiguracaoVisiveis,
  type AbaDeConfiguracao,
  type AcessosDoAdmin,
} from "@/lib/menu-admin";
import { cn } from "@/lib/utils";

import { AbaDeAcoes } from "./aba-acoes";
import { AbaDeMensagens } from "./aba-mensagens";
import { AbaDeParametros } from "./aba-parametros";
import { AbaDePoliticas } from "./aba-politicas";
import { AbaDeHorarios } from "./aba-horarios";
import { AbaDeClientes } from "./aba-clientes";
import { AbaDeEmpresas } from "./aba-empresas";
import { AbaDeProfissoes } from "./aba-profissoes";
import { AbaDeSalas } from "./aba-salas";
import { AbaDeTelefonesDeBalcao } from "./aba-telefones-balcao";
import { AbaDeUsuarios } from "./aba-usuarios";

type Aba = {
  id: AbaDeConfiguracao;
  rotulo: string;
  conteudo: (acessos: AcessosDoAdmin) => ReactNode;
};

/**
 * O conteudo de cada aba.
 *
 * "Record<AbaDeConfiguracao, ...>" NAO E DETALHE: e ele que faz o compilador
 * recusar uma aba sem conteudo e um conteudo sem aba. A barra lateral monta
 * os itens a partir da MESMA lista de abas — sem esta trava, acrescentar uma
 * aba e esquecer o menu (ou o contrario) daria um item que leva a lugar
 * nenhum, sem erro em lugar nenhum.
 */
const CONTEUDOS: Record<AbaDeConfiguracao, (acessos: AcessosDoAdmin) => ReactNode> = {
  salas: () => <AbaDeSalas />,
  horarios: () => <AbaDeHorarios />,
  parametros: () => <AbaDeParametros />,
  politicas: () => <AbaDePoliticas />,
  mensagens: () => <AbaDeMensagens />,
  clientes: () => <AbaDeClientes />,
  empresas: () => <AbaDeEmpresas />,
  profissoes: () => <AbaDeProfissoes />,
  "telefones-balcao": () => <AbaDeTelefonesDeBalcao />,
  // A UNICA aba que muda conforme quem esta olhando: quem nao ve o
  // financeiro enxerga so "Minha senha". Ver "aba-usuarios.tsx".
  usuarios: (acessos) => <AbaDeUsuarios podeAdministrar={acessos.financeiro} />,
  // Tambem muda conforme quem olha: as acoes do caixa saem da lista para
  // quem nao ve o financeiro (quem filtra e o SERVIDOR; aqui so o texto da
  // tela precisa dizer a verdade do que ela esta mostrando).
  acoes: (acessos) => <AbaDeAcoes veOFinanceiro={acessos.financeiro} />,
};

/**
 * As abas de /admin/configuracoes, desta pessoa.
 *
 * A aba escolhida vai no endereco (?aba=parametros) e nao so na memoria da
 * tela: assim recarregar a pagina, ou mandar o link para uma colega, cai no
 * mesmo lugar.
 *
 * A lista sai do MESMO lugar que a barra lateral ("abasDeConfiguracaoVisiveis")
 * — as duas montadas separadamente, a pessoa veria "Usuários" numa e "Minha
 * senha" na outra para o mesmo destino.
 */
function abasDe(acessos: AcessosDoAdmin): readonly Aba[] {
  return abasDeConfiguracaoVisiveis(acessos).map((item) => ({
    id: item.aba,
    rotulo: item.rotulo,
    conteudo: CONTEUDOS[item.aba],
  }));
}

export function Configuracoes({ acessoFinanceiro }: { acessoFinanceiro: boolean }) {
  const navegador = useRouter();
  const busca = useSearchParams();

  const acessos: AcessosDoAdmin = { financeiro: acessoFinanceiro };
  const ABAS = abasDe(acessos);

  const pedida = busca.get("aba");
  const atual = ABAS.find((aba) => aba.id === pedida) ?? ABAS[0];

  function trocarPara(id: string) {
    const nova = new URLSearchParams(busca.toString());
    nova.set("aba", id);
    navegador.replace(`/admin/configuracoes?${nova}`, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label="Seções das configurações"
        className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-bg-primary p-1.5"
      >
        {ABAS.map((aba) => {
          const selecionada = aba.id === atual.id;

          return (
            <button
              key={aba.id}
              type="button"
              role="tab"
              id={`aba-${aba.id}`}
              aria-selected={selecionada}
              aria-controls={`painel-${aba.id}`}
              onClick={() => trocarPara(aba.id)}
              className={cn(
                "min-h-11 rounded-md px-3.5 text-sm font-semibold",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black",
                selecionada
                  ? "bg-brand text-brand-foreground"
                  : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary",
              )}
            >
              {aba.rotulo}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`painel-${atual.id}`} aria-labelledby={`aba-${atual.id}`}>
        {atual.conteudo(acessos)}
      </div>
    </div>
  );
}
