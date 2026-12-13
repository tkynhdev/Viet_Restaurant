ALTER TABLE `Order` ADD COLUMN `checkoutRequestId` VARCHAR(36) NULL;
CREATE UNIQUE INDEX `Order_checkoutRequestId_key` ON `Order`(`checkoutRequestId`);
