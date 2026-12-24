# Rayssa Site v1 + Bridge

Pacote para extrair por cima da pasta `rayssa-bridge-v0.2` no CloudPaniel.

## O que mudou
- Home pública profissional.
- Área do membro separada (base visual; contas reais entram numa próxima fase).
- Painel do dono em `/painel.html`.
- Login com sessão HttpOnly; a chave da Bridge não aparece no navegador.
- Lista real de grupos e envio de mensagem continuam funcionando dentro do painel do dono.
- Eventos de grupos são enviados apenas ao WebSocket autenticado `/ws/owner`.

## .env
Adicione preferencialmente:
OWNER_USERNAME=admin
OWNER_PASSWORD=sua-senha-forte

Compatibilidade: se `OWNER_PASSWORD` não existir, o servidor usa `SITE_TEST_KEY` como senha temporária do dono.


## v1.3 — Control Bus
`POST /api/owner/control` encaminha ações administrativas autorizadas para a Rayssa pelo WebSocket autenticado. O bot responde por `control.result`/`control.error`. Isso permite novas interfaces no site sem criar uma rota nova na Bridge para cada recurso.
