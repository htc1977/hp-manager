ALTER TABLE `app_setting`
    ADD COLUMN `color_danger` VARCHAR(7) NOT NULL DEFAULT '#8d3b32',
    ADD COLUMN `color_input` VARCHAR(7) NOT NULL DEFAULT '#ffffff',
    ADD COLUMN `color_secondary` VARCHAR(7) NOT NULL DEFAULT '#ebe3d7';
