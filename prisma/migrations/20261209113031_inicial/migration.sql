-- CreateEnum
CREATE TYPE "Period" AS ENUM ('manha', 'tarde', 'noite');

-- CreateEnum
CREATE TYPE "ConfirmationLevel" AS ENUM ('auto', 'foto', 'responsavel');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('agendada', 'em_andamento', 'pausada', 'enviada', 'tentar_de_novo', 'concluida', 'nao_realizada');

-- CreateEnum
CREATE TYPE "Category" AS ENUM ('autocuidado', 'estudo', 'casa', 'organizacao', 'saude', 'familia');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('aprovada', 'tentar_de_novo');

-- CreateEnum
CREATE TYPE "PointReason" AS ENUM ('tarefa', 'troca', 'bonus');

-- CreateEnum
CREATE TYPE "ExperienceStatus" AS ENUM ('ativa', 'sugerida');

-- CreateEnum
CREATE TYPE "RedemptionStatus" AS ENUM ('combinar', 'realizada');

-- CreateEnum
CREATE TYPE "SchoolEventKind" AS ENUM ('prova', 'entrega', 'evento');

-- CreateEnum
CREATE TYPE "SchoolEventSource" AS ENUM ('manual', 'fiap');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('ajuda', 'enviada', 'troca', 'escola', 'conquista', 'resumo', 'convite');

-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('claro', 'escuro');

-- CreateEnum
CREATE TYPE "Contrast" AS ENUM ('padrao', 'alto');

-- CreateEnum
CREATE TYPE "ReadingFont" AS ENUM ('padrao', 'atkinson', 'lexend', 'opendyslexic');

-- CreateEnum
CREATE TYPE "Complexity" AS ENUM ('simples', 'padrao');

-- CreateTable
CREATE TABLE "families" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "families_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guardians" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "pin_hash" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guardians_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_invites" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "invited_by" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "accepted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "children" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "birth_year" INTEGER NOT NULL,
    "school_grade" TEXT NOT NULL,
    "avatar" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "children_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "child_preferences" (
    "child_id" UUID NOT NULL,
    "font_level" SMALLINT NOT NULL DEFAULT 2,
    "theme" "Theme" NOT NULL DEFAULT 'claro',
    "contrast" "Contrast" NOT NULL DEFAULT 'padrao',
    "reading_font" "ReadingFont" NOT NULL DEFAULT 'padrao',
    "extra_spacing" BOOLEAN NOT NULL DEFAULT false,
    "complexity" "Complexity" NOT NULL DEFAULT 'padrao',
    "reduced_motion" BOOLEAN NOT NULL DEFAULT false,
    "sounds" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "child_preferences_pkey" PRIMARY KEY ("child_id")
);

-- CreateTable
CREATE TABLE "guardian_preferences" (
    "guardian_id" UUID NOT NULL,
    "font_level" SMALLINT NOT NULL DEFAULT 2,
    "theme" "Theme" NOT NULL DEFAULT 'claro',
    "contrast" "Contrast" NOT NULL DEFAULT 'padrao',
    "reading_font" "ReadingFont" NOT NULL DEFAULT 'padrao',
    "extra_spacing" BOOLEAN NOT NULL DEFAULT false,
    "complexity" "Complexity" NOT NULL DEFAULT 'padrao',
    "reduced_motion" BOOLEAN NOT NULL DEFAULT false,
    "sounds" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "guardian_preferences_pkey" PRIMARY KEY ("guardian_id")
);

-- CreateTable
CREATE TABLE "device_pairings" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "paired_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_pairings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" UUID NOT NULL,
    "family_id" UUID,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_templates" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "weekdays" SMALLINT[],
    "period" "Period" NOT NULL,
    "time" TEXT NOT NULL,
    "estimated_minutes" INTEGER NOT NULL,
    "confirmation_level" "ConfirmationLevel" NOT NULL,
    "points" INTEGER NOT NULL,
    "skill_id" UUID NOT NULL,
    "child_ids" UUID[],
    "choice_group_id" UUID,
    "archived_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_occurrences" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'agendada',
    "completed_steps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "chosen_order" INTEGER,
    "evidence_path" TEXT,
    "note" TEXT,
    "started_at" TIMESTAMPTZ,
    "submitted_at" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "task_occurrences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "guardian_id" UUID NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "help_requests" (
    "id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "acknowledged_by" UUID,
    "acknowledged_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "help_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_entries" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" "PointReason" NOT NULL,
    "ref_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiences" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "cost" INTEGER NOT NULL,
    "description" TEXT,
    "suggested_by_child_id" UUID,
    "status" "ExperienceStatus" NOT NULL DEFAULT 'ativa',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "redemptions" (
    "id" UUID NOT NULL,
    "experience_id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "status" "RedemptionStatus" NOT NULL DEFAULT 'combinar',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fulfilled_at" TIMESTAMPTZ,

    CONSTRAINT "redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_events" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "source" "SchoolEventSource" NOT NULL DEFAULT 'manual',
    "kind" "SchoolEventKind" NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT,
    "date" DATE NOT NULL,
    "time" TEXT,
    "external_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "recipient_guardian_id" UUID,
    "kind" "NotificationKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "child_id" UUID,
    "read_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guardians_email_key" ON "guardians"("email");

-- CreateIndex
CREATE INDEX "guardians_family_id_idx" ON "guardians"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_invites_token_hash_key" ON "family_invites"("token_hash");

-- CreateIndex
CREATE INDEX "family_invites_family_id_idx" ON "family_invites"("family_id");

-- CreateIndex
CREATE INDEX "children_family_id_idx" ON "children"("family_id");

-- CreateIndex
CREATE INDEX "device_pairings_child_id_idx" ON "device_pairings"("child_id");

-- CreateIndex
CREATE INDEX "skills_family_id_idx" ON "skills"("family_id");

-- CreateIndex
CREATE INDEX "task_templates_family_id_idx" ON "task_templates"("family_id");

-- CreateIndex
CREATE INDEX "task_occurrences_child_id_date_idx" ON "task_occurrences"("child_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "task_occurrences_template_id_child_id_date_key" ON "task_occurrences"("template_id", "child_id", "date");

-- CreateIndex
CREATE INDEX "approvals_occurrence_id_idx" ON "approvals"("occurrence_id");

-- CreateIndex
CREATE INDEX "help_requests_child_id_idx" ON "help_requests"("child_id");

-- CreateIndex
CREATE UNIQUE INDEX "point_entries_ref_id_key" ON "point_entries"("ref_id");

-- CreateIndex
CREATE INDEX "point_entries_child_id_idx" ON "point_entries"("child_id");

-- CreateIndex
CREATE INDEX "experiences_family_id_idx" ON "experiences"("family_id");

-- CreateIndex
CREATE INDEX "redemptions_child_id_idx" ON "redemptions"("child_id");

-- CreateIndex
CREATE INDEX "school_events_child_id_date_idx" ON "school_events"("child_id", "date");

-- CreateIndex
CREATE INDEX "notifications_family_id_created_at_idx" ON "notifications"("family_id", "created_at");

-- AddForeignKey
ALTER TABLE "guardians" ADD CONSTRAINT "guardians_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_invites" ADD CONSTRAINT "family_invites_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "children" ADD CONSTRAINT "children_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_preferences" ADD CONSTRAINT "child_preferences_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardian_preferences" ADD CONSTRAINT "guardian_preferences_guardian_id_fkey" FOREIGN KEY ("guardian_id") REFERENCES "guardians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_pairings" ADD CONSTRAINT "device_pairings_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_occurrences" ADD CONSTRAINT "task_occurrences_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "task_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_occurrences" ADD CONSTRAINT "task_occurrences_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "task_occurrences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_guardian_id_fkey" FOREIGN KEY ("guardian_id") REFERENCES "guardians"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "task_occurrences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_suggested_by_child_id_fkey" FOREIGN KEY ("suggested_by_child_id") REFERENCES "children"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_experience_id_fkey" FOREIGN KEY ("experience_id") REFERENCES "experiences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_events" ADD CONSTRAINT "school_events_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_guardian_id_fkey" FOREIGN KEY ("recipient_guardian_id") REFERENCES "guardians"("id") ON DELETE CASCADE ON UPDATE CASCADE;
