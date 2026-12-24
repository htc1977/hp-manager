-- Maße des Rechnungslayouts. Briefbögen liegen als Dateien unter /data/letterheads.

-- CreateTable
CREATE TABLE `invoice_layout` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `singleton` INTEGER NOT NULL DEFAULT 1,
    `address_x_mm` DECIMAL(6, 2) NOT NULL DEFAULT 24,
    `address_y_mm` DECIMAL(6, 2) NOT NULL DEFAULT 53,
    `address_width_mm` DECIMAL(6, 2) NOT NULL DEFAULT 85,
    `address_height_mm` DECIMAL(6, 2) NOT NULL DEFAULT 40,
    `meta_x_mm` DECIMAL(6, 2) NOT NULL DEFAULT 125,
    `meta_y_mm` DECIMAL(6, 2) NOT NULL DEFAULT 53,
    `content_top_first_mm` DECIMAL(6, 2) NOT NULL DEFAULT 100,
    `content_top_follow_mm` DECIMAL(6, 2) NOT NULL DEFAULT 28,
    `bottom_gap_first_mm` DECIMAL(6, 2) NOT NULL DEFAULT 22,
    `bottom_gap_follow_mm` DECIMAL(6, 2) NOT NULL DEFAULT 18,
    `page_number_x_mm` DECIMAL(6, 2) NOT NULL DEFAULT 155,
    `page_number_y_mm` DECIMAL(6, 2) NOT NULL DEFAULT 14,
    `qr_size_mm` DECIMAL(6, 2) NOT NULL DEFAULT 32,
    `content_right_mm` DECIMAL(6, 2) NOT NULL DEFAULT 200,
    `row_padding_mm` DECIMAL(6, 2) NOT NULL DEFAULT 1.2,

    UNIQUE INDEX `invoice_layout_singleton_key`(`singleton`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
