-- Keep the verified customer through cashier approval. Existing guest requests stay anonymous.
ALTER TABLE `TableGuestApproval`
    ADD COLUMN `customerId` INTEGER NULL,
    ADD CONSTRAINT `TableGuestApproval_customerId_fkey`
    FOREIGN KEY (`customerId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
