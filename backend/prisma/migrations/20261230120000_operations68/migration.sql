ALTER TABLE `Payment` ADD COLUMN `cashierId` INTEGER NULL,
    ADD INDEX `Payment_shiftId_status_cashierId_idx` (`shiftId`,`status`,`cashierId`);
ALTER TABLE `TableVisit` ADD COLUMN `guestCount` INTEGER NOT NULL DEFAULT 1;
UPDATE `TableVisit` v JOIN `Reservation` r ON r.seatedVisitId=v.id SET v.guestCount=r.people WHERE v.closedAt IS NULL;
CREATE TABLE `NotificationRead` (
    `userId` INTEGER NOT NULL,
    `alertKey` VARCHAR(191) NOT NULL,
    `readAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`userId`,`alertKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
