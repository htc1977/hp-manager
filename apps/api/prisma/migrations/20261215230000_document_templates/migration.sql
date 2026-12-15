-- Vorlagen für Briefe, Atteste, Einverständnisse und Rezepte.
-- Ein erzeugtes Dokument behält Text und PDF, auch wenn die Vorlage sich ändert.

-- CreateTable
CREATE TABLE `document_template` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` VARCHAR(32) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `body` MEDIUMTEXT NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `document_template_kind_name`(`kind`, `name`),
    INDEX `document_template_kind_active`(`kind`, `active`, `name`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `patient_document`
    ADD COLUMN `origin` VARCHAR(16) NOT NULL DEFAULT 'upload',
    ADD COLUMN `kind` VARCHAR(32) NULL,
    ADD COLUMN `template_id` INTEGER NULL,
    ADD COLUMN `template_name` VARCHAR(200) NULL,
    ADD COLUMN `rendered_body` MEDIUMTEXT NULL;

-- CreateIndex
CREATE INDEX `patient_document_template` ON `patient_document`(`template_id`);

-- AddForeignKey
ALTER TABLE `patient_document` ADD CONSTRAINT `patient_document_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `document_template`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
