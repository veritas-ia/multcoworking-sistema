-- CORRIGIR UM LANCAMENTO DO EMPORIO (28/12/2026)
--
-- Duas mudancas, pedidas pelo dono do coworking:
--
-- 1. O MOVIMENTO PASSA A SABER DE QUAL CONSUMO ELE VEIO.
--
--    Ate aqui nao sabia. Lancar "3 Kit Kat da Maria" cria DUAS linhas — o
--    consumo (com o preco congelado e o cliente) e a baixa de -3 no estoque —
--    e a segunda nao guardava ponteiro para a primeira. Sem o ponteiro, o
--    botao de editar na linha do extrato teria de ADIVINHAR qual consumo
--    corrigir, e editar o consumo errado mexeria no dinheiro de outra pessoa
--    sem ninguem desconfiar.
--
-- 2. O CONSUMO AVULSO: o cliente passa a aceitar vazio.
--
--    Pedido do dono: "tem muitas situacoes que a gente nao tem um cliente
--    cadastrado, nao tem dados dele, de telefone, nome, mas que a pessoa
--    acabou pagando no Pix ali o produto e nao e um cliente recorrente".

-- -----------------------------------------------------------------------------
-- 1. O ponteiro do movimento para o consumo
-- -----------------------------------------------------------------------------

ALTER TABLE "movimentos_estoque" ADD COLUMN "consumo_id" TEXT;

-- ON DELETE CASCADE, de proposito: apagar um consumo lancado por engano tem de
-- DEVOLVER a unidade ao estoque, e neste sistema o estoque e a soma dos
-- movimentos. Sem a cascata, o consumo sumiria e a baixa de -3 ficaria de pe
-- para sempre — o estoque continuaria mentindo e cada linha pareceria certa.
-- A prova de que o consumo existiu fica em "acoes_registradas", igual a
-- exclusao de reserva.
ALTER TABLE "movimentos_estoque"
  ADD CONSTRAINT "movimentos_estoque_consumo_id_fkey"
  FOREIGN KEY ("consumo_id") REFERENCES "consumos_emporio"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- UNICO: um consumo produz NO MAXIMO UMA baixa de estoque. Sem esta trava, um
-- erro na edicao poderia criar uma segunda baixa ao lado da primeira, o
-- estoque cairia em dobro e as duas linhas continuariam parecendo certas.
-- (No PostgreSQL varios NULOS nao colidem num indice unico, entao reposicao,
-- perda e ajuste — que nao vem de consumo — ficam de fora sem atrapalhar.)
CREATE UNIQUE INDEX "movimentos_estoque_consumo_id_key"
  ON "movimentos_estoque"("consumo_id");

-- -----------------------------------------------------------------------------
-- O RELIGAMENTO DO QUE JA EXISTE
--
-- O consumo e a baixa nascem na MESMA transacao, entao o "criado_em" dos dois
-- fica a milissegundos de distancia. Isso permite religar o passado por
-- produto + quantidade + instante.
--
-- SO RELIGA O QUE E 1 PARA 1 NOS DOIS SENTIDOS. Um palpite errado ligaria o
-- botao de editar ao consumo de OUTRA pessoa, e ninguem reclamaria porque a
-- linha continuaria parecendo certa. Par ambiguo fica de fora de proposito.
--
-- E POR QUE ISTO NAO DESFAZ A MIGRACAO quando sobra um sem par, ao contrario
-- da migracao das areas de atuacao: la a linha sem religamento era DADO TORTO
-- (uma reserva que perdia a profissao). Aqui ela e so uma linha antiga sem o
-- botao de editar — a tela explica, e nenhum numero fica errado. Derrubar o
-- deploy por causa disso seria pior que o problema.
--
-- Conferido em producao em 28/12/2026 antes de escrever isto: 17 consumos de
-- produto com estoque e 17 movimentos de venda, casando um a um, com ZERO
-- movimentos com mais de um consumo candidato.
-- -----------------------------------------------------------------------------

WITH pares AS (
  SELECT m."id" AS movimento_id, c."id" AS consumo_id
    FROM "movimentos_estoque" m
    JOIN "consumos_emporio" c
      ON c."produto_id" = m."produto_id"
     AND m."quantidade" = -c."quantidade"
     AND abs(extract(epoch FROM (m."criado_em" - c."criado_em"))) < 2
   WHERE m."tipo" = 'VENDA'
),
so_os_unicos AS (
  SELECT movimento_id, consumo_id
    FROM pares
   WHERE movimento_id IN (
           SELECT movimento_id FROM pares GROUP BY movimento_id HAVING count(*) = 1
         )
     AND consumo_id IN (
           SELECT consumo_id FROM pares GROUP BY consumo_id HAVING count(*) = 1
         )
)
UPDATE "movimentos_estoque" m
   SET "consumo_id" = u.consumo_id
  FROM so_os_unicos u
 WHERE m."id" = u.movimento_id;

DO $$
DECLARE sem_par INTEGER;
BEGIN
  SELECT count(*) INTO sem_par
    FROM "movimentos_estoque"
   WHERE "tipo" = 'VENDA' AND "consumo_id" IS NULL;

  IF sem_par > 0 THEN
    RAISE NOTICE 'Religamento: % movimentos de venda ficaram sem consumo (linhas antigas, sem botao de editar).', sem_par;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. O consumo avulso
-- -----------------------------------------------------------------------------

ALTER TABLE "consumos_emporio" ALTER COLUMN "cliente_id" DROP NOT NULL;

-- O AVULSO OBRIGA "PAGO NA HORA".
--
-- Um avulso "na mensalidade" nao teria DE QUEM cobrar: a conta cairia no fim
-- do mes sem dono, nao entraria em demonstrativo nenhum (eles sao por cliente)
-- e tambem nao entraria no caixa (que so le o NA_HORA). O dinheiro sumiria dos
-- dois lugares e a linha continuaria parecendo certa na tela do emporio.
ALTER TABLE "consumos_emporio"
  ADD CONSTRAINT "consumo_avulso_paga_na_hora"
  CHECK ("cliente_id" IS NOT NULL OR "momento" = 'NA_HORA');
