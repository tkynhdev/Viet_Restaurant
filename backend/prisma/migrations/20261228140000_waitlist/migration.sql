ALTER TABLE `Table` ADD COLUMN `zone` VARCHAR(50) NOT NULL DEFAULT 'Sảnh chính', ADD COLUMN `position` INTEGER NOT NULL DEFAULT 0;
CREATE TABLE `WaitEntry` (
 `id` INTEGER NOT NULL AUTO_INCREMENT,
 `requestId` VARCHAR(36) NOT NULL,
 `alias` VARCHAR(60) NOT NULL,
 `people` INTEGER NOT NULL,
 `status` VARCHAR(16) NOT NULL DEFAULT 'WAITING',
 `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 `resolvedAt` DATETIME(3) NULL,
 `tableId` INTEGER NULL,
 UNIQUE INDEX `WaitEntry_requestId_key`(`requestId`),
 INDEX `WaitEntry_status_createdAt_idx`(`status`, `createdAt`),
 PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
