-- O MODELO DA MENSAGEM de cancelamento cobrado.
--
-- Entra pela MIGRACAO, e nao pelo seed: o deploy roda `migrate deploy` e NAO
-- roda o seed. Modelo que existe so no seed nunca chega em producao, e a
-- mensagem ficaria sem texto para enviar — o cliente seria cobrado sem receber
-- aviso nenhum.
--
-- O texto fala do VALOR e da CHAVE PIX, que e o que o de `reserva_cancelada`
-- nao faz. {{pix}} sai vazio enquanto a equipe nao colar o CNPJ no painel.
INSERT INTO "templates_mensagem" ("id", "chave", "texto", "descricao", "atualizado_em")
VALUES (
  gen_random_uuid()::text,
  'cancelamento_cobrado',
  E'Olá, {{nome}}! Sua reserva da {{sala}} em {{data}}, das {{inicio}} às {{fim}}, foi cancelada.\n\nComo o cancelamento foi feito dentro do prazo de cobrança, há uma taxa de {{valor}}, conforme nossa política de cancelamento.\n\nPix (CNPJ): {{pix}}\n\nQualquer dúvida, é só falar com a recepção. Obrigado!',
  'Cancelamento feito dentro do prazo de cobranca. Leva o valor cobrado e a chave Pix.',
  NOW()
)
ON CONFLICT ("chave") DO NOTHING;
