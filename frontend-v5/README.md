# Rayssa Web — migração do frontend independente
Base: Rayssa-Web-v4.4-Projeto.zip aprovado pelo proprietário. O novo frontend usa React, componentes próprios e a folha de estilos do projeto 4.4; não importa HTML, CSS ou scripts visuais legados. O bundle estático é publicado em /nova.html, no mesmo domínio da aplicação existente, sem mudar o login padrão ou interromper rotas anteriores.
## Construção
npm ci
node scripts/build-production.mjs
node scripts/test-production.mjs
O build fornece publish/nova.html, rayssa-v5.css, rayssa-v5.js e fontes. O Cloudflare serve os artefatos em public/.
## Integração
Sessões via cookies (API original); login e registro por e-mail, Google Identity Services, status, assinaturas, planos, VIP, carteira, Pix, renovação, troca e cancelamento de grupo, pagamentos, notificações, verificação WhatsApp e preferências usam os endpoints existentes. Nenhum valor fictício no painel real. Operações de escrita exigem interação.
## Limitações antes do corte de produção
Os testes interceptam as chamadas de rede: não efetuam login, crédito, compra ou cancelamento reais. O proprietário precisa validar o fluxo Google, Pix e verificação WhatsApp no ambiente publicado. O painel administrativo, o avatar e páginas auxiliares PPP/NGL, suporte e termos ainda não foram migrados para o novo projeto. A interface antiga permanece disponível até a migração desses fluxos; não é carregada dentro da nova interface.
