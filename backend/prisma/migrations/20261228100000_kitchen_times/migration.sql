ALTER TABLE `Order`
  ADD COLUMN `cookingStartedAt` DATETIME(3) NULL,
  ADD COLUMN `cookingFinishedAt` DATETIME(3) NULL;
CREATE INDEX `Order_cookingFinishedAt_idx` ON `Order`(`cookingFinishedAt`);
