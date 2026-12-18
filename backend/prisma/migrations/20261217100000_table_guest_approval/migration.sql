CREATE TABLE `TableGuestApproval` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `visitId` VARCHAR(191) NOT NULL,
    `deviceId` VARCHAR(36) NOT NULL,
    `requestId` VARCHAR(36) NOT NULL,
    `requestHash` VARCHAR(64) NOT NULL,
    `items` JSON NOT NULL,
    `totalPrice` INTEGER NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    `orderId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE INDEX `TableGuestApproval_visitId_requestId_key` (`visitId`, `requestId`),
    INDEX `TableGuestApproval_visitId_deviceId_status_idx` (`visitId`, `deviceId`, `status`),
    INDEX `TableGuestApproval_status_createdAt_idx` (`status`, `createdAt`),
    CONSTRAINT `TableGuestApproval_visitId_fkey` FOREIGN KEY (`visitId`) REFERENCES `TableVisit` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
