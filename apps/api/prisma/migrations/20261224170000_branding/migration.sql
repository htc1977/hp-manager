-- Anwendungsname. Logo und Icon liegen als Dateien unter /data/branding.

-- CreateTable
CREATE TABLE `app_setting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `singleton` INTEGER NOT NULL DEFAULT 1,
    `app_title` VARCHAR(80) NOT NULL DEFAULT 'Praxisverwaltung',

    UNIQUE INDEX `app_setting_singleton_key`(`singleton`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
