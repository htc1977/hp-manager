-- Patientenstammdaten. Kein hartes Löschen: inaktiv statt entfernt.

-- CreateTable
CREATE TABLE `patient` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(200) NOT NULL,
    `salutation` VARCHAR(40) NULL,
    `street` VARCHAR(200) NOT NULL,
    `house_number` VARCHAR(20) NOT NULL,
    `postal_code` VARCHAR(20) NOT NULL,
    `city` VARCHAR(120) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `phone` VARCHAR(60) NULL,
    `birth_date` DATE NOT NULL,
    `gender` VARCHAR(32) NOT NULL,
    `notes` TEXT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `patient_active_name`(`active`, `name`),
    INDEX `patient_email`(`email`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
