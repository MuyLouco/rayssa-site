RAYSSA MD — DADOS PERSISTENTES

A partir desta versão, dados de conta não são mais gravados nesta pasta de deploy.
O Bridge usa por padrão:
  ~/.rayssa-md/site-data

Pode ser alterado pela variável RAYSSA_SITE_DATA_DIR.

Na primeira inicialização, o servidor procura e migra automaticamente os dados legados mais recentes:
- member-auth.json
- commerce-notifications.json
- vapid.json
- avatars/

IMPORTANTE: esta pasta data/ não deve ser usada para distribuir dados reais de usuários em novos ZIPs.
