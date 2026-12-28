/**
 * OS TELEFONES DO CADASTRO, mexidos pela equipe no cartao do cliente
 * (28/12/2026).
 *
 * O telefone daqui e a IDENTIDADE da pessoa: e ele que faz a proxima reserva
 * cair no cadastro certo. O "Celular" da ficha cadastral e outra coisa — um
 * recado copiado do papel.
 *
 * NUMERO DE OUTRO CADASTRO E RECUSADO, sempre dizendo de quem e. Aceito
 * calado, todas as reservas dali em diante cairiam na conta errada e ninguem
 * desconfiaria.
 */
import { StatusReserva } from "@/generated/prisma/enums";

import type { Falha, Resultado } from "./clientes-painel";
import { prisma } from "./prisma";
import { normalizarTelefone, telefoneVisivel } from "./telefone";
import { telefonesDeBalcao } from "./telefones-balcao";

const recusa = (motivo: string, codigo: string): { ok: false; falha: Falha } => ({
  ok: false,
  falha: { motivo, codigo },
});

/** O numero novo pode entrar neste cadastro? Devolve ele ja no formato final. */
async function conferirNumero(bruto: string): Promise<Resultado<string>> {
  const telefone = normalizarTelefone(bruto);

  if (!telefone) {
    return recusa(
      "Escreva um celular com DDD, como (11) 91234-5678.",
      "TELEFONE_INVALIDO",
    );
  }

  if ((await telefonesDeBalcao()).has(telefone)) {
    return recusa(
      "Este é um telefone do balcão, que não é de nenhum cliente. Peça o número da pessoa.",
      "TELEFONE_DE_BALCAO",
    );
  }

  const dono = await prisma.telefoneDoCliente.findUnique({
    where: { telefone },
    select: { cliente: { select: { nome: true } } },
  });

  return dono
    ? recusa(
        `Este telefone já está no cadastro de ${dono.cliente.nome}. Se for a mesma` +
          " pessoa, use “A mesma pessoa cadastrada duas vezes?”, no fim da tela.",
        "TELEFONE_DE_OUTRO",
      )
    : { ok: true, dados: telefone };
}

export async function acrescentarTelefone(
  clienteId: string,
  bruto: string,
): Promise<Resultado<null>> {
  const cliente = await prisma.cliente.findUnique({
    where: { id: clienteId },
    select: { id: true },
  });

  if (!cliente) {
    return recusa("Cliente não encontrado.", "NAO_ENCONTRADO");
  }

  const numero = await conferirNumero(bruto);

  if (!numero.ok) {
    return numero;
  }

  await prisma.telefoneDoCliente.create({
    data: { telefone: numero.dados, clienteId },
  });

  return { ok: true, dados: null };
}

/** O numero e mesmo deste cadastro? */
async function doCadastro(clienteId: string, bruto: string): Promise<string | null> {
  const telefone = normalizarTelefone(bruto);

  if (!telefone) {
    return null;
  }

  const ligado = await prisma.telefoneDoCliente.findFirst({
    where: { telefone, clienteId },
    select: { telefone: true },
  });

  return ligado?.telefone ?? null;
}

const NAO_E_DELE = "Este telefone não está neste cadastro. Recarregue a página.";

/**
 * CORRIGE UM NUMERO DIGITADO ERRADO: poe o certo no lugar do errado.
 *
 * AS RESERVAS PASSADAS NAO MUDAM: cada uma guarda o telefone usado no dia, que
 * e a verdade daquele dia. As que AINDA VAO ACONTECER mudam, porque e para o
 * telefone gravado nelas que vao os lembretes — sem isso a equipe corrigiria o
 * cadastro e o cliente continuaria sem receber nada.
 */
export async function corrigirTelefone(
  clienteId: string,
  antigoBruto: string,
  novoBruto: string,
  agora = new Date(),
): Promise<Resultado<{ reservasFuturas: number }>> {
  const antigo = await doCadastro(clienteId, antigoBruto);

  if (!antigo) {
    return recusa(NAO_E_DELE, "NAO_ENCONTRADO");
  }

  if (normalizarTelefone(novoBruto) === antigo) {
    return { ok: true, dados: { reservasFuturas: 0 } };
  }

  const novo = await conferirNumero(novoBruto);

  if (!novo.ok) {
    return novo;
  }

  const movidas = await prisma.$transaction(async (tx) => {
    await tx.telefoneDoCliente.update({
      where: { telefone: antigo },
      data: { telefone: novo.dados },
    });

    return tx.reserva.updateMany({
      where: {
        clienteId,
        telefone: antigo,
        inicio: { gt: agora },
        status: { in: [StatusReserva.CONFIRMADA, StatusReserva.REAGENDADA] },
      },
      data: { telefone: novo.dados },
    });
  });

  return { ok: true, dados: { reservasFuturas: movidas.count } };
}

/**
 * TIRA UM NUMERO do cadastro. Nenhuma reserva muda: elas continuam da pessoa.
 *
 * O UNICO NUMERO NAO SAI: sem nenhum, a proxima reserva dela criaria outro
 * cadastro, e a mesma pessoa viraria duas. Numero errado se CORRIGE.
 */
export async function tirarTelefone(
  clienteId: string,
  bruto: string,
): Promise<Resultado<null>> {
  const telefone = await doCadastro(clienteId, bruto);

  if (!telefone) {
    return recusa(NAO_E_DELE, "NAO_ENCONTRADO");
  }

  const quantos = await prisma.telefoneDoCliente.count({ where: { clienteId } });

  if (quantos <= 1) {
    return recusa(
      `${telefoneVisivel(telefone)} é o único telefone deste cadastro. Se estiver errado, corrija em vez de tirar.`,
      "UNICO_TELEFONE",
    );
  }

  await prisma.telefoneDoCliente.delete({ where: { telefone } });

  return { ok: true, dados: null };
}
