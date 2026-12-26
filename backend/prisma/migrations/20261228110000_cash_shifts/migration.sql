-- AlterTable
ALTER TABLE `Payment` ADD COLUMN `shiftId` INTEGER NULL;

-- CreateTable
CREATE TABLE `CashShift` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `cashierId` INTEGER NOT NULL,
    `activeCashier` INTEGER NULL,
    `openingCash` INTEGER NOT NULL,
    `countedCash` DECIMAL(16, 0) NULL,
    `expectedCash` DECIMAL(16, 0) NULL,
    `note` VARCHAR(240) NULL,
    `openedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `closedAt` DATETIME(3) NULL,

    UNIQUE INDEX `CashShift_activeCashier_key`(`activeCashier`),
    INDEX `CashShift_cashierId_openedAt_idx`(`cashierId`, `openedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Payment_shiftId_idx` ON `Payment`(`shiftId`);

-- AddForeignKey
ALTER TABLE `Payment` ADD CONSTRAINT `Payment_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `CashShift`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CashShift` ADD CONSTRAINT `CashShift_cashierId_fkey` FOREIGN KEY (`cashierId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
