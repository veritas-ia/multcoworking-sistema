/**
 * O SCHEMA DO PRISMA E O BANCO NAO PODEM DISCORDAR (08/12/2026).
 *
 * Aqui nao se testa regra de negocio: testa-se que o BANCO continua com as
 * travas e os indices que as decisoes do projeto exigem.
 *
 * POR QUE ESTE ARQUIVO EXISTE. Na conferencia de antes do deploy de 08/12 o
 * `prisma migrate diff` acusava 34 diferencas entre o schema e o banco, iguais
 * em producao e na previa. Elas nasceram de migracoes escritas a mao que
 * criaram indices e travas que ninguem voltou para declarar no schema. O
 * estrago possivel nao era lentidao: no dia em que alguem rodasse
 * `prisma migrate dev`, o Prisma geraria sozinho uma migracao de "acerto" que
 * REBAIXARIA 12 chaves estrangeiras de ON DELETE RESTRICT para SET NULL.
 *
 * Com SET NULL, apagar uma empresa deixaria as reservas dela de pe com o dono
 * em BRANCO — o historico sairia do relatorio em silencio, sem erro nenhum.
 * RESTRICT e a decisao registrada ("empresa com reserva nao se apaga",
 * "excluir nao existe, desliga-se"), e quem a garante e o banco.
 *
 * Estes testes falhariam no dia em que uma migracao dessas entrasse — que e o
 * unico momento em que da para perceber, porque o sistema continuaria
 * funcionando normalmente depois dela.
 *
 * Precisa do banco de teste no ar: `npm run db:teste`.
 */
import { afterAll, describe, expect, it } from "vitest";

import { aquecerConexao, bancoDeTeste } from "./apoio/banco";

/**
 * As chaves que PRECISAM recusar a remocao do pai. Cada uma guarda uma decisao
 * registrada no CLAUDE.md: historico que nao se apaga em silencio.
 */
const CHAVES_RESTRICT = [
  "consumos_emporio_forma_pagamento_id_fkey",
  "contratos_mensais_cliente_id_fkey",
  "contratos_mensais_empresa_id_fkey",
  "contratos_mensais_espaco_id_fkey",
  "demonstrativos_cliente_id_fkey",
  "demonstrativos_empresa_id_fkey",
  "lancamentos_cliente_id_fkey",
  "lancamentos_empresa_id_fkey",
  "lancamentos_forma_pagamento_id_fkey",
  "lancamentos_fornecedor_id_fkey",
  "reservas_empresa_id_fkey",
  "reservas_profissao_id_fkey",
] as const;

/**
 * Indices que existem por um motivo escrito, e que a migracao de "acerto"
 * apagaria. O de avaliacao e o que impede a rotina do convite de varrer a
 * tabela de reservas inteira a cada cinco minutos.
 */
const INDICES_OBRIGATORIOS = [
  "reservas_avaliacao_fim_idx",
  "reservas_empresa_id_inicio_idx",
  "reservas_profissao_id_idx",
  "lancamentos_competencia_idx",
  "lancamentos_emporio_dia_idx",
  "produtos_categoria_ordem_idx",
] as const;

type LinhaDeChave = { conname: string; acao: string };
type LinhaDeIndice = { indexname: string };

// A desconexao fica FORA dos blocos: eles sao dois de proposito (o contador de
// complexidade do projeto limita o tamanho de cada bloco), e um `afterAll` dentro
// de cada um fecharia a conexao no meio da bateria, derrubando o segundo.
afterAll(async () => {
  await bancoDeTeste.$disconnect();
});

describe("as chaves de historico recusam a remocao do pai", () => {
  it("as 12 chaves estao como ON DELETE RESTRICT", async () => {
    await aquecerConexao();

    const linhas = await bancoDeTeste.$queryRaw<LinhaDeChave[]>`
      SELECT conname,
             CASE confdeltype
               WHEN 'a' THEN 'NO ACTION'
               WHEN 'r' THEN 'RESTRICT'
               WHEN 'c' THEN 'CASCADE'
               WHEN 'n' THEN 'SET NULL'
               WHEN 'd' THEN 'SET DEFAULT'
             END AS acao
        FROM pg_constraint
       WHERE contype = 'f'
         AND conname = ANY(${[...CHAVES_RESTRICT]}::text[])
    `;

    // Nao basta conferir a acao das que existem: uma chave que DESAPARECESSE
    // passaria num teste que so olhasse as encontradas.
    expect(linhas.map((l) => l.conname).sort()).toEqual([...CHAVES_RESTRICT].sort());

    const rebaixadas = linhas.filter((l) => l.acao !== "RESTRICT");
    expect(rebaixadas).toEqual([]);
  });

  it("o telefone da empresa continua caindo junto com ela (ON DELETE CASCADE)", async () => {
    // Esta e a excecao de proposito: o telefone nao e historico, e so um
    // apontamento. Sem o CASCADE, apagar a empresa ficaria impossivel.
    const [linha] = await bancoDeTeste.$queryRaw<LinhaDeChave[]>`
      SELECT conname,
             CASE confdeltype WHEN 'c' THEN 'CASCADE' ELSE 'OUTRA' END AS acao
        FROM pg_constraint
       WHERE contype = 'f' AND conname = 'telefones_empresa_empresa_id_fkey'
    `;

    expect(linha?.acao).toBe("CASCADE");
  });
});

describe("os indices e as travas unicas continuam no lugar", () => {
  it("os indices de que as rotinas dependem existem", async () => {
    await aquecerConexao();

    const linhas = await bancoDeTeste.$queryRaw<LinhaDeIndice[]>`
      SELECT indexname
        FROM pg_indexes
       WHERE schemaname = 'public'
         AND indexname = ANY(${[...INDICES_OBRIGATORIOS]}::text[])
    `;

    expect(linhas.map((l) => l.indexname).sort()).toEqual([...INDICES_OBRIGATORIOS].sort());
  });

  it("duas fotos nao podem apontar para o mesmo arquivo do Cloudinary", async () => {
    // A trava unica em `public_id` e o que impede duas linhas apontarem para o
    // mesmo arquivo: remover uma apagaria o arquivo da outra la no Cloudinary.
    const [linha] = await bancoDeTeste.$queryRaw<{ existe: bigint }[]>`
      SELECT count(*) AS existe
        FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = 'fotos_sala_public_id_key'
    `;

    expect(Number(linha?.existe ?? 0)).toBe(1);
  });
});
