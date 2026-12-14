# Cotação presencial • diagnóstico e recuperação

## Ação imediata na V3.0

1. No celular original, mantenha a conta e a aba abertas. Pause lançamentos nos demais aparelhos. Não limpe o armazenamento, não desinstale o aplicativo e não troque de perfil. Anote o domínio, a lista, o fornecedor, o número de itens respondidos, o percentual e o aviso de sincronização.
2. Em Configurações, use **Baixar backup JSON**. Guarde duas cópias privadas em locais distintos. Repita no computador, com nomes distintos. Se houver conflito, baixe também **Baixar nuvem**. Não use Restaurar, Manter local ou Abrir nuvem durante o diagnóstico. Não envie esses arquivos ao chat ou ao Preview.
3. Baixe [conferir-cotacao.html](conferir-cotacao.html). Em um computador privado, abra o arquivo localmente, inclusive desconectado. Selecione o backup do celular e, se disponível, a cópia da nuvem. Confira lista, fornecedor e respostas item a item. A ferramenta não altera arquivos. A segunda cópia só representa a nuvem se veio de Baixar nuvem. O percentual inclui indisponíveis e é arredondado. Não deduza o número de materiais reais pelo percentual.
4. No Supabase do projeto, abra SQL Editor → New query. Execute separadamente os dois SELECTs de [auditoria-sync.sql](auditoria-sync.sql), que não modificam registros. Confira RLS, políticas e permissões, depois procure 41% na revisão mais recente e nas anteriores. Compare total, número respondido e hora. Os índices são ordinais de cada versão, não identificadores estáveis. Não use o percentual isolado como prova. Se houver mais de uma correspondência, valide pelos arquivos. Não compartilhe dados pessoais.
5. Se o backup do celular não contiver os preços esperados, pare. Preserve o aparelho, o JSON e a tela. Rascunhos incompletos sem preço válido podem existir em entries.raw. O JSON não inclui os arquivos binários do IndexedDB.

## Após homologação e implantação autorizada

- Se a nuvem já contém a cotação correta, valide primeiro em um perfil limpo do computador com a mesma conta. Espere a confirmação, confira revisão pelo botão ⓘ e compare a lista, o fornecedor e os preços. Não faça nova importação.
- Se a nuvem está incompleta e **não há divergências**, use o backup do celular no computador com a base sincronizada. Em Configurações → Recuperar cotação sem substituir a base → Comparar com backup JSON V2 → Comparar cotações, confira as duas bases e as diferenças. Se houver conflito neste computador, não prossiga até conferir os backups. Nunca importe uma lista de teste na produção.
- Para conflito no celular com as respostas locais, compare sem selecionar arquivo. A base é a revisão remota. Somente preços ausentes são adicionados. Respostas divergentes, dados digitados parcialmente no destino, materiais sem correspondência e preços do portal não são substituídos. As demais alterações locais não são mescladas. Caso haja outros registros locais importantes ou divergências, pare e reconcilie com os dois backups. Não use Manter local como atalho.
- Após conferir, escolha Adicionar ausentes uma vez. O aplicativo preserva uma cópia local antes da operação. Aguarde **Sincronizado com sucesso** e anote a revisão. Repita a consulta somente leitura e valide em um segundo perfil limpo. Compare preço por preço, a quantidade e as respostas indisponíveis. A contagem pode ser maior que 41% se houver novas respostas. Não descarte os backups.
- Em caso de HTTP 401, confira a sessão depois de preservar as cópias. Para 403, confira RLS e vínculo. Para 409 aguarde a releitura. Para 413 ou falha local, não limpe o armazenamento. Pause edições e preserve os arquivos. Duas abas escrevendo no mesmo perfil podem bloquear a gravação local.

## Evidência e arquitetura

A V3.0 (34e24aef) comparava a revisão remota com a local e pausava em conflito em qualquer diferença, mesmo num aparelho novo. Na reprodução com respostas HTTP controladas, o segundo login mostrou zero listas na revisão local 0 enquanto conflict.payload continha uma lista da revisão 1. Não havia consulta periódica às versões após o sucesso. O temporizador de 60 segundos de prices.js consulta somente o portal. O POST era adiado 800 ms a cada edição. Esses defeitos explicam visibilidade desatualizada, mas a posição dos dados reais depende da conferência acima.

| Conteúdo | Persistência |
|---|---|
| Listas, escolas, turmas, itens, variações, fornecedores, clientes | public.millebox_versions.payload, coleções lists, schools, suppliers, clients |
| Respostas presenciais | lists[].items[].prices e entries por ID de fornecedor, positions, history. Ausência significa pendente, null significa indisponível |
| Custos, orçamentos, pedidos, logística, pagamentos, histórico | lists[].finance, deals, dispatch, ledger e events no mesmo JSON |
| Fotos e arquivos | IDs e fila pendingPhotos no JSON, originais locais em IndexedDB, fotos de produtos enviadas ao Storage privado e prévias em choice_photos conforme 005. Anexos originais de listas locais não são replicados |
| Retornos dos portais | Esquema millebox_portal, requests.answer, leads, choice_orders e choice_proposals. RPCs e autorização próprios. Dados incorporados à operação entram nas versões |
| V1 | quotation_drafts é legado, leitura manual. Não usar para recuperar uma cotação da V3 |
| Aparelho | localStorage por origem e perfil, chave millebox:2.0 e envelope com proprietário, revisão, token, snapshot e pendência. Preview padrão isolado, sem sincronização operacional |

A 001 permite leitura e inclusão pelo próprio usuário e impõe unicidade por revisão e token. Um HEAD anônimo com chave publicável retornou 401 para versões e 200 para a rota legada com limite zero. Não comprova o conteúdo nem as políticas instaladas. Não houve acesso administrativo, gravação ou consulta a dados de clientes. A verificação pública da V3.0 foi concluída no [GitHub Actions](https://github.com/millestorekids/millebox-escolar/actions/runs/49376148908).

## Funcionamento e limites

A fila compacta edições na última fotografia completa, sem registrar cada tecla no banco. Gravação local imediata, tentativa em 800 ms com limite de 5 segundos de digitação contínua. Releitura no login, retorno online, foco e visibilidade, além de 30 segundos enquanto a sessão estiver ativa. Falhas repetem com espera progressiva até 60 segundos. O sistema operacional pode suspender abas. Após reinício sem internet a autenticação exige reconexão. Não há garantia de envio com o navegador fechado.

A versão remota precisa ser válida, mais nova, sem remoção de respostas nem esvaziamento de coleções inteiras e sem edições locais pendentes. Conflitos pausam a escrita. A confirmação usa revisão, proprietário, token e conteúdo retornado na inclusão. A revisão anterior continua no banco. A primeira atualização de um aparelho com base anterior ao hotfix também preserva cópia local. A atribuição é por revisão, com eventos identificados quando disponíveis. O horário exibido é o da confirmação ou leitura bem-sucedida no aparelho. Fotos têm fila e indicador separados. A comparação JSON é específica para preços presenciais, não é uma mesclagem geral de bancos.

## Implantação e reversão

Para a mesma conta, não é preciso executar SQL adicional. O Preview padrão é apenas local para dados comerciais. Homologue com dados fictícios. Para testar com Supabase real separado use MB_TEST_URL e MB_TEST_PUBLIC_KEY de um projeto de teste com as migrações correspondentes. Não aponte o Preview padrão para produção.

A 006 é opcional e ainda não foi aplicada. Cada empresa é identificada pela conta titular da base. Em homologação, valide a 001, preserve uma exportação e aplique migrations/006_team_sync.sql uma única vez. O administrador SQL deve conferir IDs em Authentication e criar cada vínculo explicitamente. Exemplo para substituir pelos UUIDs conferidos apenas em ambiente autorizado.

```sql
insert into public.mb_team_members(member_id,owner_id,access_level)
values ('UUID_DO_MEMBRO','UUID_DA_TITULAR','editor');
```

Habilite MB_TEAM_SYNC=006 apenas após a migração, com novo build. Membros usam perfil separado e vazio. Um cache pessoal preenchido bloqueia troca de base. Não misture dados de contas existentes. Ambos os perfis leem e gravam a base inteira, incluindo clientes e financeiro. Admin também consulta a equipe via mb_team_roster. Somente administrador SQL concede vínculos. actor_id registra o autor real de novas revisões. Para versões anteriores, use user_id. A 006 não transfere anexos privados, gestão de portais, tokens ou permissões de Storage entre contas. A revogação impede novas leituras remotas, mas não apaga cópias já baixadas. Use dispositivos gerenciados.

Para reverter, pause edições, exporte as bases, desative vínculos da equipe afetada com UPDATE de enabled=false filtrado por membro e titular, retire a variável e restaure na Vercel o deployment de 34e24aef. Não remova tabelas nem restaure versões antigas por cima das atuais. A V3.0 anterior volta a exigir resolução manual de revisões diferentes. Não escreva em dispositivos de membros com cache compartilhado após voltar à versão anterior. Use perfis novos e preserve os dados antigos.

## Testes reproduzíveis

- Execute node preview.mjs para Preview local. Para os testes integrados, gere dist com VERCEL_ENV=production, MB_V2_RELEASE=versions-001-approved e MB_TEAM_SYNC=006 somente no computador de testes. Não publique esse build. Os testes interceptam HTTP.
- Com Chromium, Python Playwright e @electric-sql/pglite disponíveis, execute python tests/sync.py e node tests/team.mjs. O adaptador usa autenticação simulada e PostgreSQL descartável com as migrações 001 e 006.
- Execute python tests/check-backup.py. Para first_login.py e account.py gere o build de produção local sem MB_TEAM_SYNC. Para smoke.py, parents.py e portal.py sirva a raiz local na porta 3000. Os testes dos portais usam PGlite. Não há operação financeira, disparo ou escrita em produção.

## Acompanhamento direto no notebook

A operação normal não depende de exportação ou restauração de JSON. A mesma conta e o mesmo domínio bastam quando ambos os dispositivos têm o hotfix e acesso à internet. Deixe o celular original conectado até a confirmação. No notebook, abra Cotações e escolha a mesma lista e fornecedor. Ao voltar à janela ou na consulta periódica, o painel recebe a revisão confirmada. Um foco automático no primeiro preço não impede a atualização. Se estiver digitando, conclua a edição e saia do campo.

A seleção de lista, fornecedor e visualização é preservada no aparelho e não gera uma gravação comercial por si só. Se um dispositivo antigo publicou uma revisão enquanto o celular estava offline, o sistema pode consultar a revisão de origem. Se só mudou a navegação em um dos lados, a versão com alterações comerciais pode avançar sem escolher um arquivo. Se os dois lados alteraram dados comerciais, a comparação direta entre o aparelho e a nuvem continua disponível em Configurações, sem arquivo. Não use o Preview para acessar dados locais do domínio de produção.

O teste tests/sync.py mantém o notebook em Lista completa, com foco automático no preço e progresso inicial de 0%. Simula uma revisão por navegação na versão anterior, 11 respostas offline no celular, perda da resposta do servidor e retorno ao notebook. Confere percentual, valor do primeiro item e preservação do modo de visualização.

## Conflito com fotos pendentes

Na versão com proteção de fotos, procure **Comparar cotações e fotos** em Configurações no dispositivo original. Não selecione arquivo. Confirme antes a revisão, a loja, os preços e os vínculos das fotos. O backup JSON não contém os arquivos do IndexedDB. Não limpe os dados do site nem desinstale o aplicativo. Se o cabeçalho antigo ainda estiver presente, recarregue pela mesma origem, perfil e aplicativo, sem abrir uma segunda aba de edição.

O comparador verifica os arquivos pendentes no IndexedDB da conta e une referências por identificador de lista, item e variação. Preserva as fotos da nuvem. Incompatibilidade de material, variação, arquivo ausente ou mais de três fotos no mesmo produto bloqueia a operação. Confira também outros dados locais antes de autorizar a mesclagem, pois a base continua sendo a nuvem. Em caso de dúvida, cancele.

Depois da confirmação da revisão, o aparelho original tenta enviar os arquivos ao Storage e registrar as prévias. Aguarde o contador de fotos pendentes desaparecer e a confirmação de sincronização mais recente. No segundo aparelho confira os valores e abra as fotos de materiais e variações. A simulação de tests/choices.py usa IndexedDB no Chromium, PostgreSQL descartável, HTTP e Storage simulados. Não comprova o estado dos arquivos reais.

### Aparelho em revisão 0

Revisão 0 indica que não há revisão-base confirmada no aparelho. Quantidades iguais de listas e fornecedores não garantem que os identificadores coincidam. Se os dois lados têm só uma lista e um fornecedor, a comparação permite reconhecer identificadores diferentes com confirmação explícita. A correspondência exige cadastro compatível e vínculo único por material, considerando descrição, quantidade e especificações. Não há aproximação por semelhança de nomes. O sistema usa os identificadores da nuvem e mantém a cópia local anterior. Uma diferença ambígua ou um arquivo pendente que não possa ser recuperado interrompe a operação. Antes de aceitar, confira o fornecedor, a lista, os preços, as fotos e outros dados locais, que não são todos mesclados.
