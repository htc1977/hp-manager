-- Spec 0.26: Sitzungsabrechnung, Kalenderimport, Kalenderzeiten, Farben, Platzhalter.

ALTER TABLE `invoice_settings`
    ADD COLUMN `session_billing_mode` VARCHAR(8) NOT NULL DEFAULT 'flat',
    ADD COLUMN `default_session_price` DECIMAL(12, 2) NULL,
    ADD COLUMN `default_hourly_rate` DECIMAL(12, 2) NULL;

ALTER TABLE `invoice_line`
    MODIFY COLUMN `quantity` DECIMAL(12, 6) NOT NULL,
    ADD COLUMN `billing_mode` VARCHAR(8) NULL,
    ADD COLUMN `duration_minutes` INTEGER NULL;

ALTER TABLE `caldav_settings`
    ADD COLUMN `lookback_days` INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN `last_import_at` DATETIME(3) NULL;

CREATE TABLE `caldav_external_event` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `href` VARCHAR(500) NOT NULL,
    `uid` VARCHAR(255) NOT NULL,
    `recurrence_id` VARCHAR(40) NOT NULL DEFAULT '',
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `all_day` BOOLEAN NOT NULL DEFAULT false,
    `title` VARCHAR(200) NOT NULL,
    `transp` VARCHAR(16) NOT NULL DEFAULT 'OPAQUE',
    `etag` VARCHAR(500) NULL,

    UNIQUE INDEX `caldav_external_event_uid`(`uid`, `recurrence_id`),
    INDEX `caldav_external_event_range`(`starts_at`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `appointment_settings`
    ADD COLUMN `calendar_hours` JSON NOT NULL DEFAULT ('[{"weekday":1,"closed":false,"start":"07:00","end":"20:00"},{"weekday":2,"closed":false,"start":"07:00","end":"20:00"},{"weekday":3,"closed":false,"start":"07:00","end":"20:00"},{"weekday":4,"closed":false,"start":"07:00","end":"20:00"},{"weekday":5,"closed":false,"start":"07:00","end":"20:00"},{"weekday":6,"closed":false,"start":"07:00","end":"20:00"},{"weekday":7,"closed":false,"start":"07:00","end":"20:00"}]');

ALTER TABLE `app_setting`
    ADD COLUMN `color_paper` VARCHAR(7) NOT NULL DEFAULT '#f6f3ee',
    ADD COLUMN `color_card` VARCHAR(7) NOT NULL DEFAULT '#fffcf8',
    ADD COLUMN `color_ink` VARCHAR(7) NOT NULL DEFAULT '#1c1915',
    ADD COLUMN `color_accent` VARCHAR(7) NOT NULL DEFAULT '#8a5a2a',
    ADD COLUMN `color_line` VARCHAR(7) NOT NULL DEFAULT '#e4dcd0',
    ADD COLUMN `color_chart_revenue` VARCHAR(7) NOT NULL DEFAULT '#8a5a2a',
    ADD COLUMN `color_chart_util` VARCHAR(7) NOT NULL DEFAULT '#2f6b4f',
    ADD COLUMN `color_chart_treatment` VARCHAR(7) NOT NULL DEFAULT '#8a5a2a',
    ADD COLUMN `color_week_event` VARCHAR(7) NOT NULL DEFAULT '#efe4d4',
    ADD COLUMN `color_week_external` VARCHAR(7) NOT NULL DEFAULT '#d6e4f0';

UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.salutation}}', '{{patient.anrede}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.salutation }}', '{{patient.anrede}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.salutation }}', '{{patient.anrede}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.salutation}}', '{{patient.anrede}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.address}}', '{{patient.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.address }}', '{{patient.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.address }}', '{{patient.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.address}}', '{{patient.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.birthDate}}', '{{patient.geburtsdatum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.birthDate }}', '{{patient.geburtsdatum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.birthDate }}', '{{patient.geburtsdatum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.birthDate}}', '{{patient.geburtsdatum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.phone}}', '{{patient.telefon}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.phone }}', '{{patient.telefon}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{patient.phone }}', '{{patient.telefon}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ patient.phone}}', '{{patient.telefon}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{practice.name}}', '{{praxis.name}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ practice.name }}', '{{praxis.name}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{practice.name }}', '{{praxis.name}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ practice.name}}', '{{praxis.name}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{practice.address}}', '{{praxis.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ practice.address }}', '{{praxis.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{practice.address }}', '{{praxis.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ practice.address}}', '{{praxis.adresse}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{date}}', '{{datum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ date }}', '{{datum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{date }}', '{{datum}}');
UPDATE `document_template` SET `body` = REPLACE(`body`, '{{ date}}', '{{datum}}');
