-- Mitarbeiter-OTP. Geheimnis verschlüsselt, E-Mail-Code nur als Hash.

-- AlterTable
ALTER TABLE `user`
    ADD COLUMN `otp_method` VARCHAR(16) NULL,
    ADD COLUMN `otp_secret_cipher` TEXT NULL,
    ADD COLUMN `otp_enabled_at` DATETIME(3) NULL,
    ADD COLUMN `otp_pending_method` VARCHAR(16) NULL,
    ADD COLUMN `otp_pending_secret_cipher` TEXT NULL,
    ADD COLUMN `otp_pending_code_hash` VARCHAR(64) NULL,
    ADD COLUMN `otp_pending_expires_at` DATETIME(3) NULL,
    ADD COLUMN `otp_pending_attempts` INTEGER NOT NULL DEFAULT 0;
