# Migração `0020_gm_npc_portrait_asset`

## Resumo
Adiciona a coluna opcional e retrocompatível `portrait_asset_id` à tabela `gm_npc`, referenciando `gm_asset(id)` com `ON DELETE SET NULL`.

- NPCs antigos sem retrato continuam válidos (`portrait_asset_id IS NULL`).
- Os arquivos de retrato permanecem no storage privado autorizado da campanha (`gm_asset`, tipo `npc-portrait`, Cloudflare R2 em produção ou storage local de dev), servidos exclusivamente por `/api/mesa/:campaignId/assets/:assetId/file` (com `?variant=thumb` para miniaturas da tabela) e protegidos por ACL de campanha e visibilidade do NPC.

## Aplicação (forward)
Arquivo gerado por Drizzle: `drizzle/0020_gm_npc_portrait_asset.sql`

```sql
ALTER TABLE "gm_npc" ADD COLUMN "portrait_asset_id" text;
ALTER TABLE "gm_npc" ADD CONSTRAINT "gm_npc_portrait_asset_id_gm_asset_id_fk"
  FOREIGN KEY ("portrait_asset_id") REFERENCES "public"."gm_asset"("id")
  ON DELETE set null ON UPDATE no action;
```

Comando padrão:
```bash
npm run db:migrate
```

## Rollback seguro
Reverter a coluna não apaga NPCs nem arquivos já enviados em `gm_asset` (estes permanecem privados e isolados por campanha):

```sql
ALTER TABLE "gm_npc" DROP CONSTRAINT IF EXISTS "gm_npc_portrait_asset_id_gm_asset_id_fk";
ALTER TABLE "gm_npc" DROP COLUMN IF EXISTS "portrait_asset_id";
```

Se desejar remover também o registro no journal de migrações Drizzle após reverter o código para a versão anterior:
```sql
DELETE FROM "drizzle"."__drizzle_migrations"
WHERE hash = (
  SELECT hash FROM "drizzle"."__drizzle_migrations"
  ORDER BY created_at DESC LIMIT 1
);
```
(Confirme antes com `SELECT * FROM "drizzle"."__drizzle_migrations" ORDER BY created_at DESC LIMIT 3;` que a entrada mais recente corresponde à `0020_gm_npc_portrait_asset`.)
