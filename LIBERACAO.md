# Liberação controlada do MilleBox

Estado em 14/12/2026 • bloqueada. Não promover Preview, não executar SQL em produção e não mesclar enquanto os controles abaixo estiverem pendentes. A v1 continua na main e a tag v1.0-seguranca-20261214 aponta para e8927fea0755b983b81d0a5bb8a9b0e9b0003229.

## Backup e prova de recuperação pelo administrador

1. No painel Supabase, selecione o projeto com referência jgscnjvsaekxzddyxjdh. Em Database → Backups, confirme o último backup concluído, data, retenção, possibilidade de restauração e disponibilidade de PITR. Registre horário UTC, identificador e responsável. Se não houver cópia recuperável, pare. Não use Restore no projeto principal para testar.
2. Se houver Restore to a new project, restaure uma cópia em projeto privado temporário, restrito ao administrador, com integrações de saída desativadas. Não use essa cópia com dados reais para o piloto. Se o plano não permitir, solicite ao administrador uma cópia lógica completa e restauração isolada pelo procedimento oficial de migração do Supabase, incluindo usuários, papéis e políticas. Não compartilhe dumps, senhas ou tokens no chat. O backup JSON do aplicativo não substitui o do banco.
3. Compare origem e cópia no ponto do backup com as consultas de leitura abaixo. Confira também uma amostra autorizada de rascunhos somente no ambiente privado, políticas, índices e integridade de autenticação. Divergência sem explicação impede liberação. Verifique separadamente a disponibilidade do código original de quick-endpoint, configuração e segredos no cofre e arquivos Storage, que não são garantidos por um dump SQL. Não altere a função.

~~~sql
select count(*) as usuarios from auth.users;
select count(*) as rascunhos, count(distinct user_id) as titulares,
 max(updated_at) as ultima_atualizacao from public.quotation_drafts;
select tablename,policyname,cmd from pg_policies
 where schemaname='public' and tablename in ('quotation_drafts','millebox_versions');
select to_regclass('public.millebox_versions') as tabela_v2;
~~~

## Homologação e migração

1. Use o procedimento de login e IA de HOMOLOGACAO.md no projeto existente. A migração já foi ensaiada localmente com PostgreSQL e autenticação simulada. Só prossiga com a migração real após comprovar backup, recuperação e autorização da janela. Na primeira aplicação, confirme que tabela_v2 é nula. Se existir, interrompa e compare o esquema. Abra SQL Editor → New query, cole o arquivo completo migrations/001_millebox_versions.sql, confira a referência do projeto aprovado e execute uma vez. Não desative RLS. Confirme as duas políticas e a ausência de concessões de alteração e exclusão. A tabela nova não importa nem apaga registros da v1.
2. Valide em dois perfis as contas A e B, expiração e renovação, isolamento, sessão em queda de rede, conflito, importação autenticada de imagem e PDF reais do Bosque e igualdade linha a linha com o original. Verifique marcas, quantidades e repetições. Teste em Android e iPhone físicos. Use a função existente sem alterações.
3. Não repita a migração se ela já foi aplicada. A aprovação dos testes de integração é obrigatória antes de publicar o aplicativo. Não substitua a tabela anterior. Repita as consultas e confira RLS. Em erro interrompa e confirme rollback da transação. Não tente corrigir apagando tabelas.
4. O build atual recusa produção de propósito. Antes do merge, revisar separadamente a habilitação do build de produção com configuração pública do projeto correto, sem variáveis de teste. Validar artefato, plano de cache e retorno à v1. Não promover o artefato de Preview. Em produção, antes de editar, guardar JSON v1 e conferir o rascunho local e o remoto. A leitura de quotation_drafts é explícita em Configurações. Após publicar, validar domínio, autenticação, IA e sincronização e conferir recuperação de backup em perfil isolado.

## Retorno à v1

Antes do lançamento, guardar o identificador exato do deployment ativo em Vercel → Deployments → Production e confirmar que aceita Instant Rollback. O GitHub associa a e8927fe o deployment 3AjQ1zfsAusNXkz8kPmJnKnSMgNS. Verificar no painel antes de selecioná-lo.

Em incidente, interromper edições e exportar JSON v2 de cada aparelho, inclusive mudanças pendentes. Em Vercel → Deployments, selecionar o deployment anterior validado e usar Instant Rollback. Verificar o domínio num perfil limpo. Um service worker v2 pode manter a versão em cache. Depois de salvar os backups, remover somente o registro do service worker e o cache millebox-shell do site nas ferramentas do navegador, sem limpar localStorage ou IndexedDB. Em celular sem esse controle usar outro perfil com o backup já protegido e suporte técnico. Confirmar a v1, autenticação, rascunhos anteriores e função de IA. Se o deployment não estiver disponível, criar uma branch a partir da tag, revisar o código e autorizar um redeploy controlado da v1. Não forçar main.

Não excluir millebox_versions e não restaurar o banco inteiro para desfazer uma alteração de interface. Guardar as versões v2 para reconciliação manual. A v1 não lê JSON v2. Restauração de banco exige decisão separada do administrador em caso de dano confirmado.

## Atualização do controle de publicação

O proprietário aprovou manualmente o login e a interpretação no Preview. A sincronização real da v2 ainda requer a migração 001 e validação autenticada. Para habilitar o build definitivo, somente após a comprovação de backup, migração e aprovação do responsável, definir MB_V2_RELEASE como versions-001-approved no escopo Production do projeto Vercel. A variável não é uma credencial. Em Preview o build continua impedindo sincronização mesmo se essa variável for definida. Revogar a variável bloqueia builds futuros, mas não reverte uma publicação ativa. Não promover artefatos de Preview.
