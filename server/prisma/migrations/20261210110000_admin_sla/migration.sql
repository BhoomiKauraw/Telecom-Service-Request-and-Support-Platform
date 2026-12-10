CREATE TABLE "SlaPolicy" (
    "id" UUID NOT NULL,
    "priority" "TicketPriority" NOT NULL,
    "firstResponseMinutes" INTEGER NOT NULL,
    "resolutionMinutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TicketSla" (
    "ticketId" UUID NOT NULL,
    "priority" "TicketPriority" NOT NULL,
    "firstResponseDueAt" TIMESTAMP(3) NOT NULL,
    "resolutionDueAt" TIMESTAMP(3) NOT NULL,
    "firstResponseAt" TIMESTAMP(3),
    "resolutionAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketSla_pkey" PRIMARY KEY ("ticketId")
);

CREATE UNIQUE INDEX "SlaPolicy_priority_key" ON "SlaPolicy"("priority");
CREATE INDEX "TicketSla_firstResponseDueAt_idx" ON "TicketSla"("firstResponseDueAt");
CREATE INDEX "TicketSla_resolutionDueAt_idx" ON "TicketSla"("resolutionDueAt");

ALTER TABLE "TicketSla" ADD CONSTRAINT "TicketSla_ticketId_fkey"
  FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "SlaPolicy" ("id", "priority", "firstResponseMinutes", "resolutionMinutes", "updatedAt")
VALUES
  (gen_random_uuid(), 'LOW', 1440, 10080, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'MEDIUM', 480, 2880, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'HIGH', 120, 1440, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'URGENT', 30, 240, CURRENT_TIMESTAMP);

INSERT INTO "TicketSla" (
  "ticketId", "priority", "firstResponseDueAt", "resolutionDueAt",
  "firstResponseAt", "resolutionAt", "createdAt", "updatedAt"
)
SELECT
  ticket."id",
  ticket."priority",
  ticket."createdAt" + policy."firstResponseMinutes" * INTERVAL '1 minute',
  ticket."createdAt" + policy."resolutionMinutes" * INTERVAL '1 minute',
  (
    SELECT MIN(comment."createdAt")
    FROM "Comment" AS comment
    JOIN "User" AS author ON author."id" = comment."authorId"
    WHERE comment."ticketId" = ticket."id"
      AND comment."isInternal" = false
      AND author."role" IN ('AGENT', 'ADMIN')
  ),
  CASE WHEN ticket."status" IN ('RESOLVED', 'CLOSED') THEN ticket."resolvedAt" ELSE NULL END,
  ticket."createdAt",
  CURRENT_TIMESTAMP
FROM "Ticket" AS ticket
JOIN "SlaPolicy" AS policy ON policy."priority" = ticket."priority";
