-- AlterTable
ALTER TABLE "alerts" ADD COLUMN     "floorId" TEXT,
ADD COLUMN     "towerId" TEXT;

-- AlterTable
ALTER TABLE "devices" ADD COLUMN     "floorId" TEXT,
ADD COLUMN     "towerId" TEXT;

-- AlterTable
ALTER TABLE "maintenance_tasks" ADD COLUMN     "towerId" TEXT;

-- CreateTable
CREATE TABLE "towers" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "modelKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "towers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tower_floors" (
    "id" TEXT NOT NULL,
    "towerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "tower_floors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "towers_buildingId_order_idx" ON "towers"("buildingId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "towers_buildingId_name_key" ON "towers"("buildingId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "tower_floors_towerId_order_key" ON "tower_floors"("towerId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "tower_floors_towerId_name_key" ON "tower_floors"("towerId", "name");

-- CreateIndex
CREATE INDEX "alerts_buildingId_towerId_acknowledged_idx" ON "alerts"("buildingId", "towerId", "acknowledged");

-- CreateIndex
CREATE INDEX "devices_buildingId_towerId_idx" ON "devices"("buildingId", "towerId");

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_towerId_fkey" FOREIGN KEY ("towerId") REFERENCES "towers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "tower_floors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_towerId_fkey" FOREIGN KEY ("towerId") REFERENCES "towers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "tower_floors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_tasks" ADD CONSTRAINT "maintenance_tasks_towerId_fkey" FOREIGN KEY ("towerId") REFERENCES "towers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tower_floors" ADD CONSTRAINT "tower_floors_towerId_fkey" FOREIGN KEY ("towerId") REFERENCES "towers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
