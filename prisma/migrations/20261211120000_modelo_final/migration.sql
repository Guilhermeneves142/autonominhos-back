-- Modelo final (ADR-0020): family_id em toda tabela de negócio com FK composta para a criança,
-- atribuição de tarefa em tabela própria, bloco de escolha, fuso da família, auditoria,
-- updated_at nas tabelas que mudam, CHECKs e extrato imutável.
-- Sem backfill: as tabelas que ganham colunas NOT NULL sem default (tarefas, pontos, escola,
-- avisos, pareamento) ainda não eram gravadas por nenhum módulo.

-- CreateEnum
CREATE TYPE "ActorKind" AS ENUM ('responsavel', 'crianca', 'sistema');

-- DropForeignKey
ALTER TABLE "approvals" DROP CONSTRAINT "approvals_guardian_id_fkey";

-- DropForeignKey
ALTER TABLE "approvals" DROP CONSTRAINT "approvals_occurrence_id_fkey";

-- DropForeignKey
ALTER TABLE "device_pairings" DROP CONSTRAINT "device_pairings_child_id_fkey";

-- DropForeignKey
ALTER TABLE "help_requests" DROP CONSTRAINT "help_requests_child_id_fkey";

-- DropForeignKey
ALTER TABLE "help_requests" DROP CONSTRAINT "help_requests_occurrence_id_fkey";

-- DropForeignKey
ALTER TABLE "point_entries" DROP CONSTRAINT "point_entries_child_id_fkey";

-- DropForeignKey
ALTER TABLE "redemptions" DROP CONSTRAINT "redemptions_child_id_fkey";

-- DropForeignKey
ALTER TABLE "redemptions" DROP CONSTRAINT "redemptions_experience_id_fkey";

-- DropForeignKey
ALTER TABLE "school_events" DROP CONSTRAINT "school_events_child_id_fkey";

-- DropForeignKey
ALTER TABLE "task_occurrences" DROP CONSTRAINT "task_occurrences_child_id_fkey";

-- DropForeignKey
ALTER TABLE "task_occurrences" DROP CONSTRAINT "task_occurrences_template_id_fkey";

-- DropForeignKey
ALTER TABLE "task_templates" DROP CONSTRAINT "task_templates_skill_id_fkey";

-- DropIndex
DROP INDEX "experiences_family_id_idx";

-- DropIndex
DROP INDEX "point_entries_child_id_idx";

-- DropIndex
DROP INDEX "task_templates_family_id_idx";

-- AlterTable
ALTER TABLE "approvals" ADD COLUMN     "family_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "child_preferences" ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "children" ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "device_pairings" ADD COLUMN     "created_by" UUID,
ADD COLUMN     "device_name" TEXT,
ADD COLUMN     "family_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "experiences" ADD COLUMN     "archived_at" TIMESTAMPTZ,
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "families" ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "family_invites" ADD COLUMN     "revoked_at" TIMESTAMPTZ,
ALTER COLUMN "invited_by" DROP NOT NULL;

-- AlterTable
ALTER TABLE "guardian_preferences" ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "guardians" ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "help_requests" ADD COLUMN     "family_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "ref_id" UUID,
ALTER COLUMN "recipient_guardian_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "point_entries" DROP COLUMN "created_by",
ADD COLUMN     "actor_id" UUID,
ADD COLUMN     "actor_kind" "ActorKind" NOT NULL,
ADD COLUMN     "family_id" UUID NOT NULL,
ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "redemptions" ADD COLUMN     "cost" INTEGER NOT NULL,
ADD COLUMN     "family_id" UUID NOT NULL,
ADD COLUMN     "fulfilled_by" UUID,
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "school_events" ADD COLUMN     "family_id" UUID NOT NULL,
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "skills" ADD COLUMN     "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "task_occurrences" ADD COLUMN     "completed_at" TIMESTAMPTZ,
ADD COLUMN     "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "family_id" UUID NOT NULL,
ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "task_templates" DROP COLUMN "child_ids",
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "choice_groups" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choice_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_assignments" (
    "template_id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_assignments_pkey" PRIMARY KEY ("template_id","child_id")
);

-- CreateTable
CREATE TABLE "audit_entries" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "guardian_id" UUID,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "choice_groups_family_id_idx" ON "choice_groups"("family_id");

-- CreateIndex
CREATE INDEX "task_assignments_child_id_idx" ON "task_assignments"("child_id");

-- CreateIndex
CREATE INDEX "audit_entries_family_id_id_idx" ON "audit_entries"("family_id", "id");

-- CreateIndex
CREATE INDEX "approvals_family_id_created_at_idx" ON "approvals"("family_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "children_id_family_id_key" ON "children"("id", "family_id");

-- CreateIndex
CREATE UNIQUE INDEX "device_pairings_code_hash_key" ON "device_pairings"("code_hash");

-- CreateIndex
CREATE INDEX "experiences_family_id_archived_at_idx" ON "experiences"("family_id", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "experiences_id_family_id_key" ON "experiences"("id", "family_id");

-- CreateIndex
CREATE INDEX "family_invites_email_idx" ON "family_invites"("email");

-- CreateIndex
CREATE INDEX "help_requests_family_id_acknowledged_at_idx" ON "help_requests"("family_id", "acknowledged_at");

-- CreateIndex
CREATE INDEX "notifications_recipient_guardian_id_read_at_idx" ON "notifications"("recipient_guardian_id", "read_at");

-- CreateIndex
CREATE INDEX "point_entries_child_id_id_idx" ON "point_entries"("child_id", "id");

-- CreateIndex
CREATE INDEX "redemptions_family_id_status_idx" ON "redemptions"("family_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "school_events_child_id_source_external_id_key" ON "school_events"("child_id", "source", "external_id");

-- CreateIndex
CREATE INDEX "task_occurrences_family_id_status_idx" ON "task_occurrences"("family_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "task_occurrences_id_family_id_key" ON "task_occurrences"("id", "family_id");

-- CreateIndex
CREATE INDEX "task_templates_family_id_archived_at_idx" ON "task_templates"("family_id", "archived_at");

-- CreateIndex
CREATE INDEX "task_templates_choice_group_id_idx" ON "task_templates"("choice_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "task_templates_id_family_id_key" ON "task_templates"("id", "family_id");

-- AddForeignKey
ALTER TABLE "family_invites" ADD CONSTRAINT "family_invites_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "guardians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_pairings" ADD CONSTRAINT "device_pairings_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_pairings" ADD CONSTRAINT "device_pairings_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_pairings" ADD CONSTRAINT "device_pairings_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "guardians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choice_groups" ADD CONSTRAINT "choice_groups_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_choice_group_id_fkey" FOREIGN KEY ("choice_group_id") REFERENCES "choice_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_template_id_family_id_fkey" FOREIGN KEY ("template_id", "family_id") REFERENCES "task_templates"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_occurrences" ADD CONSTRAINT "task_occurrences_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_occurrences" ADD CONSTRAINT "task_occurrences_template_id_family_id_fkey" FOREIGN KEY ("template_id", "family_id") REFERENCES "task_templates"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_occurrences" ADD CONSTRAINT "task_occurrences_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_occurrence_id_family_id_fkey" FOREIGN KEY ("occurrence_id", "family_id") REFERENCES "task_occurrences"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_guardian_id_fkey" FOREIGN KEY ("guardian_id") REFERENCES "guardians"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_occurrence_id_family_id_fkey" FOREIGN KEY ("occurrence_id", "family_id") REFERENCES "task_occurrences"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_acknowledged_by_fkey" FOREIGN KEY ("acknowledged_by") REFERENCES "guardians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_experience_id_family_id_fkey" FOREIGN KEY ("experience_id", "family_id") REFERENCES "experiences"("id", "family_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_fulfilled_by_fkey" FOREIGN KEY ("fulfilled_by") REFERENCES "guardians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_events" ADD CONSTRAINT "school_events_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_events" ADD CONSTRAINT "school_events_child_id_family_id_fkey" FOREIGN KEY ("child_id", "family_id") REFERENCES "children"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_guardian_id_fkey" FOREIGN KEY ("guardian_id") REFERENCES "guardians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------- Regras que o Prisma não modela (escritas à mão) ----------

ALTER TABLE "child_preferences" ADD CONSTRAINT "child_preferences_font_level_check" CHECK ("font_level" BETWEEN 1 AND 4);
ALTER TABLE "guardian_preferences" ADD CONSTRAINT "guardian_preferences_font_level_check" CHECK ("font_level" BETWEEN 1 AND 4);

ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_points_check" CHECK ("points" >= 0);
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_estimated_minutes_check" CHECK ("estimated_minutes" > 0);
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_time_check" CHECK ("time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_weekdays_check"
  CHECK (cardinality("weekdays") BETWEEN 1 AND 7 AND "weekdays" <@ ARRAY[0,1,2,3,4,5,6]::smallint[]);

ALTER TABLE "school_events" ADD CONSTRAINT "school_events_time_check" CHECK ("time" IS NULL OR "time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_amount_check" CHECK ("amount" <> 0);
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_cost_check" CHECK ("cost" >= 0);
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_cost_check" CHECK ("cost" >= 0);

-- Extrato imutável (ADR-0006): nenhuma linha muda depois de gravada.
-- (DELETE continua possível só pela cascata ao apagar a criança ou a família.)
CREATE FUNCTION "point_entries_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'O extrato de pontos é imutável: lance um novo registro em vez de alterar.';
END;
$$;
CREATE TRIGGER "point_entries_no_update" BEFORE UPDATE ON "point_entries"
  FOR EACH ROW EXECUTE FUNCTION "point_entries_immutable"();

-- Habilidades padrão do app (family_id nulo), as mesmas do @app/domain.
INSERT INTO "skills" ("id", "family_id", "name", "icon", "description") VALUES
  ('00000000-0000-7000-8000-000000000001', NULL, 'Cuidar de mim', 'Sparkles', 'Higiene, vestir-se, se preparar para o dia'),
  ('00000000-0000-7000-8000-000000000002', NULL, 'Organização', 'Backpack', 'Mochila, quarto, materiais e horários'),
  ('00000000-0000-7000-8000-000000000003', NULL, 'Estudo', 'Library', 'Lição, leitura e preparação para provas'),
  ('00000000-0000-7000-8000-000000000004', NULL, 'Ajudar em casa', 'House', 'Tarefas que cuidam do espaço de todos'),
  ('00000000-0000-7000-8000-000000000005', NULL, 'Leitura', 'BookOpen', 'Ler por prazer, todo dia um pouco');
