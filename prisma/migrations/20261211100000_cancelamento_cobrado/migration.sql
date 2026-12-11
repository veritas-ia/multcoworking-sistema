-- CANCELAMENTO COBRADO (regra aprovada pelo dono em 09/12/2026).
--
-- O cliente passa a poder cancelar A QUALQUER HORA, pagando:
--   mais de 24h antes ........... nada
--   24h ou menos, acima de 12h .. 50% do valor da reserva
--   12h ou menos ................ 100%
--
-- Isto SUBSTITUI a regra "o cliente so cancela com mais de 12h". A reserva
-- continua com status CANCELADA: inventar um status novo mexeria na agenda, nos
-- relatorios e em todas as travas que hoje leem essa lista.
--
-- NAO RETROAGE. As 43 reservas ja canceladas ficam com as quatro colunas nulas:
-- mandar conta para quem cancelou sob outra regra seria indefensavel. Por isso
-- as colunas nascem NULAS e nenhuma linha existente e tocada.

ALTER TABLE "reservas"
  ADD COLUMN "cancelamento_pedido_em"     TIMESTAMPTZ(3),
  ADD COLUMN "cancelamento_percentual"    INTEGER,
  ADD COLUMN "cancelamento_valor"         DECIMAL(10, 2),
  ADD COLUMN "cancelamento_dispensado_em" TIMESTAMPTZ(3);

-- O percentual e o valor andam JUNTOS: um sozinho seria meia cobranca, que a
-- tela nao saberia mostrar nem o demonstrativo somar. Nenhuma chave
-- estrangeira aponta para essas colunas, entao nao ha como o banco zerar uma e
-- deixar a outra (foi o erro da trava da Parte C da Fase 16, que virou
-- "contrato exige competencia" numa direcao so).
ALTER TABLE "reservas"
  ADD CONSTRAINT "reserva_cancelamento_cobrado_completo" CHECK (
    ("cancelamento_percentual" IS NULL) = ("cancelamento_valor" IS NULL)
    AND (
      "cancelamento_percentual" IS NULL
      OR ("cancelamento_percentual" BETWEEN 1 AND 100 AND "cancelamento_valor" >= 0)
    )
  );

-- Dispensar e sobre uma cobranca que EXISTE. Sem isto, uma reserva sem taxa
-- poderia aparecer como "cobranca dispensada" e a equipe procuraria um valor
-- perdoado que nunca houve.
ALTER TABLE "reservas"
  ADD CONSTRAINT "reserva_dispensa_exige_cobranca" CHECK (
    "cancelamento_dispensado_em" IS NULL OR "cancelamento_valor" IS NOT NULL
  );

-- COBRANCA DE CANCELAMENTO SO EXISTE EM RESERVA CANCELADA.
--
-- O "Desfazer cancelamento" devolve a reserva para CONFIRMADA. Sem esta trava,
-- a linha ficaria dizendo que esta ATIVA e que tem uma taxa de cancelamento a
-- receber — e o demonstrativo cobraria a taxa de uma reserva que vai acontecer.
-- E a mesma razao pela qual descancelar ja limpava `cancelado_em`.
ALTER TABLE "reservas"
  ADD CONSTRAINT "reserva_cancelamento_so_se_cancelada" CHECK (
    "status" = 'CANCELADA'
    OR (
      "cancelamento_pedido_em" IS NULL
      AND "cancelamento_percentual" IS NULL
      AND "cancelamento_valor" IS NULL
      AND "cancelamento_dispensado_em" IS NULL
    )
  );

-- -----------------------------------------------------------------------------
-- Os tres numeros, editaveis em Configuracoes -> Parametros
-- -----------------------------------------------------------------------------
--
-- `janelaCancelamentoHoras` NAO virou numero novo: ele JA era o prazo do
-- cliente e passa a ser a fronteira do "de graca", indo de 12 para 24 horas.
--
-- O MESMO numero diz ate quando o cliente REMARCA sozinho, de proposito. Se
-- fossem dois parametros, a equipe poderia configurar uma janela em que
-- cancelar custa 50% e remarcar continua de graca — e quem quisesse escapar da
-- taxa remarcaria para longe e cancelaria depois com folga, pagando zero.
UPDATE "configuracoes"
   SET "valor" = '24',
       "descricao" = 'Com quantas horas de antecedencia, no minimo, o cancelamento do cliente ainda e de graca. E o mesmo prazo para ele remarcar sozinho. Dentro dessa janela o cancelamento e cobrado.'
 WHERE "chave" = 'janelaCancelamentoHoras';

INSERT INTO "configuracoes" ("chave", "valor", "descricao", "atualizado_em")
VALUES
  (
    'cancelamentoCobrancaIntegralHoras', '12',
    'Faltando este tanto de horas ou menos, o cancelamento do cliente e cobrado por INTEIRO. Acima disso, e dentro da janela de cancelamento, cobra a porcentagem parcial.',
    NOW()
  ),
  (
    'cancelamentoCobrancaParcialPercentual', '50',
    'Quanto cobrar do valor da reserva quando o cliente cancela dentro da janela, mas ainda fora da faixa de cobranca integral.',
    NOW()
  )
ON CONFLICT ("chave") DO NOTHING;

-- A CHAVE PIX, para a mensagem de cancelamento cobrado levar junto com o valor.
--
-- Decisao do dono (09/12/2026): CNPJ copiavel, e nao link com valor dentro —
-- link exigiria conta de cobranca no banco, ou seja, entrar em sistema de
-- pagamento, que o MVP decidiu nao ter. Mora aqui, e nao escrito dentro do
-- texto da mensagem, pela mesma razao do link do Google: a equipe cola uma vez
-- e nao precisa repetir se um dia reescrever a mensagem. VAZIO e um estado
-- normal — a mensagem simplesmente sai sem a chave.
INSERT INTO "configuracoes" ("chave", "valor", "descricao", "atualizado_em")
VALUES (
  'chavePix', '',
  'A chave Pix do coworking (o CNPJ), que vai na mensagem de cancelamento cobrado. Enquanto estiver vazia, a mensagem sai sem a chave.',
  NOW()
)
ON CONFLICT ("chave") DO NOTHING;
