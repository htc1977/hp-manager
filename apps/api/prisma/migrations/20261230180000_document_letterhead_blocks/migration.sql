-- Bausteine je Dokumentart. Spec 0.35.
-- Leere Werte kennzeichnen Zeilen vor der Umstellung. Die Anwendung ergänzt die
-- Voreinstellungen der Art und des Formats und erhält die gespeicherten Abstände.

ALTER TABLE `document_letterhead`
    ADD COLUMN `recipient_block` VARCHAR(16) NULL,
    ADD COLUMN `date_enabled` BOOLEAN NULL,
    ADD COLUMN `kind_enabled` BOOLEAN NULL,
    ADD COLUMN `page_number_mode` VARCHAR(16) NULL,
    ADD COLUMN `address_x_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `address_y_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `address_width_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `address_height_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `patient_x_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `patient_y_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `date_right_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `date_y_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `page_number_x_mm` DECIMAL(6, 2) NULL,
    ADD COLUMN `page_number_y_mm` DECIMAL(6, 2) NULL;
