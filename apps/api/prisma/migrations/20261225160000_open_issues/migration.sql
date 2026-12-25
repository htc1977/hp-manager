-- Terminabsage und STARTTLS-Schalter.

ALTER TABLE `appointment`
    ADD COLUMN `cancelled_by` VARCHAR(16) NULL,
    ADD COLUMN `cancel_reason` VARCHAR(500) NOT NULL DEFAULT '';

ALTER TABLE `smtp_settings`
    ADD COLUMN `require_tls` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `invoice`
    ADD COLUMN `payment_status` VARCHAR(16) NOT NULL DEFAULT 'open',
    ADD COLUMN `paid_on` DATE NULL;

UPDATE `invoice`
SET `payment_status` = 'paid',
    `paid_on` = `issued_on`
WHERE `reminder_status` = 'done';

CREATE INDEX `invoice_payment` ON `invoice`(`payment_status`);
