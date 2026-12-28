"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro, Carregando } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";

import type { ClienteParaEscolher } from "../escolher-cliente";
import {
  apagarConsumo,
  buscarConsumo,
  buscarProdutos,
  buscarSalas,
  corrigirConsumo,
  corrigirMovimento,
} from "./api";
import { centavosDe, emReaisDeCentavos, Escolha } from "./pecas";
import { QuemConsumiu } from "./quem-consumiu";
import type {
  ConsumoParaCorrigir,
  FormaDePagamento,
  MomentoDoPagamento,
  MovimentoNaLista,
  ProdutoDoEmporio,
  SalaParaEscolher,
} from "./tipos";

/** O que os dois formulários de correção recebem de quem os abre. */
type Comuns = {
  /** Fecha sem mudar nada. */
  aoFechar: () => void;
  /** Mudou: a frase é o recado que a tela de fora mostra. */
  aoTerminar: (recado: string) => void;
};

/** A moldura: título, conteúdo e o erro, igual nas duas correções. */
function Moldura({
  titulo,
  erro,
  children,
}: {
  titulo: string;
  erro: string | null;
  children: ReactNode;
}) {
  return (
    <div className="mt-2 flex flex-col gap-4 rounded-lg border border-black bg-bg-secondary p-4">
      <p className="text-base font-bold text-text-primary">{titulo}</p>
      {children}
      {erro ? <AvisoDeErro mensagem={erro} /> : null}
    </div>
  );
}

function SalvarOuCancelar({
  ocupado,
  travado,
  aoSalvar,
  aoFechar,
}: {
  ocupado: boolean;
  travado: boolean;
  aoSalvar: () => void;
  aoFechar: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Botao largura="conteudo" disabled={ocupado || travado} onClick={aoSalvar}>
        {ocupado ? "Salvando…" : "Salvar"}
      </Botao>
      <Botao largura="conteudo" aparencia="texto" disabled={ocupado} onClick={aoFechar}>
        Cancelar
      </Botao>
    </div>
  );
}

/** Um pedido por vez, com o erro em português na tela. */
function usePedido() {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function pedir(acao: () => Promise<void>): Promise<void> {
    setErro(null);
    setOcupado(true);

    try {
      await acao();
    } catch (falha: unknown) {
      setErro(
        falha instanceof ErroDaApi ? falha.message : "Não conseguimos salvar.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return { erro, ocupado, pedir };
}

/** Os ligados, mais o que já estava na linha mesmo desligado depois. */
function opcoesDeProduto(produtos: ProdutoDoEmporio[], atualId: string) {
  return produtos
    .filter((produto) => produto.ativo || produto.id === atualId)
    .map((produto) => ({
      valor: produto.id,
      rotulo: produto.ativo ? produto.nome : `${produto.nome} (desligado)`,
    }));
}

// -----------------------------------------------------------------------------
// O consumo
// -----------------------------------------------------------------------------

type Apoio = {
  consumo: ConsumoParaCorrigir;
  formas: FormaDePagamento[];
  produtos: ProdutoDoEmporio[];
  salas: SalaParaEscolher[];
};

function useApoio(id: string) {
  const [apoio, setApoio] = useState<Apoio | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;

    Promise.all([buscarConsumo(id), buscarProdutos(), buscarSalas()])
      .then(([lido, catalogo, dasSalas]) => {
        if (!vivo) return;
        setApoio({
          consumo: lido.consumo,
          formas: lido.formasDePagamento,
          produtos: catalogo.produtos,
          salas: dasSalas.salas,
        });
      })
      .catch((falha: unknown) => {
        if (!vivo) return;
        setErro(
          falha instanceof ErroDaApi
            ? falha.message
            : "Não conseguimos abrir este lançamento.",
        );
      });

    return () => {
      vivo = false;
    };
  }, [id]);

  return { apoio, erro };
}

/** Busca o consumo e as listas, e só então abre o formulário. */
export function CorrigirConsumo({
  id,
  hoje,
  aoFechar,
  aoTerminar,
}: { id: string; hoje: string } & Comuns) {
  const { apoio, erro } = useApoio(id);

  if (erro) {
    return <AvisoDeErro mensagem={erro} />;
  }

  return apoio ? (
    <FormularioDoConsumo
      apoio={apoio}
      hoje={hoje}
      aoFechar={aoFechar}
      aoTerminar={aoTerminar}
    />
  ) : (
    <Carregando texto="Abrindo o lançamento…" />
  );
}

type Valores = {
  cliente: ClienteParaEscolher | null;
  avulso: boolean;
  produtoId: string;
  quantidade: string;
  dia: string;
  hora: string;
  salaId: string;
  momento: MomentoDoPagamento;
  formaPagamentoId: string;
};

function valoresDe(consumo: ConsumoParaCorrigir): Valores {
  return {
    cliente: consumo.clienteId
      ? {
          id: consumo.clienteId,
          nome: consumo.clienteNome ?? "",
          telefones: consumo.clienteTelefones,
          outrosNomes: [],
          reservas: 0,
          ultimaReserva: null,
          empresa: null,
        }
      : null,
    avulso: consumo.clienteId === null,
    produtoId: consumo.produtoId,
    quantidade: String(consumo.quantidade),
    dia: consumo.dia,
    hora: consumo.hora,
    salaId: consumo.salaId ?? "",
    momento: consumo.momento,
    formaPagamentoId: consumo.formaPagamentoId ?? "",
  };
}

const inteiroPositivo = (texto: string): boolean =>
  Number.isInteger(Number(texto)) && Number(texto) > 0;

function incompleto(valores: Valores): boolean {
  return (
    (!valores.avulso && !valores.cliente) ||
    !inteiroPositivo(valores.quantidade) ||
    !valores.dia ||
    !valores.hora
  );
}

function FormularioDoConsumo({
  apoio,
  hoje,
  aoFechar,
  aoTerminar,
}: { apoio: Apoio; hoje: string } & Comuns) {
  const { consumo } = apoio;
  const [valores, setValores] = useState<Valores>(() => valoresDe(consumo));
  const { erro, ocupado, pedir } = usePedido();
  const mudar = (parte: Partial<Valores>) =>
    setValores((atual) => ({ ...atual, ...parte }));

  const salvar = () =>
    pedir(async () => {
      const feito = await corrigirConsumo(consumo.id, {
        clienteId: valores.avulso ? null : (valores.cliente?.id ?? null),
        produtoId: valores.produtoId,
        quantidade: Number(valores.quantidade),
        dia: valores.dia,
        hora: valores.hora,
        salaId: valores.salaId || null,
        momento: valores.momento,
        formaPagamentoId:
          valores.momento === "NA_HORA" ? valores.formaPagamentoId || null : null,
      });
      aoTerminar(feito.avisoDoCaixa ?? "Lançamento corrigido.");
    });

  return (
    <Moldura titulo="Editar o consumo" erro={erro}>
      <Avisos consumo={consumo} />
      <CamposDoConsumo apoio={apoio} hoje={hoje} valores={valores} mudar={mudar} />
      <ComoFechou apoio={apoio} valores={valores} mudar={mudar} />
      <PrecoDaCorrecao apoio={apoio} valores={valores} />

      <SalvarOuCancelar
        ocupado={ocupado}
        travado={incompleto(valores)}
        aoSalvar={() => void salvar()}
        aoFechar={aoFechar}
      />

      <ApagarConsumo id={consumo.id} aoTerminar={aoTerminar} />
    </Moldura>
  );
}

/** O que a pessoa precisa saber ANTES de salvar. */
function Avisos({ consumo }: { consumo: ConsumoParaCorrigir }) {
  const avisos = [consumo.avisoDoDemonstrativo, consumo.avisoDaContagem].filter(
    (aviso) => aviso !== null,
  );

  return avisos.map((aviso) => (
    <p
      key={aviso}
      className="rounded-lg border border-border bg-bg-primary p-3 text-sm font-medium text-text-primary"
    >
      {aviso}
    </p>
  ));
}

function Quantidade({
  valor,
  aoMudar,
}: {
  valor: string;
  aoMudar: (valor: string) => void;
}) {
  return (
    <Campo
      etiqueta="Quantidade"
      type="number"
      inputMode="numeric"
      min={1}
      step={1}
      value={valor}
      onChange={(evento) => aoMudar(evento.target.value)}
    />
  );
}

type DoFormulario = {
  apoio: Apoio;
  valores: Valores;
  mudar: (parte: Partial<Valores>) => void;
};

function CamposDoConsumo({
  apoio,
  hoje,
  valores,
  mudar,
}: DoFormulario & { hoje: string }) {
  return (
    <>
      <QuemConsumiu
        cliente={valores.cliente}
        aoMudarCliente={(cliente) => mudar({ cliente })}
        avulso={valores.avulso}
        aoMudarAvulso={(avulso) =>
          mudar(avulso ? { avulso, momento: "NA_HORA" } : { avulso })
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Escolha
          etiqueta="Produto"
          valor={valores.produtoId}
          aoMudar={(produtoId) => mudar({ produtoId })}
          opcoes={opcoesDeProduto(apoio.produtos, apoio.consumo.produtoId)}
        />
        <Quantidade
          valor={valores.quantidade}
          aoMudar={(quantidade) => mudar({ quantidade })}
        />
        <Campo
          etiqueta="Dia da ficha"
          type="date"
          max={hoje}
          value={valores.dia}
          onChange={(evento) => mudar({ dia: evento.target.value })}
        />
        <Campo
          etiqueta="Hora da ficha"
          type="time"
          value={valores.hora}
          onChange={(evento) => mudar({ hora: evento.target.value })}
        />
      </div>
    </>
  );
}

const COMO_FECHOU = [
  { valor: "NA_HORA", rotulo: "Pagou na hora" },
  { valor: "NA_MENSALIDADE", rotulo: "Na mensalidade" },
] as const;

/** Sala, momento e forma de pagamento. */
function ComoFechou({ apoio, valores, mudar }: DoFormulario) {
  const { consumo } = apoio;
  const formas = apoio.formas.map((forma) => ({ valor: forma.id, rotulo: forma.nome }));

  // A forma que já estava pode ter sido desligada depois. Fora da lista, o
  // campo mostraria outra e a pessoa acharia que o sistema trocou sozinho.
  if (consumo.formaPagamentoId && !formas.some((f) => f.valor === consumo.formaPagamentoId)) {
    formas.push({
      valor: consumo.formaPagamentoId,
      rotulo: `${consumo.formaPagamento} (desligada)`,
    });
  }

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Escolha
        etiqueta="Sala (opcional)"
        valor={valores.salaId}
        aoMudar={(salaId) => mudar({ salaId })}
        opcoes={[
          { valor: "", rotulo: "Não anotado" },
          ...apoio.salas.map((sala) => ({ valor: sala.id, rotulo: sala.nome })),
        ]}
      />
      <Escolha<MomentoDoPagamento>
        etiqueta="Como fechou"
        valor={valores.momento}
        desabilitado={valores.avulso}
        aoMudar={(momento) => mudar({ momento })}
        opcoes={COMO_FECHOU}
        dica={valores.avulso ? "Avulso é sempre pago na hora." : undefined}
      />
      {valores.momento === "NA_HORA" ? (
        <Escolha
          etiqueta="Forma de pagamento"
          valor={valores.formaPagamentoId}
          aoMudar={(formaPagamentoId) => mudar({ formaPagamentoId })}
          opcoes={[{ valor: "", rotulo: "Não anotada" }, ...formas]}
        />
      ) : null}
    </div>
  );
}

/**
 * Quanto vai ficar, e por qual preço. É só prévia: quem calcula é o servidor.
 *
 * Mesmo produto MANTÉM o preço do dia do lançamento; produto trocado usa o
 * preço de hoje do novo. A pessoa precisa ver qual dos dois está valendo.
 */
function PrecoDaCorrecao({ apoio, valores }: Omit<DoFormulario, "mudar">) {
  const mesmo = valores.produtoId === apoio.consumo.produtoId;
  const preco = mesmo
    ? apoio.consumo.precoUnitario
    : apoio.produtos.find((produto) => produto.id === valores.produtoId)?.preco;

  if (!preco || !inteiroPositivo(valores.quantidade)) {
    return null;
  }

  return (
    <p className="text-sm text-text-secondary" aria-live="polite">
      <span className="font-semibold text-text-primary">
        Vai ficar {emReaisDeCentavos(centavosDe(preco) * Number(valores.quantidade))}
      </span>{" "}
      —{" "}
      {mesmo
        ? "pelo preço do dia do lançamento."
        : "pelo preço de hoje do produto novo."}
    </p>
  );
}

/** Apagar pede motivo e um segundo clique: não tem volta. */
function ApagarConsumo({
  id,
  aoTerminar,
}: {
  id: string;
  aoTerminar: (recado: string) => void;
}) {
  const [aberto, setAberto] = useState(false);

  return aberto ? (
    <ConfirmarApagar
      id={id}
      aoTerminar={aoTerminar}
      aoDesistir={() => setAberto(false)}
    />
  ) : (
    <div className="border-t border-border pt-3">
      <Botao largura="conteudo" aparencia="texto" onClick={() => setAberto(true)}>
        Apagar este lançamento
      </Botao>
    </div>
  );
}

function ConfirmarApagar({
  id,
  aoTerminar,
  aoDesistir,
}: {
  id: string;
  aoTerminar: (recado: string) => void;
  aoDesistir: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const { erro, ocupado, pedir } = usePedido();

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <Campo
        etiqueta="Por que está apagando?"
        value={motivo}
        maxLength={160}
        placeholder="Lançado duas vezes, pessoa errada…"
        onChange={(evento) => setMotivo(evento.target.value)}
        dica="Fica guardado no Histórico de ações. O produto volta para o estoque."
      />
      {erro ? <AvisoDeErro mensagem={erro} /> : null}
      <div className="flex flex-wrap gap-2">
        <Botao
          largura="conteudo"
          disabled={ocupado || !motivo.trim()}
          onClick={() =>
            void pedir(async () => {
              const feito = await apagarConsumo(id, motivo);
              aoTerminar(feito.avisoDoCaixa ?? "Lançamento apagado.");
            })
          }
        >
          {ocupado ? "Apagando…" : "Apagar de vez"}
        </Botao>
        <Botao largura="conteudo" aparencia="texto" disabled={ocupado} onClick={aoDesistir}>
          Não apagar
        </Botao>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// A reposição e a perda
// -----------------------------------------------------------------------------

/** A linha do extrato abre a correção certa para ela. */
export function CorrigirLinha({
  movimento,
  hoje,
  ...comuns
}: {
  movimento: MovimentoNaLista & { produtoId: string };
  hoje: string;
  produtos: ProdutoDoEmporio[];
} & Comuns) {
  return movimento.consumoId ? (
    <CorrigirConsumo
      id={movimento.consumoId}
      hoje={hoje}
      aoFechar={comuns.aoFechar}
      aoTerminar={comuns.aoTerminar}
    />
  ) : (
    <CorrigirMovimento movimento={movimento} {...comuns} />
  );
}

/** Corrige uma reposição ou perda: produto, quantidade e motivo. */
function CorrigirMovimento({
  movimento,
  produtos,
  aoFechar,
  aoTerminar,
}: {
  movimento: MovimentoNaLista & { produtoId: string };
  produtos: ProdutoDoEmporio[];
} & Comuns) {
  const [produtoId, setProdutoId] = useState(movimento.produtoId);
  const [quantidade, setQuantidade] = useState(String(Math.abs(movimento.quantidade)));
  const [motivo, setMotivo] = useState(movimento.motivo ?? "");
  const { erro, ocupado, pedir } = usePedido();

  const salvar = () =>
    pedir(async () => {
      await corrigirMovimento(movimento.id, {
        produtoId,
        quantidade: Number(quantidade),
        motivo: motivo.trim() || null,
      });
      aoTerminar("Movimento corrigido.");
    });

  return (
    <Moldura
      titulo={movimento.tipo === "PERDA" ? "Editar a perda" : "Editar a entrada"}
      erro={erro}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Escolha
          etiqueta="Produto"
          valor={produtoId}
          aoMudar={setProdutoId}
          opcoes={opcoesDeProduto(produtos, movimento.produtoId)}
        />
        <Quantidade valor={quantidade} aoMudar={setQuantidade} />
        <Campo
          etiqueta="Motivo"
          value={motivo}
          maxLength={160}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
      </div>
      <SalvarOuCancelar
        ocupado={ocupado}
        travado={!inteiroPositivo(quantidade)}
        aoSalvar={() => void salvar()}
        aoFechar={aoFechar}
      />
    </Moldura>
  );
}
