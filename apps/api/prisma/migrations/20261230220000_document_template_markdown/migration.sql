-- Spec 0.41: Formatierte Vorlagen und Dokumente. Bestehende Einträge bleiben reiner Text.

ALTER TABLE `document_template`
    ADD COLUMN `body_markdown` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `patient_document`
    ADD COLUMN `rendered_body_markdown` BOOLEAN NOT NULL DEFAULT false;
