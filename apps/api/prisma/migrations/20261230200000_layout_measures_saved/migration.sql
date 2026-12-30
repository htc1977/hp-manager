-- Unterscheidet gespeicherte Maße von Voreinstellungen. Spec 0.37.
-- Vorhandene Zeilen gelten als gespeichert und bleiben unverändert.

ALTER TABLE `document_letterhead` ADD COLUMN `measures_saved` BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE `invoice_layout` ADD COLUMN `measures_saved` BOOLEAN NOT NULL DEFAULT true;
