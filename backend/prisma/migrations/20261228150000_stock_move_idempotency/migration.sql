ALTER TABLE `StockMove` ADD COLUMN `requestId` VARCHAR(36) NULL;
CREATE UNIQUE INDEX `StockMove_requestId_key` ON `StockMove`(`requestId`);
