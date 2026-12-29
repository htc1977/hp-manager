-- Abstände je Dokumentart und Datenblock-Abstand rechts. Spec 0.25.

ALTER TABLE `document_letterhead`
    ADD COLUMN `content_top_first_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `content_top_follow_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `bottom_gap_first_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `bottom_gap_follow_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `margin_left_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `margin_right_mm` DECIMAL(6, 2) NULL;

ALTER TABLE `invoice_layout`
    ADD COLUMN `meta_right_mm` DECIMAL(6, 2) NOT NULL DEFAULT 10.00;

UPDATE `invoice_layout`
SET `meta_right_mm` = CASE `page_size`
    WHEN 'a5' THEN ROUND(148.00 - `content_right_mm`, 2)
    WHEN 'letter' THEN ROUND(215.90 - `content_right_mm`, 2)
    ELSE ROUND(210.00 - `content_right_mm`, 2)
END;

ALTER TABLE `invoice_layout`
    DROP COLUMN `meta_x_mm`;
