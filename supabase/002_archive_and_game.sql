-- ═══════════════════════════════════════════════════════════════════════════
--  OmniStudy — migration 002 : archivage + jeu Millionnaire
--  À exécuter UNE FOIS dans Supabase → SQL Editor, AVANT de déployer la nouvelle version.
--  Sans danger pour l'ancienne version de l'app (nouvelle colonne avec valeur par défaut).
--  Idempotent : tu peux le relancer sans casser les données.
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.subjects add column if not exists archived boolean not null default false;
alter table public.courses  add column if not exists archived boolean not null default false;

alter table public.sessions drop constraint if exists sessions_mode_check;
alter table public.sessions add  constraint sessions_mode_check
  check (mode in ('cards','blur','podcast','voice','game'));
