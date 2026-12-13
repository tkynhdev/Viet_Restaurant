ALTER TABLE `Reservation` ADD COLUMN `bookingRequestId` VARCHAR(36) NULL;

CREATE UNIQUE INDEX `Reservation_bookingRequestId_key` ON `Reservation`(`bookingRequestId`);
