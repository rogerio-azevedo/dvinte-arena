-- Guarded rollback 0028 -> 0027 (Step 1 pré-ativação APENAS).
-- PROIBIDO após qualquer troca/desvínculo que tenha arquivado linhas em `gm_hero`.
-- Se houver qualquer `gm_hero` arquivado, múltiplos registros por (campaign_id, owner_id)
-- ou trilha em `gm_hero_binding_audit` / `gm_hero_binding_invite`, esta transação ABORTA
-- fail-closed com RAISE EXCEPTION. Nesses casos, use EXCLUSIVAMENTE o kill-switch
-- `GM_HERO_BINDING_ENABLED=false` mantendo o código 0028-aware e o schema 0028.

BEGIN;

DO $$
DECLARE
  archived_count integer;
  multi_row_pairs integer;
  audit_count integer;
  invite_count integer;
BEGIN
  SELECT count(*) INTO archived_count
  FROM "gm_hero"
  WHERE "status" <> 'active' OR "archived_at" IS NOT NULL;

  SELECT count(*) INTO multi_row_pairs
  FROM (
    SELECT "campaign_id", "owner_id"
    FROM "gm_hero"
    GROUP BY "campaign_id", "owner_id"
    HAVING count(*) > 1
  ) dup;

  SELECT count(*) INTO audit_count FROM "gm_hero_binding_audit";
  SELECT count(*) INTO invite_count FROM "gm_hero_binding_invite";

  IF archived_count > 0 OR multi_row_pairs > 0 THEN
    RAISE EXCEPTION
      'UNSAFE_ROLLBACK_ARCHIVED_HEROES_PRESENT: existem % herói(s) arquivado(s) e % par(es) (campaign_id, owner_id) com múltiplas linhas em gm_hero. Reverter o schema 0028->0027 ou o binário para pré-0028 pode escolher ficha errada ou vazar histórico. Use EXCLUSIVAMENTE o kill-switch GM_HERO_BINDING_ENABLED=false mantendo o código 0028-aware e o schema 0028.',
      archived_count, multi_row_pairs;
  END IF;

  IF audit_count > 0 OR invite_count > 0 THEN
    RAISE EXCEPTION
      'UNSAFE_ROLLBACK_BINDING_HISTORY_PRESENT: existem % registro(s) em gm_hero_binding_audit e % em gm_hero_binding_invite. Não descarte trilha auditável; use GM_HERO_BINDING_ENABLED=false mantendo o schema 0028.',
      audit_count, invite_count;
  END IF;
END $$;

-- Recria a unicidade original ANTES de remover o índice parcial (sem janela sem guarda)
ALTER TABLE "gm_hero" ADD CONSTRAINT "gm_hero_campaign_owner" UNIQUE ("campaign_id", "owner_id");
DROP INDEX IF EXISTS "gm_hero_active_campaign_owner_uidx";
DROP INDEX IF EXISTS "gm_hero_campaign_owner_status_idx";
ALTER TABLE "gm_hero" DROP CONSTRAINT IF EXISTS "gm_hero_status_archived_check";
ALTER TABLE "gm_hero" DROP CONSTRAINT IF EXISTS "gm_hero_archived_by_user_id_user_id_fk";
ALTER TABLE "gm_hero"
  DROP COLUMN IF EXISTS "source_roster_id",
  DROP COLUMN IF EXISTS "status",
  DROP COLUMN IF EXISTS "revision",
  DROP COLUMN IF EXISTS "archived_at",
  DROP COLUMN IF EXISTS "archived_reason",
  DROP COLUMN IF EXISTS "archived_by_user_id",
  DROP COLUMN IF EXISTS "superseded_by_hero_id",
  DROP COLUMN IF EXISTS "preserved_roster_id";
DROP TABLE IF EXISTS "gm_hero_binding_audit";
DROP TABLE IF EXISTS "gm_hero_binding_invite";

COMMIT;
