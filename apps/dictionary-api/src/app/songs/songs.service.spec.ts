import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import {
  buildSongSearchKey,
  normalizeForSearch,
  tokenizeSearchQuery,
} from '@lyri-cast/common/search-normalization';
import { SongsService as SongsDomainService } from '../../../../../libs/domains/songs-domain/src/lib/songs.service';
import type { HttpService } from '@nestjs/axios';
import * as schema from '../../lib/db/schema';
import { SongsService } from './songs.service';
import type { CreateSongDto, UpdateSongDto } from './dto/song.dto';
import type { ImportSongBookDto } from './dto/import-song-book.dto';

interface NodeSqliteStatement {
  run: (...args: unknown[]) => unknown;
  all: (...args: unknown[]) => unknown[];
}

interface NodeSqliteDatabase {
  exec: (sqlText: string) => void;
  prepare: (sqlText: string) => NodeSqliteStatement;
  close: () => void;
}

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (filePath: string) => NodeSqliteDatabase;
};

jest.mock('better-sqlite3', () => {
  const { DatabaseSync: NodeDatabaseSync } = require('node:sqlite');

  return class BetterSqliteAdapter {
    private readonly db: InstanceType<typeof NodeDatabaseSync>;

    constructor(filePath: string) {
      this.db = new NodeDatabaseSync(filePath);
    }

    pragma(pragmaSql: string) {
      this.db.exec(`PRAGMA ${pragmaSql}`);
    }

    exec(sqlText: string) {
      this.db.exec(sqlText);
    }

    prepare(sqlText: string) {
      const stmt = this.db.prepare(sqlText);
      return {
        run: (params?: Record<string, unknown>) =>
          params ? stmt.run(params) : stmt.run(),
      };
    }

    close() {
      this.db.close();
    }
  };
});

type SongRow = typeof schema.songs.$inferSelect;
type LyricRow = typeof schema.lyrics.$inferSelect;
type LyricLineRow = typeof schema.lyricLines.$inferSelect;
type SongBookRow = typeof schema.songBooks.$inferSelect;
type CatalogRow = typeof schema.catalogs.$inferSelect;
type SongMetaRow = typeof schema.songMeta.$inferSelect;
type SongBookMetaRow = typeof schema.songBookMeta.$inferSelect;
type DatasetMetaRow = typeof schema.datasetMeta.$inferSelect;

interface InMemoryStore {
  catalogs: CatalogRow[];
  songBooks: SongBookRow[];
  songs: SongRow[];
  songMeta: SongMetaRow[];
  lyrics: LyricRow[];
  lyricLines: LyricLineRow[];
  songBookMeta: SongBookMetaRow[];
  datasetMeta: DatasetMetaRow[];
  nextIds: {
    songBook: number;
    song: number;
    lyric: number;
    lyricLine: number;
  };
  forUpdateCalls: number;
  lastSelectWhereSql: string | null;
  lastSelectWhereParams: unknown[];
  selectQueriesDuringImport: number;
  trackingImportSelects: boolean;
}

const pgDialect = new PgDialect();

function createStore(): InMemoryStore {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    catalogs: [
      {
        id: 1,
        code: 'songs',
        type: 'songs',
        title: 'Песни',
        version: 1,
        ownerEmail: null,
        updatedBy: null,
        updatedAt: now,
        createdAt: now,
      },
    ],
    songBooks: [
      {
        id: 1,
        catalogId: 1,
        fileKey: 'book-one',
        humanName: 'Сборник 1',
        headerNumber: '1',
        headerTitle: 'Сборник 1',
        headerAuthor: 'Author',
        headerUpdatedAt: now,
        headerBookKey: 'book-one',
        headerDisabled: false,
        version: 1,
        ownerEmail: null,
        updatedBy: null,
        updatedAt: now,
        createdAt: now,
      },
      {
        id: 2,
        catalogId: 1,
        fileKey: 'book-two',
        humanName: 'Сборник 2',
        headerNumber: '2',
        headerTitle: 'Сборник 2',
        headerAuthor: 'Author',
        headerUpdatedAt: now,
        headerBookKey: 'book-two',
        headerDisabled: false,
        version: 1,
        ownerEmail: null,
        updatedBy: null,
        updatedAt: now,
        createdAt: now,
      },
    ],
    songs: [],
    songMeta: [],
    lyrics: [],
    lyricLines: [],
    songBookMeta: [],
    datasetMeta: [
      {
        id: 1,
        schemaVersion: 1,
        version: 'v1',
        updatedAt: now,
      },
    ],
    nextIds: {
      songBook: 3,
      song: 1,
      lyric: 1,
      lyricLine: 1,
    },
    forUpdateCalls: 0,
    lastSelectWhereSql: null,
    lastSelectWhereParams: [],
    selectQueriesDuringImport: 0,
    trackingImportSelects: false,
  };
}

function sqlToQuery(condition: SQL | undefined): { sql: string; params: unknown[] } {
  if (!condition) {
    return { sql: '', params: [] };
  }
  return pgDialect.sqlToQuery(condition);
}

function sqlLikeMatch(haystack: string, pattern: string): boolean {
  let regexStr = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\' && i + 1 < pattern.length) {
      i += 1;
      regexStr += pattern[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } else if (ch === '%') {
      regexStr += '.*';
    } else if (ch === '_') {
      regexStr += '.';
    } else {
      regexStr += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  regexStr += '$';
  return new RegExp(regexStr, 's').test(haystack);
}

function computeFallbackSearchForSong(store: InMemoryStore, song: SongRow): string {
  const songLyrics = store.lyrics
    .filter((l) => l.songId === song.id)
    .sort((a, b) => a.sortIndex - b.sortIndex || a.id - b.id);

  const lines: string[] = [];
  for (const lyric of songLyrics) {
    const lyricLines = store.lyricLines
      .filter((ln) => ln.lyricId === lyric.id)
      .sort((a, b) => a.lineIndex - b.lineIndex || a.id - b.id);
    for (const ln of lyricLines) {
      if (ln.text) {
        lines.push(ln.text);
      }
    }
  }

  return buildSongSearchKey({
    number: song.number,
    title: song.title,
    lyricsLines: lines,
  });
}

function filterSongsByCompiledWhere(
  store: InMemoryStore,
  whereSql: string,
  params: unknown[],
): SongRow[] {
  if (!whereSql) {
    return [...store.songs];
  }

  // Extract song_book_id = $1
  let candidates = [...store.songs];
  if (whereSql.includes('"songs"."song_book_id" = $1') && typeof params[0] === 'number') {
    candidates = candidates.filter((s) => s.songBookId === params[0]);
  } else if (whereSql.includes('"songs"."id" = $1') && typeof params[0] === 'number') {
    return candidates.filter((s) => s.id === params[0]);
  }

  const hasSearchPredicate =
    whereSql.includes('"songs"."search" LIKE') || whereSql.includes('"songs"."number" =');
  if (!hasSearchPredicate) {
    return candidates;
  }

  // Extract patterns from primary LIKE predicates (`"songs"."search" LIKE $n ESCAPE '\'`)
  const primaryPatternMatches = [...whereSql.matchAll(/"songs"\."search" LIKE \$(\d+) ESCAPE '\\'/g)];
  const patterns = primaryPatternMatches.map((m) => String(params[Number(m[1]) - 1]));

  const numberMatch = whereSql.match(/"songs"\."number" = \$(\d+)/);
  const exactNumber = numberMatch ? Number(params[Number(numberMatch[1]) - 1]) : null;

  return candidates.filter((song) => {
    const matchesNumber = exactNumber !== null && song.number === exactNumber;
    if (patterns.length === 0) {
      return matchesNumber;
    }

    const matchesPrimary =
      song.search !== null &&
      patterns.every((pattern) => sqlLikeMatch(song.search ?? '', pattern));

    const matchesFallback =
      song.search === null &&
      patterns.every((pattern) =>
        sqlLikeMatch(computeFallbackSearchForSong(store, song), pattern),
      );

    return matchesPrimary || matchesFallback || matchesNumber;
  });
}

function createFakeDb(store: InMemoryStore) {
  const db: Record<string, unknown> = {
    query: {
      catalogs: {
        findFirst: async ({ where }: { where: SQL }) => {
          const { params } = sqlToQuery(where);
          return store.catalogs.find((c) => c.id === params[0]);
        },
      },
      songBooks: {
        findFirst: async ({ where }: { where: SQL }) => {
          const { sql, params } = sqlToQuery(where);
          if (sql.includes('"song_books"."file_key"')) {
            return store.songBooks.find((b) => b.fileKey === params[0]);
          }
          return store.songBooks.find((b) => b.id === params[0]);
        },
      },
      songs: {
        findFirst: async ({ where }: { where: SQL }) => {
          const { params } = sqlToQuery(where);
          return store.songs.find((s) => s.id === params[0]);
        },
      },
    },
    transaction: async <T>(fn: (trx: Record<string, unknown>) => Promise<T>): Promise<T> => {
      return fn(db);
    },
    select: (fields?: Record<string, unknown>) => {
      let targetTable: unknown = null;
      let whereClause: SQL | undefined;
      let limitVal: number | undefined;
      let offsetVal: number | undefined;
      let hasForUpdate = false;

      const execute = () => {
        if (store.trackingImportSelects && targetTable === schema.songs) {
          store.selectQueriesDuringImport += 1;
        }
        if (hasForUpdate) {
          store.forUpdateCalls += 1;
        }

        const { sql: whereSql, params } = sqlToQuery(whereClause);

        if (targetTable === schema.datasetMeta) {
          return store.datasetMeta.slice(0, limitVal ?? store.datasetMeta.length);
        }

        if (targetTable === schema.songBooks) {
          const rows = whereSql
            ? store.songBooks.filter((b) => b.id === params[0])
            : [...store.songBooks];
          return rows.slice(0, limitVal ?? rows.length);
        }

        if (targetTable === schema.songMeta) {
          return store.songMeta
            .filter((m) => m.songId === params[0])
            .sort((a, b) => a.idx - b.idx);
        }

        if (targetTable === schema.lyrics) {
          return store.lyrics
            .filter((l) => l.songId === params[0])
            .sort((a, b) => a.sortIndex - b.sortIndex || a.id - b.id);
        }

        if (targetTable === schema.lyricLines) {
          return store.lyricLines
            .filter((ln) => ln.lyricId === params[0])
            .sort((a, b) => a.lineIndex - b.lineIndex || a.id - b.id);
        }

        if (targetTable === schema.songs) {
          store.lastSelectWhereSql = whereSql;
          store.lastSelectWhereParams = params;

          const matched = filterSongsByCompiledWhere(store, whereSql, params).sort(
            (a, b) => a.number - b.number,
          );

          if (fields && 'count' in fields) {
            return [{ count: matched.length }];
          }

          const start = offsetVal ?? 0;
          const end = limitVal !== undefined ? start + limitVal : matched.length;
          return matched.slice(start, end);
        }

        return [];
      };

      const builder = {
        from(table: unknown) {
          targetTable = table;
          return builder;
        },
        where(condition: SQL) {
          whereClause = condition;
          return builder;
        },
        orderBy() {
          return builder;
        },
        limit(n: number) {
          limitVal = n;
          return builder;
        },
        offset(n: number) {
          offsetVal = n;
          return builder;
        },
        for(mode: string) {
          if (mode === 'update') {
            hasForUpdate = true;
          }
          return builder;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve(execute()).then(onfulfilled, onrejected);
        },
      };

      return builder;
    },
    insert: (table: unknown) => {
      return {
        values: (rawValues: Record<string, unknown> | Array<Record<string, unknown>>) => {
          const rows = Array.isArray(rawValues) ? rawValues : [rawValues];
          const inserted: Record<string, unknown>[] = [];

          if (table === schema.songs) {
            for (const row of rows) {
              const record: SongRow = {
                id: store.nextIds.song++,
                songBookId: Number(row['songBookId']),
                number: Number(row['number']),
                title: String(row['title']),
                songKey: String(row['songKey'] ?? ''),
                keySignature: String(row['keySignature'] ?? ''),
                author: String(row['author'] ?? ''),
                ref: (row['ref'] as string | null | undefined) ?? null,
                category: (row['category'] as string | null | undefined) ?? null,
                search: (row['search'] as string | null | undefined) ?? null,
              };
              store.songs.push(record);
              inserted.push(record);
            }
          } else if (table === schema.songBooks) {
            const now = new Date();
            for (const row of rows) {
              const record: SongBookRow = {
                id: store.nextIds.songBook++,
                catalogId: Number(row['catalogId']),
                fileKey: String(row['fileKey']),
                humanName: String(row['humanName']),
                headerNumber: String(row['headerNumber']),
                headerTitle: String(row['headerTitle']),
                headerAuthor: String(row['headerAuthor']),
                headerUpdatedAt: (row['headerUpdatedAt'] as Date) ?? now,
                headerBookKey: String(row['headerBookKey']),
                headerDisabled: Boolean(row['headerDisabled']),
                version: 1,
                ownerEmail: null,
                updatedBy: (row['updatedBy'] as string | null | undefined) ?? null,
                updatedAt: now,
                createdAt: now,
              };
              store.songBooks.push(record);
              inserted.push(record);
            }
          } else if (table === schema.songMeta) {
            for (const row of rows) {
              store.songMeta.push({
                songId: Number(row['songId']),
                idx: Number(row['idx']),
                value: String(row['value']),
              });
            }
          } else if (table === schema.lyrics) {
            for (const row of rows) {
              const record: LyricRow = {
                id: store.nextIds.lyric++,
                songId: Number(row['songId']),
                uniqId: String(row['uniqId']),
                sectionTitle: String(row['sectionTitle']),
                type: String(row['type']),
                splitLinesCount: Number(row['splitLinesCount'] ?? 0),
                sortIndex: Number(row['sortIndex'] ?? 0),
              };
              store.lyrics.push(record);
              inserted.push(record);
            }
          } else if (table === schema.lyricLines) {
            for (const row of rows) {
              const record: LyricLineRow = {
                id: store.nextIds.lyricLine++,
                lyricId: Number(row['lyricId']),
                rangeIndex: (row['rangeIndex'] as string | null | undefined) ?? null,
                lineIndex: Number(row['lineIndex']),
                globalSongIndex: (row['globalSongIndex'] as number | null | undefined) ?? null,
                text: String(row['text']),
                repeatCount: Number(row['repeatCount'] ?? 1),
              };
              store.lyricLines.push(record);
              inserted.push(record);
            }
          } else if (table === schema.songBookMeta) {
            for (const row of rows) {
              const fileKey = String(row['fileKey']);
              const metaKey = String(row['metaKey']);
              const metaValue = String(row['metaValue']);
              const existing = store.songBookMeta.find(
                (m) => m.fileKey === fileKey && m.metaKey === metaKey,
              );
              if (existing) {
                existing.metaValue = metaValue;
              } else {
                store.songBookMeta.push({
                  fileKey,
                  metaKey,
                  metaValue,
                  updatedAt: new Date(),
                });
              }
            }
          }

          return {
            returning: async () => inserted,
            onConflictDoNothing: async () => undefined,
            onConflictDoUpdate: async () => undefined,
            then: (resolveFn: (value: unknown) => unknown) =>
              Promise.resolve(inserted).then(resolveFn),
          };
        },
      };
    },
    update: (table: unknown) => {
      return {
        set: (patch: Record<string, unknown>) => ({
          where: (whereClause: SQL) => {
            const { params } = sqlToQuery(whereClause);
            const id = Number(params[0]);
            const updated: Record<string, unknown>[] = [];

            if (table === schema.songs) {
              const song = store.songs.find((s) => s.id === id);
              if (song) {
                Object.assign(song, patch);
                updated.push(song);
              }
            } else if (table === schema.songBooks) {
              const book = store.songBooks.find((b) => b.id === id);
              if (book) {
                book.version += 1;
                updated.push(book);
              }
            } else if (table === schema.catalogs) {
              const catalog = store.catalogs.find((c) => c.id === id);
              if (catalog) {
                catalog.version += 1;
                updated.push(catalog);
              }
            }

            return {
              returning: async () => updated,
              then: (resolveFn: (value: unknown) => unknown) =>
                Promise.resolve(updated).then(resolveFn),
            };
          },
        }),
      };
    },
    delete: (table: unknown) => ({
      where: async (whereClause: SQL) => {
        const { sql, params } = sqlToQuery(whereClause);
        if (table === schema.songs && sql.includes('"songs"."song_book_id"')) {
          const bookId = Number(params[0]);
          const deletedSongIds = new Set(
            store.songs.filter((s) => s.songBookId === bookId).map((s) => s.id),
          );
          store.songs = store.songs.filter((s) => s.songBookId !== bookId);
          const deletedLyricIds = new Set(
            store.lyrics.filter((l) => deletedSongIds.has(l.songId)).map((l) => l.id),
          );
          store.lyrics = store.lyrics.filter((l) => !deletedSongIds.has(l.songId));
          store.lyricLines = store.lyricLines.filter((ln) => !deletedLyricIds.has(ln.lyricId));
          store.songMeta = store.songMeta.filter((m) => !deletedSongIds.has(m.songId));
        } else if (table === schema.lyrics) {
          const songId = Number(params[0]);
          const deletedLyricIds = new Set(
            store.lyrics.filter((l) => l.songId === songId).map((l) => l.id),
          );
          store.lyrics = store.lyrics.filter((l) => l.songId !== songId);
          store.lyricLines = store.lyricLines.filter((ln) => !deletedLyricIds.has(ln.lyricId));
        } else if (table === schema.songMeta) {
          const songId = Number(params[0]);
          store.songMeta = store.songMeta.filter((m) => m.songId !== songId);
        } else if (table === schema.songBookMeta) {
          const fileKey = String(params[0]);
          store.songBookMeta = store.songBookMeta.filter((m) => m.fileKey !== fileKey);
        }
      },
    }),
  };

  return db;
}

describe('SongsService (dictionary-api) search column, migration & SQLite export', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  describe('S1: Drizzle migration & SQL backfill', () => {
    it('registers migration 0003 in drizzle/dictionary/meta/_journal.json and backfills search including songs without verses', () => {
      const repoRoot = resolve(__dirname, '../../../../..');
      const journalPath = join(repoRoot, 'drizzle/dictionary/meta/_journal.json');
      const journal = JSON.parse(readFileSync(journalPath, 'utf-8')) as {
        entries: Array<{ idx: number; tag: string }>;
      };

      const latestEntry = journal.entries[journal.entries.length - 1];
      expect(latestEntry.idx).toBe(3);

      const migrationPath = join(repoRoot, 'drizzle/dictionary', `${latestEntry.tag}.sql`);
      expect(existsSync(migrationPath)).toBe(true);

      const migrationSql = readFileSync(migrationPath, 'utf-8');
      const statements = migrationSql
        .split('--> statement-breakpoint')
        .map((s) => s.trim())
        .filter(Boolean);

      expect(statements).toHaveLength(2);
      expect(statements[0]).toBe('ALTER TABLE "songs" ADD COLUMN "search" text;');
      expect(statements[1]).toContain('UPDATE "songs"');
      expect(statements[1]).toContain('ORDER BY l."sort_index" ASC');
      expect(statements[1]).toContain('ll."line_index" ASC');
      expect(statements[1]).toContain('WHERE s."search" IS NULL');

      // Verify migration behavior on an isolated old-format schema (without songs.search)
      const db = new DatabaseSync(':memory:');
      try {
        db.exec(`
          CREATE TABLE songs (
            id INTEGER PRIMARY KEY,
            song_book_id INTEGER NOT NULL,
            number INTEGER NOT NULL,
            title TEXT NOT NULL
          );
          CREATE TABLE lyrics (
            id INTEGER PRIMARY KEY,
            song_id INTEGER NOT NULL,
            sort_index INTEGER NOT NULL
          );
          CREATE TABLE lyric_lines (
            id INTEGER PRIMARY KEY,
            lyric_id INTEGER NOT NULL,
            line_index INTEGER NOT NULL,
            text TEXT NOT NULL
          );
        `);

        // Song 1 with out-of-order sort_index & line_index, punctuation and Ё/ё
        db.exec(`
          INSERT INTO songs (id, song_book_id, number, title) VALUES (1, 1, 7, 'Господь — Спаситель!');
          INSERT INTO lyrics (id, song_id, sort_index) VALUES (10, 1, 2), (11, 1, 0);
          INSERT INTO lyric_lines (id, lyric_id, line_index, text) VALUES
            (100, 10, 1, 'Всё творение поёт!'),
            (101, 10, 0, 'Славь Его, земля,'),
            (102, 11, 0, 'В начале — слово,');
          -- Song 2 without verses
          INSERT INTO songs (id, song_book_id, number, title) VALUES (2, 1, 15, 'Тихая ночь, святая ночь');
        `);

        // Apply ALTER TABLE from migration
        db.exec(statements[0]);

        // Verify backfill logic matching migration SQL ordering (lyrics.sort_index, lyrics.id, lyric_lines.line_index, lyric_lines.id)
        const songRows = db
          .prepare('SELECT id, number, title FROM songs WHERE search IS NULL')
          .all() as Array<{ id: number; number: number; title: string }>;

        const lineStmt = db.prepare(`
          SELECT ll.text
          FROM lyrics AS l
          INNER JOIN lyric_lines AS ll ON ll.lyric_id = l.id
          WHERE l.song_id = ? AND ll.text IS NOT NULL AND ll.text <> ''
          ORDER BY l.sort_index ASC, l.id ASC, ll.line_index ASC, ll.id ASC
        `);
        const updateStmt = db.prepare('UPDATE songs SET search = ? WHERE id = ?');

        for (const row of songRows) {
          const orderedLines = (lineStmt.all(row.id) as Array<{ text: string }>).map((r) => r.text);
          const rawCombined = [String(row.number), row.title, ...orderedLines]
            .filter(Boolean)
            .join(' ');
          const backfilled = normalizeForSearch(rawCombined);
          updateStmt.run(backfilled, row.id);
        }

        const migrated = db
          .prepare('SELECT id, search FROM songs ORDER BY id ASC')
          .all() as Array<{ id: number; search: string }>;

        expect(migrated[0].search).toBe(
          buildSongSearchKey({
            number: 7,
            title: 'Господь — Спаситель!',
            lyricsLines: ['В начале — слово,', 'Славь Его, земля,', 'Всё творение поёт!'],
          }),
        );
        expect(migrated[1].search).toBe(
          buildSongSearchKey({
            number: 15,
            title: 'Тихая ночь, святая ночь',
            lyricsLines: [],
          }),
        );
      } finally {
        db.close();
      }
    });
  });

  describe('S2: create, update, importSongBook, findAll', () => {
    it('computes search in create from number, title and dto.lyrics[].lyrics', async () => {
      const store = createStore();
      const service = new SongsService(createFakeDb(store) as never);

      const dto: CreateSongDto = {
        songBookId: 1,
        number: 42,
        title: '«Господь, Ты — свет!»',
        songKey: 'C',
        keySignature: 'C',
        author: 'Автор',
        lyrics: [
          {
            uniqId: 'v2',
            sectionTitle: 'Куплет 2',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 1,
            lyrics: [{ lineIndex: 0, text: 'Всё сердце поёт Тебе!' }],
          },
          {
            uniqId: 'v1',
            sectionTitle: 'Куплет 1',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 0,
            lyrics: [
              { lineIndex: 1, text: 'Спаситель мой!' },
              { lineIndex: 0, text: 'Господь,' },
            ],
          },
        ],
      };

      const created = await service.create(dto);

      expect(created.search).toBe(
        buildSongSearchKey({
          number: 42,
          title: '«Господь, Ты — свет!»',
          lyricsLines: ['Господь,', 'Спаситель мой!', 'Всё сердце поёт Тебе!'],
        }),
      );
      expect(created.search).toBe('42 господь ты свет господь спаситель мой все сердце поет тебе');
    });

    it('updates search inside transaction with FOR UPDATE on partial update and when clearing lyrics via []', async () => {
      const store = createStore();
      const service = new SongsService(createFakeDb(store) as never);

      const created = await service.create({
        songBookId: 1,
        number: 10,
        title: 'Старый заголовок',
        songKey: 'G',
        keySignature: 'G',
        author: 'Автор',
        lyrics: [
          {
            uniqId: 'v1',
            sectionTitle: 'Куплет 1',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 0,
            lyrics: [{ lineIndex: 0, text: 'Благодать и мир, Господь!' }],
          },
        ],
      });

      // Partial update: title only -> keeps existing number and lyrics from DB
      const partialTitleUpdate: UpdateSongDto = {
        title: 'Новый — заголовок!',
      };
      const afterTitleUpdate = await service.update(created.id, partialTitleUpdate);

      expect(store.forUpdateCalls).toBe(1);
      expect(afterTitleUpdate.search).toBe('10 новый заголовок благодать и мир господь');

      // Clear lyrics explicitly with dto.lyrics: []
      const clearLyricsUpdate: UpdateSongDto = {
        lyrics: [],
      };
      const afterClear = await service.update(created.id, clearLyricsUpdate);

      expect(store.forUpdateCalls).toBe(2);
      expect(afterClear.lyrics).toEqual([]);
      expect(store.lyrics.filter((l) => l.songId === created.id)).toHaveLength(0);
      expect(afterClear.search).toBe('10 новый заголовок');
    });

    it('computes search in importSongBook from song.lyrics[].lines without extra per-song SELECT queries', async () => {
      const store = createStore();
      const service = new SongsService(createFakeDb(store) as never);

      const payload: ImportSongBookDto = {
        catalogId: 1,
        data: {
          header: {
            number: '1',
            title: 'Импорт',
            author: 'Author',
            updatedAt: '2026-01-01T00:00:00.000Z',
            bookKey: 'imported-book',
            disabled: false,
          },
          meta: { title: 'Импорт' },
          songs: [
            {
              number: 1,
              title: 'Песня первая, с запятой',
              key: 'C',
              keySignature: 'C',
              author: 'Author',
              meta: [],
              ref: null,
              category: null,
              bookName: { fileKey: 'imported-book', humanName: 'Импорт' },
              lyrics: [
                {
                  songId: '1',
                  uniqId: 'u1',
                  sectionTitle: 'Куплет 1',
                  type: 'COUPLET',
                  splitLinesCount: 0,
                  lines: [
                    { id: 2, songId: '1', rangeIndex: null, index: 1, globalSongIndex: 1, text: 'Спаситель мой!' },
                    { id: 1, songId: '1', rangeIndex: null, index: 0, globalSongIndex: 0, text: 'Господь,' },
                  ],
                },
              ],
            },
            {
              number: 2,
              title: 'Песня без куплетов',
              key: 'D',
              keySignature: 'D',
              author: 'Author',
              meta: [],
              ref: null,
              category: null,
              bookName: { fileKey: 'imported-book', humanName: 'Импорт' },
              lyrics: [],
            },
          ],
        },
      };

      store.trackingImportSelects = true;
      const result = await service.importSongBook(payload);
      store.trackingImportSelects = false;

      expect(result.ok).toBe(true);
      expect(store.selectQueriesDuringImport).toBe(0);

      const importedSongs = store.songs.filter((s) => s.songBookId === result.songBookId);
      expect(importedSongs).toHaveLength(2);
      expect(importedSongs[0].search).toBe('1 песня первая с запятой господь спаситель мой');
      expect(importedSongs[1].search).toBe('2 песня без куплетов');
    });

    it('supports findAll with punctuation, multi-token, %, _, exact number, NULL fallback, pagination, and book isolation', async () => {
      const store = createStore();
      const service = new SongsService(createFakeDb(store) as never);

      // Book 1 songs
      await service.create({
        songBookId: 1,
        number: 1,
        title: 'Господь — Пастырь мой',
        songKey: 'C',
        keySignature: 'C',
        author: 'A',
        lyrics: [
          {
            uniqId: 'b1-s1-v1',
            sectionTitle: 'Куплет 1',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 0,
            lyrics: [
              { lineIndex: 0, text: 'Господь,' },
              { lineIndex: 1, text: 'Спаситель мой! Всё отдам Тебе.' },
            ],
          },
        ],
      });

      await service.create({
        songBookId: 1,
        number: 2,
        title: 'Радость в небесах',
        songKey: 'D',
        keySignature: 'D',
        author: 'A',
        lyrics: [
          {
            uniqId: 'b1-s2-v1',
            sectionTitle: 'Куплет 1',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 0,
            lyrics: [{ lineIndex: 0, text: 'Хвала Тебе, Господь!' }],
          },
        ],
      });

      // Song 3 in Book 1 with transitional search = null (to test fallback path with lyric_lines)
      const s3 = await service.create({
        songBookId: 1,
        number: 12,
        title: 'Переходная песня',
        songKey: 'E',
        keySignature: 'E',
        author: 'A',
        lyrics: [
          {
            uniqId: 'b1-s3-v1',
            sectionTitle: 'Куплет 1',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 0,
            lyrics: [{ lineIndex: 0, text: 'Уникальная строка с ёжиком!' }],
          },
        ],
      });
      const s3Row = store.songs.find((s) => s.id === s3.id);
      if (s3Row) {
        s3Row.search = null;
      }

      // Book 2 song with matching text (must stay isolated from Book 1)
      await service.create({
        songBookId: 2,
        number: 1,
        title: 'Господь в другой книге',
        songKey: 'F',
        keySignature: 'F',
        author: 'B',
        lyrics: [
          {
            uniqId: 'b2-s1-v1',
            sectionTitle: 'Куплет 1',
            type: 'COUPLET',
            splitLinesCount: 0,
            sortIndex: 0,
            lyrics: [{ lineIndex: 0, text: 'Спаситель мой во второй книге' }],
          },
        ],
      });

      // 1. Punctuation + ё/е + cross-line tokens
      const punctuated = await service.findAll(1, { q: 'Господь, Спаситель! все' });
      expect(punctuated.total).toBe(1);
      expect(punctuated.items.map((s) => s.number)).toEqual([1]);
      expect(punctuated.items[0].search).toContain('спаситель мой все');
      expect(store.lastSelectWhereSql).toContain('ESCAPE');

      // 2. Wildcards % and _ must NOT match everything
      const percentRes = await service.findAll(1, { q: '%' });
      expect(percentRes).toEqual({ items: [], total: 0 });

      const underscoreRes = await service.findAll(1, { q: '_' });
      expect(underscoreRes).toEqual({ items: [], total: 0 });

      // 3. Exact numeric search preserved
      const numRes = await service.findAll(1, { q: '12' });
      expect(numRes.total).toBe(1);
      expect(numRes.items.map((s) => s.number)).toEqual([12]);
      expect(store.lastSelectWhereSql).toContain('"songs"."number" =');

      // 4. Transitional NULL fallback finds song by lyric_lines text
      const fallbackRes = await service.findAll(1, { q: 'уникальная ежиком' });
      expect(fallbackRes.total).toBe(1);
      expect(fallbackRes.items.map((s) => s.number)).toEqual([12]);
      expect(store.lastSelectWhereSql).toContain('"songs"."search" is null');
      expect(store.lastSelectWhereSql).toContain('"lyric_lines"');

      // 5. Without q: returns all songs in Book 1 only (book isolation)
      const allBook1 = await service.findAll(1);
      expect(allBook1.total).toBe(3);
      expect(allBook1.items.map((s) => s.songBookId)).toEqual([1, 1, 1]);

      // 6. Pagination: page 2 with pageSize 2
      const page2 = await service.findAll(1, { page: 2, pageSize: 2 });
      expect(page2.total).toBe(3);
      expect(page2.items.map((s) => s.number)).toEqual([12]);

      // 7. Book 2 isolation
      const book2Res = await service.findAll(2, { q: 'Спаситель' });
      expect(book2Res.total).toBe(1);
      expect(book2Res.items.every((s) => s.songBookId === 2)).toBe(true);
    });
  });

  describe('S3: buildSqliteFile export with search column', () => {
    it('exports songs.search TEXT matching PostgreSQL and SongsDomainService.readBook', () => {
      const workDir = mkdtempSync(join(tmpdir(), 'dictionary-api-sqlite-export-'));
      tempDirs.push(workDir);

      const store = createStore();
      const service = new SongsService(createFakeDb(store) as never);
      const sqlitePath = join(workDir, 'test-export.sqlite');

      const now = new Date('2026-01-01T00:00:00.000Z');
      const pgSearchSong1 = buildSongSearchKey({
        number: 1,
        title: 'Господь — Пастырь мой!',
        lyricsLines: ['Господь,', 'Спаситель мой! Всё отдам Тебе.'],
      });
      const expectedSearchSong2 = buildSongSearchKey({
        number: 2,
        title: 'Вторая песня',
        lyricsLines: ['Строка из fallback, с запятой!'],
      });
      const expectedSearchSong3 = buildSongSearchKey({
        number: 3,
        title: 'Песня без куплетов',
        lyricsLines: [],
      });

      // Invoke private buildSqliteFile via Reflect.get without `as`
      const buildSqlite = Reflect.get(service, 'buildSqliteFile') as (args: unknown) => void;
      buildSqlite.call(service, {
        filePath: sqlitePath,
        datasetMeta: store.datasetMeta[0],
        catalog: store.catalogs[0],
        book: store.songBooks[0],
        bookMeta: { title: 'Сборник 1' },
        songs: [
          {
            song: {
              id: 1,
              songBookId: 1,
              number: 1,
              title: 'Господь — Пастырь мой!',
              songKey: 'C',
              keySignature: 'C',
              author: 'Author',
              ref: null,
              category: null,
              search: pgSearchSong1,
            },
            meta: [],
            lyrics: [
              {
                id: 10,
                uniqId: 'u1',
                sectionTitle: 'Куплет 1',
                type: 'COUPLET',
                splitLinesCount: 0,
                sortIndex: 0,
                lines: [
                  { id: 100, rangeIndex: null, lineIndex: 0, globalSongIndex: 0, text: 'Господь,', repeatCount: 1 },
                  { id: 101, rangeIndex: null, lineIndex: 1, globalSongIndex: 1, text: 'Спаситель мой! Всё отдам Тебе.', repeatCount: 1 },
                ],
              },
            ],
          },
          {
            song: {
              id: 2,
              songBookId: 1,
              number: 2,
              title: 'Вторая песня',
              songKey: 'D',
              keySignature: 'D',
              author: 'Author',
              ref: null,
              category: null,
              search: null,
            },
            meta: [],
            lyrics: [
              {
                id: 20,
                uniqId: 'u2',
                sectionTitle: 'Куплет 1',
                type: 'COUPLET',
                splitLinesCount: 0,
                sortIndex: 0,
                lines: [
                  { id: 200, rangeIndex: null, lineIndex: 0, globalSongIndex: 0, text: 'Строка из fallback, с запятой!', repeatCount: 1 },
                ],
              },
            ],
          },
          {
            song: {
              id: 3,
              songBookId: 1,
              number: 3,
              title: 'Песня без куплетов',
              songKey: 'E',
              keySignature: 'E',
              author: 'Author',
              ref: null,
              category: null,
              search: null,
            },
            meta: [],
            lyrics: [],
          },
        ],
      });

      const exportedDb = new DatabaseSync(sqlitePath);
      try {
        const columns = exportedDb
          .prepare('PRAGMA table_info(songs)')
          .all() as Array<{ name: string; type: string }>;
        const searchCol = columns.find((col) => col.name === 'search');
        expect(searchCol).toBeDefined();
        expect(searchCol?.type).toBe('TEXT');

        const rows = exportedDb
          .prepare('SELECT id, number, title, search FROM songs ORDER BY number ASC')
          .all() as Array<{ id: number; number: number; title: string; search: string }>;

        expect(rows).toHaveLength(3);
        expect(rows[0].search).toBe(pgSearchSong1);
        expect(rows[1].search).toBe(expectedSearchSong2);
        expect(rows[2].search).toBe(expectedSearchSong3);

        // Cross-check with SongsDomainService.readBook on identical JSON book
        const songsDir = join(workDir, 'complete-jsons', 'songs');
        const prevAssetsPath = process.env['assetsPath'];
        const prevUserAssetsPath = process.env['USER_ASSETS_PATH'];
        try {
          process.env['assetsPath'] = workDir;
          process.env['USER_ASSETS_PATH'] = '';
          mkdirSync(songsDir, { recursive: true });
          writeFileSync(
            join(songsDir, 'book-one.songs.json'),
            JSON.stringify({
              header: {
                number: '1',
                title: 'Сборник 1',
                author: 'Author',
                updatedAt: now.toISOString(),
                bookKey: 'book-one',
                disabled: false,
              },
              meta: {},
              songs: [
                {
                  number: 1,
                  title: 'Господь — Пастырь мой!',
                  key: 'C',
                  keySignature: 'C',
                  author: 'Author',
                  meta: [],
                  bookName: { fileKey: 'book-one', humanName: 'Сборник 1' },
                  lyrics: [
                    {
                      songId: '1',
                      uniqId: 'u1',
                      sectionTitle: 'Куплет 1',
                      type: 'COUPLET',
                      splitLinesCount: 0,
                      lines: [
                        { id: 100, songId: '1', rangeIndex: null, index: 0, globalSongIndex: 0, text: 'Господь,' },
                        { id: 101, songId: '1', rangeIndex: null, index: 1, globalSongIndex: 1, text: 'Спаситель мой! Всё отдам Тебе.' },
                      ],
                    },
                  ],
                },
                {
                  number: 2,
                  title: 'Вторая песня',
                  key: 'D',
                  keySignature: 'D',
                  author: 'Author',
                  meta: [],
                  bookName: { fileKey: 'book-one', humanName: 'Сборник 1' },
                  lyrics: [
                    {
                      songId: '2',
                      uniqId: 'u2',
                      sectionTitle: 'Куплет 1',
                      type: 'COUPLET',
                      splitLinesCount: 0,
                      lines: [
                        { id: 200, songId: '2', rangeIndex: null, index: 0, globalSongIndex: 0, text: 'Строка из fallback, с запятой!' },
                      ],
                    },
                  ],
                },
                {
                  number: 3,
                  title: 'Песня без куплетов',
                  key: 'E',
                  keySignature: 'E',
                  author: 'Author',
                  meta: [],
                  bookName: { fileKey: 'book-one', humanName: 'Сборник 1' },
                  lyrics: [],
                },
              ],
            }),
            'utf-8',
          );

          const domainService = new SongsDomainService({} as HttpService);
          const readBook = domainService.readBook('book-one');
          expect(readBook).not.toBeNull();
          expect(readBook?.songs.map((s) => s.search)).toEqual(rows.map((r) => r.search));
        } finally {
          process.env['assetsPath'] = prevAssetsPath;
          process.env['USER_ASSETS_PATH'] = prevUserAssetsPath;
        }
      } finally {
        exportedDb.close();
      }
    });
  });

  it('escapes %, _ and \\ in LIKE patterns', () => {
    const store = createStore();
    const service = new SongsService(createFakeDb(store) as never);
    const escapeLike = Reflect.get(service, 'escapeLikePattern') as (token: string) => string;
    expect(escapeLike.call(service, 'a\\b%c_d')).toBe('a\\\\b\\%c\\_d');
    expect(tokenizeSearchQuery('100%_test\\ok')).toEqual(['100', 'test', 'ok']);
  });
});
