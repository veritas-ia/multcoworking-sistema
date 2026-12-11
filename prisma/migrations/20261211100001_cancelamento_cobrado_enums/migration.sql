-- Os dois valores de enum do cancelamento cobrado, em migracao SEPARADA.
--
-- O PostgreSQL nao deixa USAR um valor de enum na mesma transacao em que ele e
-- criado, e cada arquivo de migracao roda numa transacao. Ja aconteceu duas
-- vezes neste projeto (o decimo primeiro modelo e o RECEBIMENTO_DESFEITO):
-- juntar as duas coisas num arquivo so faz a migracao falhar no deploy, e aí o
-- container nao sobe.
ALTER TYPE "TipoDeAcao" ADD VALUE IF NOT EXISTS 'COBRANCA_CANCELAMENTO_DISPENSADA';
ALTER TYPE "ChaveTemplate" ADD VALUE IF NOT EXISTS 'cancelamento_cobrado';
