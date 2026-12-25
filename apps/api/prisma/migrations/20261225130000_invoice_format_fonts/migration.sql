-- Formatgröße, Nummernkreis, Startnummer und Schriftfamilien. Spec 0.18.

ALTER TABLE `invoice_settings`
    ADD COLUMN `number_pattern` VARCHAR(40) NOT NULL DEFAULT 'RE-{jahr}-{nummer}',
    ADD COLUMN `number_start` INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN `font_id` INTEGER NULL;

ALTER TABLE `invoice_layout`
    ADD COLUMN `page_size` VARCHAR(16) NOT NULL DEFAULT 'a4';

ALTER TABLE `invoice`
    MODIFY `number` VARCHAR(40) NOT NULL;

CREATE TABLE `practice_font` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(80) NOT NULL,
    `family` VARCHAR(80) NOT NULL,
    `style` VARCHAR(16) NOT NULL,
    `weight` INTEGER NOT NULL DEFAULT 400,
    `filename` VARCHAR(80) NOT NULL,
    `created_at` DATETIME(3) NOT NULL,

    INDEX `practice_font_family`(`family`, `style`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `invoice_settings`
    ADD CONSTRAINT `invoice_settings_font_id_fkey`
    FOREIGN KEY (`font_id`) REFERENCES `practice_font`(`id`) ON DELETE SET NULL ON UPDATE RESTRICT;
