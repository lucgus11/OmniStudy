-- ═══════════════════════════════════════════════════════════════════════════
--  OmniStudy — migration 003 : signalement des cartes « à corriger »
--  À exécuter UNE FOIS dans Supabase → SQL Editor, AVANT de déployer la nouvelle version.
--  Sans danger pour l'ancienne version de l'app. Idempotent.
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.cards add column if not exists flagged boolean not null default false;
