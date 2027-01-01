CREATE INDEX `Order_createdAt_id_idx` ON `Order` (`createdAt`, `id`);
CREATE INDEX `Payment_createdAt_status_idx` ON `Payment` (`createdAt`, `status`);
CREATE INDEX `Payment_orderId_createdAt_id_idx` ON `Payment` (`orderId`, `createdAt`, `id`);
