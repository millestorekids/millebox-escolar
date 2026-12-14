# Portal dos Pais • 2.3

## Liberação separada

1. Liberar a 2.0 conforme LIBERACAO.md e depois a 2.2 conforme PORTAL.md. Conferir a base do PR da 2.3 contra a main atualizada após essas entregas. Preservar ambos os domínios. Não promover o build de Preview. Ele desliga gravações remotas e pode exigir login Vercel.
2. Antes de qualquer SQL de produção, repetir o backup e a prova de restauração de LIBERACAO.md. Registrar confirmação explícita do proprietário e autorização para esta etapa. Confirmar 001 a 003 já aplicadas e a conta de atendimento em millebox_portal.managers. Não repetir scripts aplicados.
3. Validar aviso de privacidade, contato, retenção dos arquivos e logs, descarte, permissões e custos com o responsável. Tratar anexos como não confiáveis. Há verificação de assinatura e tamanho, sem antivírus. Configurar proteção de tráfego e tamanho no gateway do Supabase, validar IP de origem e impedir registro de corpos. Verificar que quick-endpoint rejeita acesso sem autenticação. Não alterar essa função.
4. No SQL Editor administrativo executar uma vez migrations/004_parent_portal.sql completo. Cria inbox (um destinatário) e leads (contato, consentimento, arquivo privado bytea, estado e orçamento), índices leads_owner e leads_hash e índices das restrições. RLS sem políticas diretas para clientes. Usa managers, consume, peer e limits da 2.2. Manter o esquema privado fora da API. Os três RPCs públicos usam security definer. Só anon envia ou consulta por segredo. Só authenticated com permissão e titularidade gerencia. Conferir inbox vazia e substituir o marcador pelo UUID de Authentication → Users autorizado na 2.2.

~~~sql
select owner_id from millebox_portal.inbox;
-- Executar separadamente apenas se vazio
insert into millebox_portal.inbox(owner_id) values ('UUID_DA_CONTA'::uuid);
~~~

5. Após aprovação, manter as duas liberações anteriores, definir MB_PARENT_RELEASE=parents-004-approved somente em Production na Vercel e publicar o commit revisado da 2.3 via merge autorizado. Verificar /pais e /orcamento sem login, em janela privada e celular no domínio https://escolar.millestorekids.com.br. Testar links pelo WhatsApp. Conferir redirecionamentos Auth, CORS e login nas duas origens. O armazenamento do navegador é separado por domínio. Não preencher produção com dados fictícios.
6. Em homologação isolada, testar recusa sem consentimento, câmera, PDF, duplicidade, isolamento de conta, revisão, orçamento e cancelamento. Para repetir localmente com Chromium, Playwright Python e @electric-sql/pglite instalados, servir o repositório com python3 -m http.server 3000 --bind 127.0.0.1 e executar node tests/portal.mjs e python3 tests/parents.py. O navegador usa um adaptador local com autenticação e IA simuladas.

## Atendimento

O envio aceita PDF, JPEG e PNG até 4 MiB. Até 5 envios por IP por hora e 100 globais por dia. Repetição do mesmo arquivo e formulário em 24 h não gera outra ficha. Indícios de duplicidade exigem conferência. Não incluir dados da criança.

Em Solicitações dos Pais, conferir arquivo e autorização. A interpretação exige ação explícita da equipe autenticada. Até 60 leituras por hora por conta, 3 tentativas de interpretação por ficha e 40 por dia por conta neste fluxo. Esses limites não controlam chamadas independentes ao Gemini pela importação administrativa. Monitorar a cota do provedor.

Conferir ano, materiais, quantidades e dúvidas antes de cotar. Revisar validade e frete ao reaproveitar preços. Conferir a margem antes de gerar orçamento. A consulta por posse do link exibe materiais, quantidades e total por até sete dias. Revisar se a oferta cobre esse prazo. Novo link invalida o anterior. Enviar individualmente pelo WhatsApp e registrar a etapa manualmente. Conversão em pedido é um estado comercial interno, sem cobrança automática.

## Retorno

Interromper divulgação, cancelar orçamentos afetados e, com autorização administrativa, suspender as funções abaixo. Remover MB_PARENT_RELEASE e restaurar o deployment validado da 2.2 na Vercel. Verificar login, sincronização e portal de fornecedores. Preservar dados e reconciliar solicitações recebidas durante a janela. Para reativar após correção usar somente os GRANT finais da 004 e novo build aprovado.

~~~sql
revoke execute on function public.mb_submit_list(jsonb,text,text), public.mb_view_estimate(text) from anon;
revoke execute on function public.mb_manage_lists(text,uuid,integer,integer,text,jsonb) from authenticated;
~~~
