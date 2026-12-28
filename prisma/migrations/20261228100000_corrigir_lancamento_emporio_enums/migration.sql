-- Os tres valores de enum da correcao de lancamento, em migracao SEPARADA.
--
-- O PostgreSQL nao deixa USAR um valor de enum na mesma transacao em que ele e
-- criado, e cada arquivo de migracao roda numa transacao. Ja aconteceu tres
-- vezes neste projeto (o decimo primeiro modelo, o RECEBIMENTO_DESFEITO e a
-- dispensa da cobranca): juntar as duas coisas num arquivo so faz a migracao
-- falhar no deploy, e ai o container nao sobe.
ALTER TYPE "TipoDeAcao" ADD VALUE IF NOT EXISTS 'CONSUMO_EDITADO';
ALTER TYPE "TipoDeAcao" ADD VALUE IF NOT EXISTS 'CONSUMO_EXCLUIDO';
ALTER TYPE "TipoDeAcao" ADD VALUE IF NOT EXISTS 'MOVIMENTO_EDITADO';
