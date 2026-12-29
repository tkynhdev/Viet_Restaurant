-- CreateTable
CREATE TABLE `WorkShift` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `workDate` CHAR(10) NOT NULL,
    `start` CHAR(5) NOT NULL,
    `end` CHAR(5) NOT NULL,
    `hourly` INTEGER NOT NULL,
    `overtimeRate` INTEGER NOT NULL,
    `approved` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `WorkShift_workDate_idx`(`workDate`),
    UNIQUE INDEX `WorkShift_userId_workDate_key`(`userId`, `workDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WorkShift` ADD CONSTRAINT `WorkShift_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
