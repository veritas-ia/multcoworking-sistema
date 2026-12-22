"use client";

import { useCallback, useEffect, useState } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro, Carregando } from "@/components/ui/avisos";

import { Campo } from "@/components/ui/campo";

import { telefoneVisivel } from "@/lib/telefone";

import {
  buscarTemplates,
  salvarChavePix,
  salvarInstanciaDeAviso,
  salvarLinkDeAvaliacao,
  salvarTelefoneDeAviso,
  salvarTemplate,
  type DestinoDoAviso,
  type TemplateNaTela,
} from "./api";
import { AreaDeTexto, BarraDeSalvar, Secao, type Situacao } from "./pecas";

function mensagemDe(erro: unknown, padrao: string): string {
  return erro instanceof ErroDaApi ? erro.message : padrao;
}

export function AbaDeMensagens() {
  const [templates, setTemplates] = useState<TemplateNaTela[] | null>(null);
  const [maximo, setMaximo] = useState(1_000);
  const [linkAvaliacao, setLinkAvaliacao] = useState("");
  const [chavePix, setChavePix] = useState("");
  const [avisoDoWhatsapp, setAvisoDoWhatsapp] = useState<DestinoDoAviso>({
    telefone: "",
    instancia: "",
  });
  const [erroAoCarregar, setErroAoCarregar] = useState<string | null>(null);

  const carregar = useCallback(async (sinal?: AbortSignal) => {
    setErroAoCarregar(null);

    try {
      const resposta = await buscarTemplates(sinal);
      setTemplates(resposta.templates);
      setMaximo(resposta.maximoDeCaracteres);
      setLinkAvaliacao(resposta.linkAvaliacao);
      setChavePix(resposta.chavePix);
      setAvisoDoWhatsapp(resposta.avisoDoWhatsapp);
    } catch (erro) {
      if (sinal?.aborted) {
        return;
      }
      setErroAoCarregar(mensagemDe(erro, "Não foi possível carregar as mensagens."));
    }
  }, []);

  useEffect(() => {
    const controle = new AbortController();
    void carregar(controle.signal);
    return () => controle.abort();
  }, [carregar]);

  if (erroAoCarregar) {
    return <AvisoDeErro mensagem={erroAoCarregar} aoTentarDeNovo={() => void carregar()} />;
  }

  if (!templates) {
    return <Carregando texto="Carregando as mensagens…" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-lg border border-border bg-bg-secondary p-4 text-sm leading-relaxed text-text-secondary">
        Estas são as mensagens que o cliente recebe no WhatsApp. Cada uma aceita
        variáveis diferentes, porque cada envio sabe coisas diferentes — o
        lembrete conhece o link das reservas, a mensagem de série conhece o
        período. Usar uma variável fora da lista faz o cliente receber o
        {" "}<code className="font-mono">{"{{"}...{"}}"}</code> escrito na mensagem, por
        isso o sistema recusa antes de salvar.
      </p>

      <LinkDeAvaliacao inicial={linkAvaliacao} aoSalvar={setLinkAvaliacao} />

      <ChavePix inicial={chavePix} aoSalvar={setChavePix} />

      <AvisoDeWhatsappParado
        destino={avisoDoWhatsapp}
        aoSalvar={setAvisoDoWhatsapp}
      />

      {templates.map((template) => (
        <CartaoDaMensagem
          key={template.chave}
          template={template}
          maximo={maximo}
          aoAtualizar={(atualizado) =>
            setTemplates((atual) =>
              (atual ?? []).map((item) =>
                item.chave === atualizado.chave ? atualizado : item,
              ),
            )
          }
        />
      ))}
    </div>
  );
}

/** Uma mensagem: o texto, as variaveis que valem e a previa. */
function CartaoDaMensagem({
  template,
  maximo,
  aoAtualizar,
}: {
  template: TemplateNaTela;
  maximo: number;
  aoAtualizar: (template: TemplateNaTela) => void;
}) {
  const [texto, setTexto] = useState(template.texto);
  const [situacao, setSituacao] = useState<Situacao>({ tipo: "parado" });

  const alterado = texto !== template.texto;

  async function salvar() {
    setSituacao({ tipo: "salvando" });

    try {
      const { template: atualizado } = await salvarTemplate(template.chave, texto);
      aoAtualizar(atualizado);
      setTexto(atualizado.texto);
      setSituacao({ tipo: "salvo", mensagem: "Mensagem salva." });
    } catch (erro) {
      setSituacao({ tipo: "erro", mensagem: mensagemDe(erro, "Não foi possível salvar.") });
    }
  }

  return (
    <Secao titulo={template.rotulo} descricao={template.descricao}>
      <div className="flex flex-col gap-4">
        <AreaDeTexto
          etiqueta="Texto da mensagem"
          valor={texto}
          maximo={maximo}
          linhas={8}
          aoMudar={(novo) => {
            setSituacao({ tipo: "parado" });
            setTexto(novo);
          }}
        />

        <p className="text-sm text-text-secondary">
          Variáveis desta mensagem:{" "}
          {template.variaveis.map((variavel) => (
            <code
              key={variavel}
              className="mr-1.5 rounded bg-bg-secondary px-1.5 py-0.5 font-mono text-text-primary"
            >
              {`{{${variavel}}}`}
            </code>
          ))}
        </p>

        <div className="rounded-lg border border-border bg-bg-secondary p-4">
          <h3 className="text-sm font-bold text-text-primary">
            Como o cliente vai ver
          </h3>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-text-secondary">
            {previaLocal(texto, template.previa, alterado)}
          </p>
          <p className="mt-2 text-xs text-text-secondary">
            Prévia com dados de exemplo.
            {alterado ? " Salve para valer de verdade." : ""}
          </p>
        </div>

        <BarraDeSalvar
          situacao={situacao}
          alterado={alterado}
          aoSalvar={() => void salvar()}
          aoDescartar={() => {
            setTexto(template.texto);
            setSituacao({ tipo: "parado" });
          }}
          rotulo="Salvar mensagem"
        />
      </div>
    </Secao>
  );
}

/** Valores de exemplo iguais aos do servidor, para a previa mudar enquanto digita. */
const EXEMPLO: Record<string, string> = {
  nome: "Maria",
  sala: "Sala de Reunião",
  data: "15/09 (terça-feira)",
  inicio: "09:00",
  fim: "11:00",
  valor: "R$ 160,00",
  codigo: "482913",
  dias: "terça e quarta",
  periodo: "15/09 a 30/11",
  quantidade: "17",
  extra: "30 minutos",
  link: "https://coworking.exemplo/minhas-reservas",
  pix: "12.345.678/0001-90",
};

function previaLocal(texto: string, previaDoServidor: string, alterado: boolean): string {
  if (!alterado) {
    return previaDoServidor;
  }

  return texto.replace(/\{\{(\w+)\}\}/g, (original, chave: string) => EXEMPLO[chave] ?? original);
}

/**
 * UM VALOR SOLTO que a mensagem usa — o link do Google e a chave Pix.
 *
 * Os dois moram nesta aba, e nao nos parametros, porque e aqui que quem edita
 * o texto que usa cada um vai procurar por ele. E os dois sao a MESMA tela:
 * um campo de uma linha, com botao de salvar e um aviso do que acontece
 * quando ele fica em branco.
 *
 * Escritos duas vezes, eles divergiriam no detalhe — um limparia o campo ao
 * salvar vazio e o outro nao, e a equipe nao entenderia por que a mesma acao
 * se comporta diferente em duas secoes vizinhas.
 */
function ValorDaMensagem({
  titulo,
  descricao,
  etiqueta,
  placeholder,
  tipo,
  dicaVazio,
  dicaCheio,
  avisoVazio,
  avisoCheio,
  rotulo,
  inicial,
  salvar,
  aoSalvar,
}: {
  titulo: string;
  descricao: string;
  etiqueta: string;
  placeholder: string;
  tipo?: "url";
  /** O que acontece se ficar em branco — a pessoa precisa saber ANTES. */
  dicaVazio: string;
  dicaCheio: string;
  avisoVazio: string;
  avisoCheio: string;
  rotulo: string;
  inicial: string;
  /** Grava e devolve o valor como o servidor o guardou (ja sem espacos). */
  salvar: (valor: string) => Promise<string>;
  aoSalvar: (valor: string) => void;
}) {
  const [valor, setValor] = useState(inicial);
  const [situacao, setSituacao] = useState<Situacao>({ tipo: "parado" });

  async function gravar() {
    setSituacao({ tipo: "salvando" });

    try {
      const guardado = await salvar(valor);
      aoSalvar(guardado);
      setValor(guardado);
      setSituacao({
        tipo: "salvo",
        mensagem: guardado === "" ? avisoVazio : avisoCheio,
      });
    } catch (erro) {
      setSituacao({ tipo: "erro", mensagem: mensagemDe(erro, "Não foi possível salvar.") });
    }
  }

  return (
    <Secao titulo={titulo} descricao={descricao}>
      <div className="flex flex-col gap-4">
        <Campo
          etiqueta={etiqueta}
          type={tipo}
          inputMode={tipo === "url" ? "url" : undefined}
          placeholder={placeholder}
          value={valor}
          onChange={(evento) => {
            setSituacao({ tipo: "parado" });
            setValor(evento.target.value);
          }}
          dica={inicial === "" ? dicaVazio : dicaCheio}
        />

        <BarraDeSalvar
          situacao={situacao}
          alterado={valor.trim() !== inicial.trim()}
          aoSalvar={() => void gravar()}
          aoDescartar={() => {
            setValor(inicial);
            setSituacao({ tipo: "parado" });
          }}
          rotulo={rotulo}
        />
      </div>
    </Secao>
  );
}

function LinkDeAvaliacao({
  inicial,
  aoSalvar,
}: {
  inicial: string;
  aoSalvar: (link: string) => void;
}) {
  return (
    <ValorDaMensagem
      titulo="Link de avaliação do Google"
      descricao="É o endereço que o cliente abre para avaliar o coworking. A mensagem de avaliação usa ele na variável {{link}}."
      etiqueta="Endereço"
      tipo="url"
      placeholder="https://g.page/r/..."
      dicaVazio="Enquanto estiver em branco, a mensagem de avaliação NÃO é enviada — pedir avaliação sem dizer onde só gasta a paciência do cliente."
      dicaCheio="Para desligar o convite de avaliação, apague o endereço e salve."
      avisoVazio="Link apagado. O convite para avaliar deixa de ser enviado."
      avisoCheio="Link salvo. O convite passa a ser enviado 1 hora depois de cada reserva."
      rotulo="Salvar link"
      inicial={inicial}
      salvar={async (link) => (await salvarLinkDeAvaliacao(link)).linkAvaliacao}
      aoSalvar={aoSalvar}
    />
  );
}

/**
 * A chave Pix do coworking, usada pela mensagem de cancelamento cobrado.
 *
 * Em branco, a mensagem CONTINUA SENDO ENVIADA, só sem a chave — ao contrário
 * do convite de avaliação, que simplesmente não sai. O cliente tem de saber
 * que foi cobrado, mesmo que precise pedir o Pix na recepção.
 */
function ChavePix({
  inicial,
  aoSalvar,
}: {
  inicial: string;
  aoSalvar: (chave: string) => void;
}) {
  return (
    <ValorDaMensagem
      titulo="Chave Pix para cancelamento cobrado"
      descricao="É a chave que o cliente usa para pagar a taxa de cancelamento. A mensagem de cancelamento cobrado usa ela na variável {{pix}}."
      etiqueta="Chave Pix (o CNPJ do coworking)"
      placeholder="12.345.678/0001-90"
      dicaVazio="Em branco, a mensagem de cobrança é enviada mesmo assim, só sem a chave — e o cliente precisa pedir o Pix na recepção."
      dicaCheio="Vale qualquer tipo de chave (CNPJ, CPF, telefone, e-mail). O cliente copia da mensagem."
      avisoVazio="Chave apagada. A mensagem de cancelamento cobrado sai sem o Pix."
      avisoCheio="Chave salva. Ela vai na mensagem de cancelamento cobrado."
      rotulo="Salvar chave"
      inicial={inicial}
      salvar={async (chave) => (await salvarChavePix(chave)).chavePix}
      aoSalvar={aoSalvar}
    />
  );
}

/**
 * O AVISO QUE A EQUIPE RECEBE quando o WhatsApp do coworking para.
 *
 * Esta secao fica aqui, e nao em Parametros, porque e onde quem cuida das
 * mensagens vai procurar por ela — mesma razao do link do Google e da chave
 * Pix.
 *
 * O TELEFONE E MOSTRADO COM telefoneVisivel e salvo em qualquer formato: o
 * banco guarda "+5511912345678" e a tela mostra "(11) 91234-5678". Usar
 * "formatarEnquantoDigita" aqui cortaria no 11o digito e comeria o DDD — o
 * campo PARECERIA preenchido e o aviso iria para um numero errado. A armadilha
 * e antiga neste projeto e continua valendo.
 */
function AvisoDeWhatsappParado({
  destino,
  aoSalvar,
}: {
  destino: DestinoDoAviso;
  aoSalvar: (destino: DestinoDoAviso) => void;
}) {
  return (
    <>
      <ValorDaMensagem
        titulo="Aviso quando o WhatsApp parar"
        descricao="O sistema manda uma mensagem para este número assim que o WhatsApp do coworking cair ou começar a falhar — a qualquer hora, inclusive de madrugada. Quando voltar, chega outra avisando."
        etiqueta="Telefone que recebe o aviso"
        placeholder="(11) 91234-5678"
        dicaVazio="Em branco, NINGUÉM é avisado: o problema só aparece na faixa do painel, para quem abrir o painel."
        dicaCheio="O aviso sai uma vez por queda, nunca de 5 em 5 minutos. Se este número também estiver sem WhatsApp, o aviso não chega."
        avisoVazio="Aviso desligado. Só a faixa do painel continua avisando."
        avisoCheio="Aviso ligado. Esse número recebe a próxima queda."
        rotulo="Salvar telefone"
        // telefoneVisivel e IDEMPOTENTE, e isso importa aqui: na primeira
        // carga ele recebe "+5511912345678" do servidor, e depois de salvar
        // recebe de volta o proprio "(11) 91234-5678" que ele mesmo escreveu.
        inicial={telefoneVisivel(destino.telefone)}
        salvar={async (telefone) =>
          telefoneVisivel((await salvarTelefoneDeAviso(telefone)).avisoDoWhatsapp.telefone)
        }
        aoSalvar={(telefone) => aoSalvar({ ...destino, telefone })}
      />

      <ValorDaMensagem
        titulo="Linha que manda o aviso"
        descricao="O aviso precisa sair por uma linha DIFERENTE da que o sistema usa para o cliente. Pela mesma linha ele nunca sairia: é justamente ela que caiu."
        etiqueta="Nome da linha no Evolution"
        placeholder="veritascs"
        dicaVazio="Em branco, o aviso não tem por onde sair."
        dicaCheio="Mexa aqui só se essa linha for renomeada ou trocada no servidor."
        avisoVazio="Linha apagada. O aviso deixa de sair."
        avisoCheio="Linha salva."
        rotulo="Salvar linha"
        inicial={destino.instancia}
        salvar={async (instancia) =>
          (await salvarInstanciaDeAviso(instancia)).avisoDoWhatsapp.instancia
        }
        aoSalvar={(instancia) => aoSalvar({ ...destino, instancia })}
      />
    </>
  );
}
