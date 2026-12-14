# Portal de fornecedores • 2.2

## Operação após a liberação

1. Entre como administrador. Escolha a lista em Cotações e abra Solicitar por link. Marque uma ou várias lojas e, opcionalmente, apenas itens sem oferta válida. Confira o título público e as observações para retirar qualquer informação pessoal. Escolha um prazo de 1 a 30 dias. Personalize a mensagem com {loja}, {lista} e {prazo}.
2. Gere os links. Use Copiar ou WhatsApp em cada loja e confirme o envio no WhatsApp. Reenviar preserva o link enquanto o painel estiver aberto. Depois de fechar, um novo envio exige invalidar o anterior e gerar outro. Cancele se enviar ao destinatário errado. Atualizar respostas mostra os estados Aguardando, Acessado, Preenchimento iniciado, Recebido, Expirado e Cancelado.
3. O fornecedor abre /fornecedor#... no celular, responde ao menos uma linha, deixa pendências em branco e informa condições comerciais. Indisponível não tem preço. O rascunho é local. Envio parcial também é definitivo. Reveja antes de confirmar. Para correções gere outro convite.
4. Após autenticação, ao reconectar, a cada minuto com a aba visível ou ao atualizar o painel, respostas são incorporadas como colunas independentes, mantendo preços presenciais e propostas anteriores. Cada convite recebe uma coluna própria. Mudanças de material impedem uso automático da linha. Alternativas, vencidos e propostas antigas sem validade exigem revisão. A estimativa compara lojas isoladas e grupos até oito fontes. Com mais fontes compara lojas e divisão geral. Desconto condicionado a mínimo e exigências logísticas podem exigir ajuste manual. Não há garantia de ótimo global.
5. Consulte o histórico da lista. Exatas exigem nome normalizado e atributos compatíveis. Apenas ofertas vigentes, exatas e confirmadas pelo operador podem preencher campos intocados. Referências prováveis ou incompletas exigem revisão. Duplique listas da mesma escola, série e ano antes de personalizar. Revise frete e desconto na nova negociação.

## Limites e segurança

- Implementação inicial baseada no objetivo recebido. Links são credenciais de posse, sem verificação de identidade do destinatário. Não publique links em grupos. O navegador pode conservar o link no histórico. Use HTTPS. Não envie o fragmento a ferramentas de monitoramento.
- Cada segredo tem 256 bits aleatórios. A aplicação envia ao banco apenas seu SHA-256 durante a criação. No portal usa POST com o segredo no corpo. Não registrar corpos nessas rotas. Sem acesso direto às tabelas internas por anon ou authenticated. Funções com search_path vazio, autorização por conta e filtro por proprietário. As respostas usam centavos inteiros. A indisponibilidade usa null. A ordem original e linhas repetidas são preservadas.
- As respostas são mantidas separadas do documento de cotações. O JSON administrativo contém o que foi aplicado, sem incluir o registro integral de convites. Planejar retenção dos registros e controle de volume no gateway antes de abrir a usuários externos. O fluxo não dispara mensagens automáticas.
- O Preview da Vercel permanece sem escrita no banco. Não enviar o endereço protegido do Preview aos fornecedores. Não usar dados reais nos testes locais.

## Sequência de liberação

1. Concluir primeiro o PR da versão 2.0 e o procedimento de LIBERACAO.md. Confirmar cópia recuperável, migração 001, login, renovação, conflito, isolamento e sincronização reais. Não mesclar este PR na branch da 2.0 antes disso. Após o merge da 2.0, revisar a base deste PR contra main.
2. Antes de alterar o Supabase, confirmar novo backup recuperável e a janela aprovada. Revisar migrations/002_supplier_portal.sql e migrations/003_supplier_terms.sql. Executar nessa ordem uma vez no SQL Editor como administrador. Não expor o esquema millebox_portal na API. Não há criação de contas, alteração de rascunhos anteriores ou autorização automática de usuários.
3. Conferir o UUID da conta em Authentication → Users e conceder acesso no SQL Editor administrativo com o comando abaixo substituindo o marcador. Não informar senha nem chave privada.

~~~sql
insert into millebox_portal.managers(user_id)
values ('UUID-DA-CONTA-ADMINISTRATIVA'::uuid)
on conflict do nothing;
~~~

4. Testar o controle de acesso com as contas autorizadas. Conferir o endereço público e ausência de proteção da Vercel na página do fornecedor. Validar convite, resposta e importação com uma solicitação real autorizada. Antes do lançamento geral, confirmar se o serviço PostgREST aceita os RPCs e mantém as demais tabelas privadas. O teste local não verifica o gateway.
5. Habilitar MB_SUPPLIER_RELEASE com valor portal-003-approved no escopo Production somente durante a liberação autorizada, mantendo o controle de produção da v2.0. Confirmar o build e a página /fornecedor.html. A variável controla a interface. Para suspender acesso no servidor, revogar EXECUTE nas funções e revogar solicitações abertas antes do rollback. Não apagar as tabelas.

## Verificação local

Utilize Python com Playwright, Chromium e Node. Na raiz, rode node preview.mjs e sirva a raiz com python3 -m http.server 3000 --bind 127.0.0.1. Em outro terminal:

~~~sh
npm install --prefix /tmp/mb-portal-test --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
NODE_PATH=/tmp/mb-portal-test/node_modules python tests/portal.py
python tests/smoke.py
python tests/pilot.py
python tests/preview.py
~~~

O teste do portal executa as duas migrações em PostgreSQL descartável via PGlite. Usa perfis de navegador separados e um adaptador local no lugar do transporte PostgREST e da autenticação Supabase. Não há dependência nova no aplicativo.

## Inventário e retorno

Não executar em produção antes de confirmação explícita do backup restaurável e autorização. Ver LIBERACAO.md para prova da restauração e retorno da v2.0. A 001 cria public.millebox_versions, políticas own_read e own_insert. A 002 cria o esquema privado millebox_portal, managers e requests com RLS sem políticas para o cliente, índice por dono e os RPCs mb_admin_requests e mb_supplier_quote. A 003 move as assinaturas antigas para o esquema privado, acrescenta campos de acompanhamento e condições, limits com RLS e funções privadas consume e peer. Somente authenticated pode chamar a administração e somente anon pode responder pelos novos RPCs públicos. Os controles usam 30 acessos/minuto por convite, 120 por endereço, 1500 globais e 100 criações por hora por administrador. Validar cabeçalhos do proxy, rotacionar dados de limites segundo a política de retenção e configurar limites de tráfego na borda. Nenhuma escrita em auth.users, quotation_drafts ou na função Gemini.

Na transição preserve ambos os domínios na Vercel. Use https://escolar.millestorekids.com.br para links novos. Armazenamento e cache são específicos da origem. Na origem antiga baixe JSON, confira sincronização e preserve a cópia. No domínio oficial confira a conta e prefira a versão mais recente. Nunca restaure JSON sem comparar. Verifique o navegador anônimo sem proteção Vercel antes de distribuir links.

Em incidente, suspender emissão, revogar links em aberto e bloquear os RPCs com os comandos abaixo pelo administrador autorizado. Fazer rollback do deployment na Vercel para a última versão validada. Preservar as tabelas, não reverter o banco inteiro. Reativar somente após correção, com GRANT EXECUTE para authenticated na primeira função e anon na segunda.

~~~sql
revoke execute on function public.mb_admin_requests(text,text,text,uuid,text,jsonb,integer,text,text) from authenticated;
revoke execute on function public.mb_supplier_quote(text,jsonb,jsonb,boolean) from anon;
~~~

## Excluir testes com segurança

- Em Cotações, escolha a lista e a loja. Excluir cotação permite selecionar uma resposta por data e identificador ou os preços presenciais e reaproveitados daquela loja na lista. As outras propostas permanecem.
- Em Fornecedores, Excluir fornecedor remove o cadastro e todas as suas cotações e históricos de preço, inclusive em listas arquivadas. Confira os nomes antes de marcar a confirmação. Para manter o histórico, prefira editar a situação para Inativo. Se houver convite ativo, cancele em Solicitar por link na lista indicada. Se necessário, reative a lista ou a loja para acessar a solicitação.
- A cópia automática em Configurações restaura o conjunto completo daquele momento. Baixe o JSON mais recente antes de recuperar uma cópia. Aguarde Salvo na nuvem antes de trocar de aparelho e abra a versão mais recente no outro aparelho.
- O aplicativo filtra respostas excluídas para não reinseri-las. Revisões antigas, registros privados do portal, atividades, pedidos e orçamentos salvos são preservados. Restaurar um backup anterior pode trazer os dados de volta.
