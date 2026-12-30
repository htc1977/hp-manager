-- Spec 0.34: Formatierte Positionstexte. Bestehende Positionen bleiben reiner Text.

ALTER TABLE `invoice_line`
    MODIFY `text` MEDIUMTEXT NOT NULL,
    ADD COLUMN `text_markdown` BOOLEAN NOT NULL DEFAULT false;
