-- V3.1: adicionar somente a escolha de avatar. Dados e acessos existentes permanecem.
ALTER TABLE v3_profiles ADD COLUMN avatar INTEGER CHECK (avatar IS NULL OR (typeof(avatar) = 'integer' AND avatar BETWEEN 1 AND 20));
