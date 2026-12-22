ALTER TABLE "songs" ADD COLUMN "search" text;--> statement-breakpoint
UPDATE "songs" AS s
SET "search" = btrim(
  regexp_replace(
    replace(
      replace(
        lower(
          concat_ws(
            ' ',
            s."number"::text,
            NULLIF(s."title", ''),
            (
              SELECT string_agg(
                ll."text",
                ' '
                ORDER BY l."sort_index" ASC, l."id" ASC, ll."line_index" ASC, ll."id" ASC
              )
              FROM "lyrics" AS l
              INNER JOIN "lyric_lines" AS ll ON ll."lyric_id" = l."id"
              WHERE l."song_id" = s."id" AND ll."text" IS NOT NULL AND ll."text" <> ''
            )
          )
        ),
        'Ё',
        'е'
      ),
      'ё',
      'е'
    ),
    '[^[:alnum:]а-яєіїґўa-z0-9]+',
    ' ',
    'g'
  )
)
WHERE s."search" IS NULL;
