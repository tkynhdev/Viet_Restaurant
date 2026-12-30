CREATE TABLE `PayosBill` (
  `code` VARCHAR(16) NOT NULL PRIMARY KEY,
  `linkId` VARCHAR(64) NOT NULL UNIQUE,
  `visitId` VARCHAR(36) NOT NULL,
  `activeVisit` VARCHAR(36) NULL UNIQUE,
  `tableId` INTEGER NOT NULL,
  `cashierId` INTEGER NOT NULL,
  `shiftId` INTEGER NULL,
  `amount` INTEGER NOT NULL,
  `snapshot` JSON NOT NULL,
  `qr` TEXT NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  `expiresAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `paidAt` DATETIME(3) NULL,
  INDEX `PayosBill_visitId_idx` (`visitId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
