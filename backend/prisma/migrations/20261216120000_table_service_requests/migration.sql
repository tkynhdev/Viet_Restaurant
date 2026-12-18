CREATE TABLE TableServiceRequest (
    id INTEGER NOT NULL AUTO_INCREMENT,
    visitId VARCHAR(191) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    requestedAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    resolvedAt DATETIME(3) NULL,
    INDEX TableServiceRequest_visitId_kind_resolvedAt_idx (visitId, kind, resolvedAt),
    INDEX TableServiceRequest_resolvedAt_requestedAt_idx (resolvedAt, requestedAt),
    PRIMARY KEY (id),
    CONSTRAINT TableServiceRequest_visitId_fkey FOREIGN KEY (visitId) REFERENCES TableVisit(id) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
