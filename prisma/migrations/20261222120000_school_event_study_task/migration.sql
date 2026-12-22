-- AlterTable
ALTER TABLE "school_events" ADD COLUMN     "study_task_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "school_events_study_task_id_key" ON "school_events"("study_task_id");

-- AddForeignKey
ALTER TABLE "school_events" ADD CONSTRAINT "school_events_study_task_id_fkey" FOREIGN KEY ("study_task_id") REFERENCES "task_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Planos criados antes do vínculo só se ligavam à prova pelo título ("Estudar: <prova>", até 80 letras).
-- Um plano por prova e uma prova por plano; na dúvida, vale a prova mais distante.
UPDATE "school_events" AS e
SET "study_task_id" = m."task_id"
FROM (
  SELECT DISTINCT ON (p."event_id") p."event_id", p."task_id"
  FROM (
    SELECT DISTINCT ON (t."id") t."id" AS "task_id", ev."id" AS "event_id"
    FROM "task_templates" t
    JOIN "task_assignments" a ON a."template_id" = t."id"
    JOIN "school_events" ev
      ON ev."family_id" = t."family_id"
     AND ev."child_id" = a."child_id"
     AND ev."kind" = 'exam'
     AND t."title" = left('Estudar: ' || ev."title", 80)
    WHERE t."archived_at" IS NULL
    ORDER BY t."id", ev."date" DESC, ev."id"
  ) p
  ORDER BY p."event_id", p."task_id"
) m
WHERE e."id" = m."event_id";
