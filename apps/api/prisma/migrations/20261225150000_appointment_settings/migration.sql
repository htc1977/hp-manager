-- Termineinstellungen und Versandzeitpunkt der Terminerinnerung. Spec 0.20.

CREATE TABLE `appointment_settings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `singleton` INTEGER NOT NULL DEFAULT 1,
    `default_duration_minutes` INTEGER NOT NULL,
    `reminder_days` INTEGER NOT NULL,

    UNIQUE INDEX `appointment_settings_singleton_key`(`singleton`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `appointment` ADD COLUMN `reminder_sent_at` DATETIME(3) NULL;
