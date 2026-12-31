-- Spec 0.46: Abgeschlossene Portal-Anamnesen sind schreibgeschützt.
-- Bestehende Bögen mit mindestens einer Version gelten als abgeschlossen.

ALTER TABLE `anamnesis`
    ADD COLUMN `portal_locked` BOOLEAN NOT NULL DEFAULT false;

UPDATE `anamnesis` AS `sheet`
SET `sheet`.`portal_locked` = true
WHERE `sheet`.`portal` = true
  AND EXISTS (
    SELECT 1
    FROM `anamnesis_version` AS `version`
    WHERE `version`.`anamnesis_id` = `sheet`.`id`
  );
