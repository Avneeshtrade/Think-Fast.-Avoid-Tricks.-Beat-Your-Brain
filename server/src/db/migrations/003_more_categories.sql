-- Themed question categories, filled by the admin with Gemini (or by hand).

ALTER TABLE questions DROP CONSTRAINT IF EXISTS questions_category_check;
ALTER TABLE questions ADD CONSTRAINT questions_category_check CHECK (category IN
  ('math', 'logic', 'visual', 'memory', 'knowledge', 'word', 'illusion', 'unexpected',
   'science', 'history', 'geography', 'sports', 'technology', 'entertainment', 'nature', 'food'));
