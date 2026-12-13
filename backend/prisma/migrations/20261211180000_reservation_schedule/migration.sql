ALTER TABLE Reservation
  ADD COLUMN scheduledTableId INTEGER NULL,
  ADD COLUMN endAt DATETIME(3) NULL,
  ADD COLUMN seatedVisitId VARCHAR(191) NULL,
  ADD UNIQUE INDEX Reservation_seatedVisitId_key (seatedVisitId),
  ADD INDEX Reservation_scheduledTableId_date_endAt_idx (scheduledTableId, date, endAt),
  ADD CONSTRAINT Reservation_scheduledTableId_fkey FOREIGN KEY (scheduledTableId) REFERENCES `Table`(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT Reservation_seatedVisitId_fkey FOREIGN KEY (seatedVisitId) REFERENCES TableVisit(id) ON DELETE SET NULL ON UPDATE CASCADE;
