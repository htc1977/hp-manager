-- Portal-Anmeldung per Einmalcode. Passwort und Passwort-Reset entfallen.

-- DropTable
DROP TABLE `portal_password_reset_token`;

-- AlterTable
ALTER TABLE `portal_account` DROP COLUMN `password_hash`;

-- CreateTable
CREATE TABLE `portal_login_code` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `account_id` INTEGER NOT NULL,
    `code_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL,

    INDEX `portal_login_code_account`(`account_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `portal_login_code` ADD CONSTRAINT `portal_login_code_account_id_fkey` FOREIGN KEY (`account_id`) REFERENCES `portal_account`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;
