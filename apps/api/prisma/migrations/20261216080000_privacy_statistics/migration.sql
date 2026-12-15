-- Einwilligungen, Löschvormerkung, Löschprotokoll, Auftragsverarbeitung.
-- Zugriffe auf die Akte stehen als eigene Art im Audit.

-- AlterTable
ALTER TABLE `patient`
    ADD COLUMN `deletion_requested_at` DATETIME(3) NULL,
    ADD COLUMN `deletion_requested_by` VARCHAR(200) NULL,
    ADD COLUMN `purge_after` DATE NULL;

-- CreateIndex
CREATE INDEX `patient_purge_after` ON `patient`(`purge_after`);

-- AlterTable
ALTER TABLE `audit_event`
    ADD COLUMN `kind` VARCHAR(32) NOT NULL DEFAULT 'change';

-- CreateTable
CREATE TABLE `patient_consent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER NOT NULL,
    `subject` VARCHAR(200) NOT NULL,
    `version` VARCHAR(40) NOT NULL,
    `decision` VARCHAR(16) NOT NULL,
    `recorded_at` DATETIME(3) NOT NULL,
    `actor` VARCHAR(200) NOT NULL,

    INDEX `patient_consent_patient`(`patient_id`, `recorded_at`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `deletion_protocol` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER NOT NULL,
    `requested_at` DATETIME(3) NOT NULL,
    `purge_after` DATE NOT NULL,
    `purged_at` DATETIME(3) NOT NULL,
    `actor` VARCHAR(200) NOT NULL,
    `requested_by` VARCHAR(200) NOT NULL,
    `sessions` INTEGER NOT NULL,
    `appointments` INTEGER NOT NULL,
    `anamneses` INTEGER NOT NULL,
    `therapy_plans` INTEGER NOT NULL,
    `documents` INTEGER NOT NULL,
    `invoices` INTEGER NOT NULL,
    `consents` INTEGER NOT NULL,

    INDEX `deletion_protocol_purged`(`purged_at`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `processor_record` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(200) NOT NULL,
    `purpose` VARCHAR(500) NOT NULL,
    `contracted_on` DATE NOT NULL,
    `notes` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `processor_record_name`(`name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `privacy_settings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `singleton` INTEGER NOT NULL DEFAULT 1,
    `retention_days` INTEGER NOT NULL DEFAULT 3650,
    `weekly_capacity_minutes` INTEGER NOT NULL DEFAULT 2400,

    UNIQUE INDEX `privacy_settings_singleton_key`(`singleton`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `patient_consent` ADD CONSTRAINT `patient_consent_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
