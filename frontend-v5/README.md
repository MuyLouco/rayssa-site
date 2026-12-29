# Rayssa Web — migração do frontend independente
Base: Rayssa-Web-v4.4-Projeto.zip aprovado pelo proprietário. O novo frontend usa React, componentes próprios e a folha de estilos do projeto 4.4; não importa HTML, CSS ou scripts visuais legados. O bundle estático é publicado nas rotas principais /, /inicio, /membro e também /nova, no mesmo domínio da API existente.
## Construção
npm ci
node scripts/build-production.mjs
node scripts/test-production.mjs
O build fornece publish/nova.html, rayssa-v5.css, rayssa-v5.js e fontes. O Cloudflare serve os artefatos em public/.
## Integração
Sessões via cookies (API original); login e registro por e-mail, Google Identity Services, status, assinaturas, planos, VIP, carteira, Pix, renovação, troca e cancelamento de grupo, pagamentos, notificações, verificação WhatsApp e preferências usam os endpoints existentes. Nenhum valor fictício no painel real. Operações de escrita exigem interação.
## Limitações antes do corte de produção
Os testes interceptam as chamadas de rede: não efetuam login, crédito, compra ou cancelamento reais. O proprietário precisa validar o fluxo Google, Pix e verificação WhatsApp no ambiente publicado. O painel administrativo e páginas auxiliares PPP/NGL, suporte e termos ainda não foram migrados para o novo projeto. Continuam em rotas próprias, sem carregar estilos legados na aplicação principal.

## Migração 5.1 — referência do usuário
As rotas principais /, /inicio e /membro usam a mesma aplicação independente. O painel de visão geral segue o print enviado: saudação e botão em coluna, cartões de grupos e saldo em duas colunas, cartão de conexão próprio e barra de navegação inferior. Os hashes existentes em português são aceitos. O painel administrativo e páginas auxiliares continuam em rotas próprias; nenhuma folha ou componente visual legado é importado nas páginas principais. A versão anterior está preservada no histórico Git.
