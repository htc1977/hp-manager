-- Portal-Zuweisung von Anamnesen, Versionen und einmalige Anmeldelinks.

-- AlterTable
ALTER TABLE `anamnesis` ADD COLUMN `portal` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `anamnesis_version` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `anamnesis_id` INTEGER NOT NULL,
    `answers` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL,

    INDEX `anamnesis_version_anamnesis`(`anamnesis_id`, `created_at`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `portal_login_token` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER NOT NULL,
    `token_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `portal_login_token_hash`(`token_hash`),
    INDEX `portal_login_token_patient`(`patient_id`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `anamnesis_version` ADD CONSTRAINT `anamnesis_version_anamnesis_id_fkey` FOREIGN KEY (`anamnesis_id`) REFERENCES `anamnesis`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `portal_login_token` ADD CONSTRAINT `portal_login_token_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
