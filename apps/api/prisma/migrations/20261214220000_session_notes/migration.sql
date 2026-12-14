-- Sitzungsnotizen. Löschen entfernt die Zeile; das AuditEvent bleibt.

-- CreateTable
CREATE TABLE `session_note` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER NOT NULL,
    `occurred_on` DATE NOT NULL,
    `duration_minutes` INTEGER NOT NULL,
    `starts_at` VARCHAR(5) NULL,
    `ends_at` VARCHAR(5) NULL,
    `content` MEDIUMTEXT NOT NULL,
    `billing_status` VARCHAR(16) NOT NULL DEFAULT 'unbilled',
    `created_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `session_note_patient_date`(`patient_id`, `occurred_on`),
    INDEX `session_note_billing_date`(`billing_status`, `occurred_on`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `session_note` ADD CONSTRAINT `session_note_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
