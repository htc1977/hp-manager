-- Spec 0.30: Stornorechnungen. Bestehende Rechnungen bleiben unverändert.

ALTER TABLE `invoice`
    ADD COLUMN `cancels_invoice_id` INTEGER NULL,
    ADD COLUMN `cancellation_reason` VARCHAR(500) NULL;

CREATE UNIQUE INDEX `invoice_cancels_invoice_id_key` ON `invoice`(`cancels_invoice_id`);

ALTER TABLE `invoice` ADD CONSTRAINT `invoice_cancels_invoice_id_fkey` FOREIGN KEY (`cancels_invoice_id`) REFERENCES `invoice`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `invoice_line`
    ADD COLUMN `cancelled_session_note_id` INTEGER NULL;
