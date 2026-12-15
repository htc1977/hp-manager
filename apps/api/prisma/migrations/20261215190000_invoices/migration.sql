-- Rechnungen, Positionen aus Sitzungen, Download-Code und Zahlungserinnerung.

-- CreateTable
CREATE TABLE `invoice_settings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `singleton` INTEGER NOT NULL DEFAULT 1,
    `small_business` BOOLEAN NOT NULL DEFAULT false,
    `allow_position_vat` BOOLEAN NOT NULL DEFAULT true,
    `zugferd_enabled` BOOLEAN NOT NULL DEFAULT false,
    `payment_term_days` INTEGER NOT NULL DEFAULT 14,
    `account_holder` VARCHAR(200) NOT NULL DEFAULT '',
    `iban` VARCHAR(34) NOT NULL DEFAULT '',
    `bic` VARCHAR(11) NOT NULL DEFAULT '',
    `vat_id` VARCHAR(20) NOT NULL DEFAULT '',

    UNIQUE INDEX `invoice_settings_singleton_key`(`singleton`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_year_sequence` (
    `year` INTEGER NOT NULL,
    `last_value` INTEGER NOT NULL,

    PRIMARY KEY (`year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `patient_id` INTEGER NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `sequence` INTEGER NOT NULL,
    `issued_on` DATE NOT NULL,
    `due_on` DATE NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `reminder_status` VARCHAR(16) NOT NULL DEFAULT 'open',
    `exempt_net` DECIMAL(12, 2) NOT NULL,
    `taxable_net` DECIMAL(12, 2) NOT NULL,
    `vat_amount` DECIMAL(12, 2) NOT NULL,
    `gross_amount` DECIMAL(12, 2) NOT NULL,
    `small_business` BOOLEAN NOT NULL,
    `parties` JSON NOT NULL,
    `pdf_path` VARCHAR(500) NOT NULL,
    `yaml_path` VARCHAR(500) NOT NULL,
    `download_token` VARCHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `invoice_number_key`(`number`),
    UNIQUE INDEX `invoice_download_token_key`(`download_token`),
    INDEX `invoice_patient_issued`(`patient_id`, `issued_on`),
    INDEX `invoice_reminder`(`reminder_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_line` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `position` INTEGER NOT NULL,
    `text` TEXT NOT NULL,
    `quantity` DECIMAL(10, 3) NOT NULL,
    `unit` VARCHAR(20) NOT NULL,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `vat` BOOLEAN NOT NULL,
    `line_net` DECIMAL(12, 2) NOT NULL,
    `session_note_id` INTEGER NULL,

    UNIQUE INDEX `invoice_line_session_note_id_key`(`session_note_id`),
    INDEX `invoice_line_invoice`(`invoice_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_download_code` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `code_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `consumed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL,

    INDEX `invoice_download_code_invoice`(`invoice_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_download_session` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `token_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `invoice_download_session_token_hash_key`(`token_hash`),
    INDEX `invoice_download_session_invoice`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `invoice` ADD CONSTRAINT `invoice_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `invoice_line` ADD CONSTRAINT `invoice_line_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoice`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `invoice_line` ADD CONSTRAINT `invoice_line_session_note_id_fkey` FOREIGN KEY (`session_note_id`) REFERENCES `session_note`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `invoice_download_code` ADD CONSTRAINT `invoice_download_code_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoice`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `invoice_download_session` ADD CONSTRAINT `invoice_download_session_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoice`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;
