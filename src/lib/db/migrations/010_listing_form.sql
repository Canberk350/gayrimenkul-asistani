-- Migration 010: the single values of a listing site's form (price, ada, parsel...) on a share card.
ALTER TABLE shares ADD COLUMN form_json TEXT;
