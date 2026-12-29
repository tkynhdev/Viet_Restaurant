-- AlterTable
ALTER TABLE `StockMove` ADD COLUMN `lotUsage` JSON NULL;

-- CreateTable
CREATE TABLE `Supplier` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(24) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Supplier_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupplyLot` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` VARCHAR(36) NOT NULL,
    `supplierId` INTEGER NOT NULL,
    `ingredientId` INTEGER NOT NULL,
    `code` VARCHAR(48) NOT NULL,
    `manufactured` CHAR(10) NOT NULL,
    `expires` CHAR(10) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `remaining` INTEGER NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL,
    `actorId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupplyLot_requestId_key`(`requestId`),
    INDEX `SupplyLot_ingredientId_expires_idx`(`ingredientId`, `expires`),
    UNIQUE INDEX `SupplyLot_ingredientId_supplierId_code_key`(`ingredientId`, `supplierId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SupplyLot` ADD CONSTRAINT `SupplyLot_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupplyLot` ADD CONSTRAINT `SupplyLot_ingredientId_fkey` FOREIGN KEY (`ingredientId`) REFERENCES `Ingredient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
