# Piloto privado do Portal dos Pais

Esta branch é exclusiva de Preview. Não mesclar. Para o piloto, usar somente o SQL da pasta piloto, nunca a migração 004 de produção. Mesma infraestrutura Supabase da loja, tabelas e funções com prefixo piloto23_ e chaves de limite separadas. A conta administrativa existente e a cota de IA são compartilhadas. O Preview não sincroniza o documento V2 e não permite convites a fornecedores. As solicitações ficam no banco, enquanto materiais revisados, preços e cadastros ficam no navegador. O resumo do orçamento é gravado ao preparar o link.

1. Antes de alterar o banco, confirmar cópia recuperável e guardar o JSON da loja. Executar 00-conferir.sql. Esperado um operador, duas colunas piloto nulas e zero funções do piloto. Parar se houver divergência.
2. Executar 004-homologacao.sql inteiro uma vez. Esperado operadores_piloto igual a 1. Repetir 00-conferir.sql e verificar duas tabelas e três funções. Sem alteração da Vercel de produção.
3. Executar 01-codigo.sql. Guardar o código em privado. Vale 24 horas para envios. Um novo código invalida o anterior.
4. Usar /pais com uma lista sem dados pessoais de crianças. Em /entrar.html usar a conta da única operadora, no mesmo navegador administrativo até terminar. Cadastrar fornecedor local. Em Solicitações dos Pais interpretar, revisar, cotar, gerar orçamento e abrir a consulta por Preparar WhatsApp sem enviar mensagens.
5. Cancelar a ficha para invalidar a consulta. Para encerrar todo o piloto executar 02-encerrar.sql. O encerramento revoga os três acessos e preserva os dados. A emissão de outro código sozinha não reativa funções revogadas. Definir retenção antes de testes reais. Não divulgar o Preview.
