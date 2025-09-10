-- CreateEnum
CREATE TYPE "public"."LeaveKind" AS ENUM ('FULL_DAY', 'PARTIAL');

-- CreateEnum
CREATE TYPE "public"."LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELED');

-- AlterTable
ALTER TABLE "public"."unavailabilities" ADD COLUMN     "leaveRequestId" UUID;

-- CreateTable
CREATE TABLE "public"."leave_requests" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "kind" "public"."LeaveKind" NOT NULL,
    "status" "public"."LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leave_requests_hospitalId_staffId_idx" ON "public"."leave_requests"("hospitalId", "staffId");

-- CreateIndex
CREATE INDEX "leave_requests_status_idx" ON "public"."leave_requests"("status");

-- CreateIndex
CREATE INDEX "unavailabilities_leaveRequestId_idx" ON "public"."unavailabilities"("leaveRequestId");

-- AddForeignKey
ALTER TABLE "public"."unavailabilities" ADD CONSTRAINT "unavailabilities_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "public"."leave_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."leave_requests" ADD CONSTRAINT "leave_requests_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "public"."hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."leave_requests" ADD CONSTRAINT "leave_requests_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "public"."staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enable RLS on leave_requests
ALTER TABLE "public"."leave_requests" ENABLE ROW LEVEL SECURITY;

-- Enable RLS on unavailabilities
ALTER TABLE "public"."unavailabilities" ENABLE ROW LEVEL SECURITY;

-- Policies for leave_requests
CREATE POLICY "leave_requests_select" ON "public"."leave_requests" FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "leave_requests"."hospitalId" = "profiles"."hospitalId"
    AND (
      "profiles"."role" IN ('admin', 'scheduler')
      OR ("profiles"."role" = 'staff' AND "leave_requests"."staffId" = "profiles"."staffId")
    )
  )
);

CREATE POLICY "leave_requests_insert" ON "public"."leave_requests" FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "leave_requests"."hospitalId" = "profiles"."hospitalId"
    AND (
      "profiles"."role" IN ('admin', 'scheduler')
      OR ("profiles"."role" = 'staff' AND "leave_requests"."staffId" = "profiles"."staffId")
    )
  )
);

CREATE POLICY "leave_requests_update" ON "public"."leave_requests" FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "leave_requests"."hospitalId" = "profiles"."hospitalId"
    AND (
      "profiles"."role" IN ('admin', 'scheduler')
      OR ("profiles"."role" = 'staff' AND "leave_requests"."staffId" = "profiles"."staffId")
    )
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "leave_requests"."hospitalId" = "profiles"."hospitalId"
    AND (
      "profiles"."role" IN ('admin', 'scheduler')
      OR ("profiles"."role" = 'staff' AND "leave_requests"."staffId" = "profiles"."staffId")
    )
  )
);

CREATE POLICY "leave_requests_delete" ON "public"."leave_requests" FOR DELETE USING (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "leave_requests"."hospitalId" = "profiles"."hospitalId"
    AND (
      "profiles"."role" IN ('admin', 'scheduler')
      OR ("profiles"."role" = 'staff' AND "leave_requests"."staffId" = "profiles"."staffId")
    )
  )
);

-- Policies for unavailabilities
CREATE POLICY "unavailabilities_select" ON "public"."unavailabilities" FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "unavailabilities"."hospitalId" = "profiles"."hospitalId"
    AND (
      "profiles"."role" IN ('admin', 'scheduler')
      OR ("profiles"."role" = 'staff' AND "unavailabilities"."staffId" = "profiles"."staffId")
    )
  )
);

CREATE POLICY "unavailabilities_insert" ON "public"."unavailabilities" FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "profiles"."role" IN ('admin', 'scheduler')
    AND "unavailabilities"."hospitalId" = "profiles"."hospitalId"
  )
);

CREATE POLICY "unavailabilities_update" ON "public"."unavailabilities" FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "profiles"."role" IN ('admin', 'scheduler')
    AND "unavailabilities"."hospitalId" = "profiles"."hospitalId"
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "profiles"."role" IN ('admin', 'scheduler')
    AND "unavailabilities"."hospitalId" = "profiles"."hospitalId"
  )
);

CREATE POLICY "unavailabilities_delete" ON "public"."unavailabilities" FOR DELETE USING (
  EXISTS (
    SELECT 1 FROM "public"."profiles"
    WHERE "profiles"."id" = auth.uid()
    AND "profiles"."role" IN ('admin', 'scheduler')
    AND "unavailabilities"."hospitalId" = "profiles"."hospitalId"
  )
);
