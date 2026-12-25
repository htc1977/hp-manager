-- Briefpapier je Dokumentart. Dateien liegen unter /data/document-letterheads. Spec 0.19.

CREATE TABLE `document_letterhead` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` VARCHAR(32) NOT NULL,
    `page_size` VARCHAR(16) NOT NULL,
    `custom_width_mm` DECIMAL(6, 2) NULL,
    `custom_height_mm` DECIMAL(6, 2) NULL,

    UNIQUE INDEX `document_letterhead_kind_key`(`kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
