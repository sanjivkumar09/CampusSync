-- AlterTable: add normalized unique username column with safe backfill for existing rows
ALTER TABLE `users` ADD COLUMN `username` VARCHAR(80) NULL;
UPDATE `users` SET `username` = LOWER(`email`) WHERE `username` IS NULL;
ALTER TABLE `users` MODIFY COLUMN `username` VARCHAR(80) NOT NULL;
CREATE UNIQUE INDEX `users_username_key` ON `users`(`username`);
