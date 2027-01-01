ALTER TABLE TableGuestApproval
  MODIFY visitId VARCHAR(191) NULL,
  ADD openingTableId INTEGER NULL,
  ADD openingKey VARCHAR(64) NULL,
  ADD openingGuests INTEGER NULL,
  ADD openingUntil DATETIME(3) NULL,
  ADD UNIQUE INDEX TableGuestApproval_openingKey_key (openingKey),
  ADD INDEX TableGuestApproval_openingTableId_status_openingUntil_idx (openingTableId,status,openingUntil),
  ADD CONSTRAINT TableGuestApproval_openingTableId_fkey FOREIGN KEY (openingTableId) REFERENCES `Table`(id) ON DELETE SET NULL ON UPDATE CASCADE;
