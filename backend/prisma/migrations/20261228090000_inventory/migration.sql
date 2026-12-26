-- CreateTable
CREATE TABLE `Ingredient` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `unit` VARCHAR(12) NOT NULL,
    `stock` INTEGER NOT NULL DEFAULT 0,
    `minimum` INTEGER NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL,

    UNIQUE INDEX `Ingredient_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RecipeLine` (
    `menuId` INTEGER NOT NULL,
    `ingredientId` INTEGER NOT NULL,
    `variant` VARCHAR(12) NOT NULL,
    `amount` INTEGER NOT NULL,

    PRIMARY KEY (`menuId`, `ingredientId`, `variant`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockMove` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ingredientId` INTEGER NOT NULL,
    `orderId` INTEGER NULL,
    `kind` VARCHAR(12) NOT NULL,
    `delta` INTEGER NOT NULL,
    `unitCost` DECIMAL(14, 4) NOT NULL,
    `actorId` INTEGER NULL,
    `note` VARCHAR(160) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StockMove_ingredientId_createdAt_idx`(`ingredientId`, `createdAt`),
    UNIQUE INDEX `StockMove_orderId_ingredientId_kind_key`(`orderId`, `ingredientId`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DishCost` (
    `orderId` INTEGER NOT NULL,
    `menuId` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,
    `revenue` INTEGER NOT NULL,
    `cost` DECIMAL(20, 4) NOT NULL,

    PRIMARY KEY (`orderId`, `menuId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `RecipeLine` ADD CONSTRAINT `RecipeLine_menuId_fkey` FOREIGN KEY (`menuId`) REFERENCES `Menu`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecipeLine` ADD CONSTRAINT `RecipeLine_ingredientId_fkey` FOREIGN KEY (`ingredientId`) REFERENCES `Ingredient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMove` ADD CONSTRAINT `StockMove_ingredientId_fkey` FOREIGN KEY (`ingredientId`) REFERENCES `Ingredient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMove` ADD CONSTRAINT `StockMove_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DishCost` ADD CONSTRAINT `DishCost_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
