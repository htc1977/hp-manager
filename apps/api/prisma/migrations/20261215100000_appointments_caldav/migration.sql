-- Termine, CalDAV-Zugang und Abgleichprotokoll.

-- CreateTable
CREATE TABLE `appointment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `location` VARCHAR(200) NOT NULL DEFAULT '',
    `notes` TEXT NOT NULL DEFAULT '',
    `status` VARCHAR(32) NOT NULL DEFAULT 'confirmed',
    `uid` VARCHAR(255) NOT NULL,
    `remote_href` VARCHAR(500) NULL,
    `caldav_etag` VARCHAR(500) NULL,
    `caldav_sequence` INTEGER NOT NULL DEFAULT 0,
    `remote_modified_at` DATETIME(3) NULL,
    `needs_push` BOOLEAN NOT NULL DEFAULT true,
    `proposed_starts_at` DATETIME(3) NULL,
    `proposed_ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `appointment_uid_key`(`uid`),
    INDEX `appointment_patient_start`(`patient_id`, `starts_at`),
    INDEX `appointment_status_start`(`status`, `starts_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `appointment_task` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `appointment_id` INTEGER NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'open',
    `message` VARCHAR(500) NOT NULL,
    `resolution` VARCHAR(32) NULL,
    `created_at` DATETIME(3) NOT NULL,
    `resolved_at` DATETIME(3) NULL,

    INDEX `appointment_task_appointment`(`appointment_id`, `status`),
    INDEX `appointment_task_status`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `caldav_settings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `singleton` INTEGER NOT NULL DEFAULT 1,
    `calendar_url` VARCHAR(500) NOT NULL,
    `username` VARCHAR(255) NOT NULL,
    `password_cipher` TEXT NOT NULL,

    UNIQUE INDEX `caldav_settings_singleton_key`(`singleton`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cron_job` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `job` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `cron_job_job_key`(`job`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sync_run` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `job` VARCHAR(64) NOT NULL,
    `trigger` VARCHAR(16) NOT NULL,
    `status` VARCHAR(32) NOT NULL,
    `started_at` DATETIME(3) NOT NULL,
    `finished_at` DATETIME(3) NULL,
    `created_count` INTEGER NOT NULL DEFAULT 0,
    `updated_count` INTEGER NOT NULL DEFAULT 0,
    `external_count` INTEGER NOT NULL DEFAULT 0,
    `protocol` TEXT NULL,

    INDEX `sync_run_job_started`(`job`, `started_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `appointment` ADD CONSTRAINT `appointment_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `appointment_task` ADD CONSTRAINT `appointment_task_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
