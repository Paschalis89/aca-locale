-- Additive only: every existing glossary rule retains exact behavior.
ALTER TABLE "GlossaryEntry" ADD COLUMN "linguisticProfile" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TYPE "TranslationUsageStage" ADD VALUE 'GLOSSARY_PREVIEW';
