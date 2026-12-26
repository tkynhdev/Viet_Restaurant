CREATE TABLE `StaffActivity` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `actorId` INTEGER NOT NULL,
  `username` VARCHAR(191) NOT NULL,
  `role` VARCHAR(191) NOT NULL,
  `action` VARCHAR(32) NOT NULL,
  `entityId` INTEGER NOT NULL,
  `details` JSON NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `StaffActivity_createdAt_id_idx`(`createdAt`, `id`),
  INDEX `StaffActivity_action_entityId_id_idx`(`action`, `entityId`, `id`),
  INDEX `StaffActivity_actorId_id_idx`(`actorId`, `id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
