import { Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import path from 'path';
import fs from 'fs';
import axios, { AxiosError } from 'axios';
import { lastValueFrom } from 'rxjs';

import {
  Configuration,
  SongsService as RemoteSongsApi,
} from '@lyri-cast/openapi-backend-songs-domain';
import type {
  BookVersionItemDto,
  RegistryItemDto,
  RegistryResponseDto,
  VersionsCheckRequestDto,
  VersionsCheckResponseDto,
  VersionsCheckResponseItemDto,
} from '@lyri-cast/openapi-backend-songs-domain';
import {
  buildSongSearchKey,
  matchesSearchTokens,
  normalizeForSearch,
  tokenizeSearchQuery,
} from '@lyri-cast/common/search-normalization';
import {
  IShortSong,
  ISong,
  ISongBook,
  ISongBookName,
  ISongForSearch,
  Lyric,
  LyricLine,
  LyricTypeEnum,
} from '@lyri-cast/entities';

type RawLyricLineInput = string | LyricLine;
type RawLyricInput = Omit<Lyric, 'lines'> & {
  lines?: RawLyricLineInput[];
};
type RawSongInput = Omit<ISong, 'lyrics'> & {
  lyrics?: RawLyricInput[];
};
type RawSongBookInput = Omit<ISongBook, 'songs'> & {
  songs?: RawSongInput[];
};

export type SongDictionaryCardDto = {
  fileKey: string;
  title: string;
  songBookId?: number;
  language?: string;
  coverImage?: string;
  sizeBytes?: number;
  songCount?: number;
  localVersion?: number;
  remoteVersion?: number;
  updatedAt?: string;
  updatedBy?: string;
  isInstalled: boolean;
  needsUpdate: boolean;
};

@Injectable()
export class SongsService {
  fileNameSuffix = '.songs.json';
  // assetsPath = path.resolve(__dirname, 'assets', 'complete-jsons', 'songs');////
  assetsPath: string;
  externalAssetsPath: string;
  bookCache: Record<string, ISongBook> = {};
  songCache: Record<string, ISong> = {};

  constructor(private readonly http: HttpService) {
    this.assetsPath = path.resolve(
      process.env?.['assetsPath'] ?? '',
      'complete-jsons',
      'songs'
    );

    const userAssetsRoot = process.env?.['USER_ASSETS_PATH'] ?? '';
    this.externalAssetsPath = userAssetsRoot
      ? path.resolve(userAssetsRoot, 'complete-jsons', 'songs')
      : '';
  }

  private getExistingDirs(): string[] {
    const dirs = [this.externalAssetsPath, this.assetsPath]
      .filter(Boolean)
      .filter((dir, idx, arr) => arr.indexOf(dir) === idx)
      .filter((dir) => fs.existsSync(dir));
    return dirs;
  }

  private findBookFilePath(name: string): string | null {
    const candidate = `${name}${this.fileNameSuffix}`;
    for (const dir of this.getExistingDirs()) {
      const filePath = path.resolve(dir, candidate);
      if (fs.existsSync(filePath)) {
        return filePath;
      }
    }
    return null;
  }

  private clearCache() {
    this.bookCache = {};
    this.songCache = {};
  }

  private getExternalDictionaryPath(fileKey: string): string {
    return path.resolve(this.externalAssetsPath, `${fileKey}${this.fileNameSuffix}`);
  }

  deleteDictionary(fileKey: string): { ok: true; deleted: boolean } {
    if (!fileKey) {
      throw new Error('fileKey is required');
    }

    if (!this.externalAssetsPath) {
      // nothing to delete, but keep API stable
      return { ok: true, deleted: false };
    }

    const target = this.getExternalDictionaryPath(fileKey);
    if (!fs.existsSync(target)) {
      return { ok: true, deleted: false };
    }

    fs.unlinkSync(target);
    this.clearCache();
    return { ok: true, deleted: true };
  }

  clearDictionaries(): { ok: true; deletedCount: number } {
    if (!this.externalAssetsPath) {
      return { ok: true, deletedCount: 0 };
    }

    if (!fs.existsSync(this.externalAssetsPath)) {
      return { ok: true, deletedCount: 0 };
    }

    const files = fs
      .readdirSync(this.externalAssetsPath)
      .filter((f) => f.endsWith(this.fileNameSuffix));

    let deletedCount = 0;
    for (const f of files) {
      try {
        fs.unlinkSync(path.resolve(this.externalAssetsPath, f));
        deletedCount++;
      } catch {
        // ignore and continue
      }
    }

    this.clearCache();
    return { ok: true, deletedCount };
  }

  private normalizeRawToken(authHeader?: string): string | undefined {
    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : authHeader?.trim();
    return rawToken || undefined;
  }

  private normalizeDownloadUrl(url: string, basePath: string): string {
    const trimmed = url.trim();
    if (!trimmed) {
      throw new Error('downloadUrl is empty');
    }

    // Если backend вернул абсолютный URL — используем как есть.
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }

    // Для относительных ссылок вроде "/api/..." приклеиваем path-префикс basePath,
    // чтобы не потерять сегмент типа "/lyricast".
    if (trimmed.startsWith('/')) {
      const normalizedBase = basePath.endsWith('/')
        ? basePath.slice(0, -1)
        : basePath;
      return `${normalizedBase}${trimmed}`;
    }

    // Иначе пробуем собрать через URL, учитывая basePath.
    const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
    try {
      return new URL(trimmed, base).toString();
    } catch {
      return new URL(trimmed.replace(/\s+/g, ''), base).toString();
    }
  }

  private buildRemoteBaseAndHeaders(authHeader?: string): {
    basePath: string;
    headers: Record<string, string>;
  } {
    const rawToken = this.normalizeRawToken(authHeader);

    const envBase = process.env?.['DICTIONARY_API_URL']?.trim();
    const fallbackBase =
      process.env?.['NODE_ENV'] === 'production'
        ? 'https://lyricast-dictionary-api.onrender.com'
        : 'http://localhost:3000';

    const normalizedBase = (envBase || fallbackBase).replace(/\/+$/, '');
    const basePath = normalizedBase.endsWith('/api')
      ? normalizedBase.slice(0, -4) || '/'
      : normalizedBase || '/';

    const headers: Record<string, string> = {};
    if (rawToken) {
      headers['Authorization'] = `Bearer ${rawToken}`;
      headers['X-Auth-Token'] = rawToken;
    }

    return { basePath, headers };
  }

  private createRemoteApi(authHeader?: string): RemoteSongsApi {
    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);
    const rawToken = this.normalizeRawToken(authHeader);

    const cfg = new Configuration({
      basePath,
      accessToken: rawToken ?? '',
      httpClient: this.http,
    });

    const api = new RemoteSongsApi(this.http, cfg);
    if (rawToken) {
      api.defaultHeaders = {
        ...(api.defaultHeaders ?? {}),
        'X-Auth-Token': rawToken,
      };
    }

    return api;
  }

  async createJsonExportJob(
    songBookId: number,
    authHeader?: string
  ): Promise<{ jobId: string }> {
    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);
    const url = `${basePath}/api/songs/song-books/${songBookId}/export-json`;
    const res = await lastValueFrom(
      this.http.post<{ jobId: string }>(url, {}, { headers })
    );
    return res.data;
  }

  async createSqliteExportJob(
    songBookId: number,
    authHeader?: string
  ): Promise<{ jobId: string }> {
    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);
    const url = `${basePath}/api/songs/song-books/${songBookId}/export-sqlite`;
    const res = await lastValueFrom(
      this.http.post<{ jobId: string }>(url, {}, { headers })
    );
    return res.data;
  }

  async getExportJob(
    jobId: string,
    authHeader?: string
  ): Promise<{
    jobId: string;
    format: string;
    status: string;
    progress: number;
    error: string | null;
    downloadUrl: string | null;
  }> {
    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);
    const url = `${basePath}/api/songs/export-jobs/${jobId}`;
    const res = await lastValueFrom(
      this.http.get(url, { headers })
    );
    return res.data;
  }

  async cancelExportJob(jobId: string, authHeader?: string): Promise<{
    ok: boolean;
    status?: string;
  }> {
    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);
    const url = `${basePath}/api/songs/export-jobs/${jobId}/cancel`;
    const res = await lastValueFrom(
      this.http.post(url, {}, { headers })
    );
    return res.data;
  }

  async downloadExportFile(
    jobId: string,
    authHeader?: string
  ): Promise<{ buffer: Buffer; headers: Record<string, string> }> {
    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);
    const url = `${basePath}/api/songs/export-jobs/${jobId}/file`;
    const res = await lastValueFrom(
      this.http.get<ArrayBuffer>(url, {
        headers,
        responseType: 'arraybuffer' as const,
      })
    );

    // HttpService returns AxiosResponse; headers may be string | string[]
    const normalizedHeaders: Record<string, string> = {};
    Object.entries(res.headers ?? {}).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        normalizedHeaders[key] = value.join(', ');
      } else if (typeof value === 'string') {
        normalizedHeaders[key] = value;
      } else if (value != null) {
        normalizedHeaders[key] = String(value);
      }
    });

    return {
      buffer: Buffer.from(res.data),
      headers: normalizedHeaders,
    };
  }

  private async fetchRegistryList(
    authHeader?: string
  ): Promise<RegistryResponseDto> {
    const api = this.createRemoteApi(authHeader);

    const res = await lastValueFrom(api.songsControllerRegistry());
    return res.data;
  }

  private async fetchUpdatesForBooks(
    books: BookVersionItemDto[],
    authHeader?: string
  ): Promise<VersionsCheckResponseDto> {
    const api = this.createRemoteApi(authHeader);

    const payload: VersionsCheckRequestDto = { books };
    const res = await lastValueFrom(
      api.songsControllerCheckVersions({ VersionsCheckRequestDto: payload })
    );

    const data = res.data;

    if (process.env['NODE_ENV'] !== 'production') {
      const updatesArr = Array.isArray(data?.updates) ? data.updates : [];
      const withUrl = updatesArr.filter((u) => typeof u?.downloadUrl === 'string' && u.downloadUrl.trim()).length;
      console.log('[songs] versions.check returned updates', {
        count: updatesArr.length,
        withDownloadUrl: withUrl,
      });
    }

    return data;
  }

  private buildRemoteMetaByKey(items: RegistryItemDto[]) {
    const remoteMetaByKey = new Map<
      string,
      {
        title?: string;
        language?: string;
        coverImage?: string;
        updatedBy?: string;
        updatedAt?: string;
        songCount?: number;
      }
    >();

    for (const item of items) {
      const key = item?.fileKey ?? null;
      if (!key) continue;
      remoteMetaByKey.set(key, {
        title: typeof item.meta?.title === 'string' ? item.meta.title : undefined,
        language: typeof item.meta?.language === 'string' ? item.meta.language : undefined,
        coverImage:
          typeof item.meta?.coverImage === 'string' ? item.meta.coverImage : undefined,
        updatedBy:
          typeof item.meta?.updatedBy === 'string' ? item.meta.updatedBy : undefined,
        updatedAt:
          typeof item.meta?.updatedAt === 'string' ? item.meta.updatedAt : undefined,
        songCount:
          typeof item.meta?.songCount === 'number' ? Number(item.meta.songCount) : undefined,
      });
    }

    return remoteMetaByKey;
  }

  private scanLocalBooks() {
    const localBooksByKey = new Map<string, ISongBook>();
    const localFileKeys = new Set<string>();

    for (const dir of this.getExistingDirs()) {
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.includes(this.fileNameSuffix));
      for (const f of files) {
        const prepared = f.replace(this.fileNameSuffix, '');
        const book = this.readBook(prepared);
        if (!book) continue;
        const key = book.header.bookKey;

        localFileKeys.add(prepared);
        if (key) {
          localFileKeys.add(key);
        }

        if (!localBooksByKey.has(prepared)) {
          localBooksByKey.set(prepared, book);
        }
        if (key && !localBooksByKey.has(key)) {
          localBooksByKey.set(key, book);
        }
      }
    }

    return { localBooksByKey, localFileKeys };
  }

  private toLocalVersionItem(
    fileKey: string,
    localBooksByKey: Map<string, ISongBook>
  ): BookVersionItemDto {
    let local = localBooksByKey.get(fileKey);
    if (!local && fileKey.includes('pesn')) {
      local =
        localBooksByKey.get('pesn_vozrojdeniya') ||
        localBooksByKey.get('pesn_vozrojdeniya_3000');
    }
    const raw = local?.meta?.version;
    const version = raw != null ? Number(raw) : 0;
    return {
      fileKey,
      version: Number.isFinite(version) ? version : 0,
    };
  }

  private buildCards(params: {
    allKeys: string[];
    localBooksByKey: Map<string, ISongBook>;
    remoteVersionByKey: Map<string, number>;
    remoteMetaByKey: Map<
      string,
      {
        title?: string;
        language?: string;
        coverImage?: string;
        updatedBy?: string;
        updatedAt?: string;
        sizeBytes?: number;
        songCount?: number;
      }
    >;
    remoteIdByKey: Map<string, number>;
  }): SongDictionaryCardDto[] {
    const {
      allKeys,
      localBooksByKey,
      remoteVersionByKey,
      remoteMetaByKey,
      remoteIdByKey,
    } = params;

    const cards: SongDictionaryCardDto[] = [];
    for (const fileKey of allKeys) {
      let local = localBooksByKey.get(fileKey);
      if (!local && fileKey.includes('pesn')) {
        local =
          localBooksByKey.get('pesn_vozrojdeniya') ||
          localBooksByKey.get('pesn_vozrojdeniya_3000');
      }
      const localVersionRaw = local?.meta?.version;
      const localVersion = localVersionRaw != null ? Number(localVersionRaw) : undefined;
      const remoteVersion = remoteVersionByKey.get(fileKey);
      const isInstalled = !!local;

      const needsUpdate =
        isInstalled && remoteVersion != null
          ? (Number.isFinite(localVersion as any) ? (localVersion as number) : 0) <
            remoteVersion
          : false;
      const remoteMeta = remoteMetaByKey.get(fileKey);

      let localSizeBytes: number | undefined;
      if (isInstalled && this.externalAssetsPath) {
        try {
          const p = path.resolve(this.externalAssetsPath, `${fileKey}${this.fileNameSuffix}`);
          if (fs.existsSync(p)) {
            localSizeBytes = fs.statSync(p).size;
          }
        } catch {
          // ignore
        }
      }

      const localSongCount = local?.songs ? local.songs.length : undefined;

      const localUpdatedAt =
        typeof (local as any)?.meta?.updatedAt === 'string'
          ? (local as any).meta.updatedAt
          : typeof (local as any)?.meta?.updated_at === 'string'
            ? (local as any).meta.updated_at
            : undefined;
      const localUpdatedBy =
        typeof (local as any)?.meta?.updatedBy === 'string'
          ? (local as any).meta.updatedBy
          : typeof (local as any)?.meta?.updated_by === 'string'
            ? (local as any).meta.updated_by
            : undefined;

      cards.push({
        fileKey,
        title:
          remoteMeta?.title || local?.meta?.title || local?.header?.title || fileKey,
        songBookId: remoteIdByKey.get(fileKey),
        language: remoteMeta?.language || local?.meta?.language,
        coverImage: remoteMeta?.coverImage || local?.meta?.coverImage,
        sizeBytes: remoteMeta?.sizeBytes ?? localSizeBytes,
        songCount: remoteMeta?.songCount ?? localSongCount,
        localVersion: Number.isFinite(localVersion as any)
          ? (localVersion as number)
          : undefined,
        remoteVersion,
        updatedAt: remoteMeta?.updatedAt || localUpdatedAt,
        updatedBy: remoteMeta?.updatedBy || localUpdatedBy,
        isInstalled,
        needsUpdate,
      });
    }

    return cards;
  }

  readBookNames(): ISongBookName[] {
    try {
      const bookFiles = this.getExistingDirs()
        .flatMap((dir) => fs.readdirSync(dir).map((f) => ({ dir, f })))
        .filter(({ f }) => f.includes(this.fileNameSuffix))
        .map(({ f }) => f);

      const names: ISongBookName[] = [];
      const seenKeys = new Set<string>();

      for (const bookName of bookFiles) {
        const preparedBookName = bookName.replace(this.fileNameSuffix, '');
        const book = this.readBook(preparedBookName);
        if (!book || book.header.disabled) {
          continue;
        }
        const key = book.header.bookKey || preparedBookName;
        const normKey = key.replace(/_\d+$/, '').toLowerCase();
        if (seenKeys.has(normKey) || seenKeys.has(preparedBookName)) {
          continue;
        }
        seenKeys.add(normKey);
        seenKeys.add(preparedBookName);

        names.push({
          fileKey: preparedBookName,
          humanName: book.header.title,
          coverImage: book.meta?.coverImage,
          language: book.meta?.language,
        });
      }

      return names.sort((a, b) => {
        return a.humanName.toLowerCase().includes('песнь') ? -1 : 1;
      });
    } catch (error) {
      console.log('ERROR', error);
      return [];
    }
  }

  private normalizeLyricLine(
    rawLine: RawLyricLineInput,
    index: number
  ): LyricLine {
    if (typeof rawLine === 'string') {
      return {
        id: undefined,
        rangeIndex: `${index}-${index}`,
        index,
        globalSongIndex: index,
        text: rawLine,
        search: normalizeForSearch(rawLine),
      };
    }

    const text = rawLine.text ?? '';
    return {
      ...rawLine,
      text,
      search: normalizeForSearch(text),
    };
  }

  private normalizeLyric(rawLyric: RawLyricInput): Lyric {
    const rawLines = Array.isArray(rawLyric.lines) ? rawLyric.lines : [];
    const normalizedLines: LyricLine[] = rawLines.map((line, index) =>
      this.normalizeLyricLine(line, index)
    );
    const lyricSearch = normalizeForSearch(
      normalizedLines.map((line) => line.text).join(' ')
    );

    return {
      ...rawLyric,
      lines: normalizedLines,
      search: lyricSearch,
    };
  }

  private normalizeSong(rawSong: RawSongInput): ISong {
    const rawLyrics = Array.isArray(rawSong.lyrics) ? rawSong.lyrics : [];
    const normalizedLyrics: Lyric[] = rawLyrics.map((lyric) =>
      this.normalizeLyric(lyric)
    );
    const lyricsLines = normalizedLyrics.flatMap((lyric) =>
      lyric.lines.map((line) => line.text)
    );
    const songSearch = buildSongSearchKey({
      number: rawSong.number,
      title: rawSong.title,
      lyricsLines,
    });

    return {
      ...rawSong,
      lyrics: normalizedLyrics,
      search: songSearch,
    };
  }

  readBook(name: string): ISongBook | null {
    if (name in this.bookCache) {
      return this.bookCache[name];
    }

    try {
      const filePath = this.findBookFilePath(name);
      if (!filePath) {
        return null;
      }

      const jsonBook = fs.readFileSync(filePath);
      const rawBook: RawSongBookInput = JSON.parse(jsonBook.toString());

      const book: ISongBook = {
        ...rawBook,
        songs: (rawBook.songs || []).map((song) => this.normalizeSong(song)),
      };

      this.bookCache[name] = book;

      return book;
    } catch (error) {
      console.log('ERROR', error);
      return null;
    }
  }

  async getDictionariesStatus(authHeader?: string): Promise<SongDictionaryCardDto[]> {
    const registry = await this.fetchRegistryList(authHeader);
    const remoteMetaByKey = this.buildRemoteMetaByKey(registry.items ?? []);

    // versions.check возвращает список обновлений/версий на сервере
    const allUpdates = await this.fetchUpdatesForBooks([], authHeader);
    const serverVersionByKey = new Map<string, number>();
    const remoteIdByKey = new Map<string, number>();

    for (const item of Array.isArray(registry.items) ? registry.items : []) {
      if (typeof item?.fileKey === 'string' && typeof item?.id === 'number') {
        remoteIdByKey.set(item.fileKey, item.id);
      }
    }

    for (const upd of Array.isArray(allUpdates.updates) ? allUpdates.updates : []) {
      serverVersionByKey.set(upd.fileKey, Number(upd.version) || 0);
    }

    const { localBooksByKey, localFileKeys } = this.scanLocalBooks();
    const allKeys = new Set<string>([
      ...Array.from(serverVersionByKey.keys()),
      ...Array.from(localFileKeys.values()),
      ...Array.from(remoteMetaByKey.keys()),
    ]);

    const checkPayloadBooks = Array.from(allKeys.values()).map((fileKey) =>
      this.toLocalVersionItem(fileKey, localBooksByKey)
    );

    await this.fetchUpdatesForBooks(checkPayloadBooks, authHeader);

    const cards = this.buildCards({
      allKeys: Array.from(allKeys.values()),
      localBooksByKey,
      remoteVersionByKey: serverVersionByKey,
      remoteMetaByKey,
      remoteIdByKey,
    });

    return cards.sort((a, b) => a.title.localeCompare(b.title));
  }

  async installDictionary(
    fileKey: string,
    authHeader?: string,
    downloadUrl?: string
  ): Promise<void> {
    if (!fileKey) {
      throw new Error('fileKey is required');
    }

    const { basePath, headers } = this.buildRemoteBaseAndHeaders(authHeader);

    let url = downloadUrl;
    if (!url) {
      const local = this.readBook(fileKey);
      const localVersionRaw = local?.meta?.version;
      const localVersion = localVersionRaw != null ? Number(localVersionRaw) : 0;
      //

      const item: BookVersionItemDto = {
        fileKey,
        version: Number.isFinite(localVersion) ? localVersion : 0,
      };
      const updates = await this.fetchUpdatesForBooks([item], authHeader);
      const upd = Array.isArray(updates.updates)
        ? updates.updates.find((u: any) => u?.fileKey === fileKey)
        : undefined;

      const rawUrl: unknown = (upd as any)?.downloadUrl;
      url = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl : undefined;

      if (!url) {
        const allUpdates = await this.fetchUpdatesForBooks([], authHeader);
        const book = Array.isArray(allUpdates.updates)
          ? allUpdates.updates.find((b) => b?.fileKey === fileKey)
          : undefined;
        const rawUrlFromBooks: unknown = (book as VersionsCheckResponseItemDto | undefined)?.downloadUrl;
        if (rawUrlFromBooks) {
          url = typeof rawUrlFromBooks === 'string' && rawUrlFromBooks.trim() ? rawUrlFromBooks : undefined;
        }
      }
    }

    if (!url) {
      throw new Error('downloadUrl is required');
    }

    if (!this.externalAssetsPath) {
      throw new Error('USER_ASSETS_PATH is not configured');
    }

    fs.mkdirSync(this.externalAssetsPath, { recursive: true });

    const normalizedUrl = this.normalizeDownloadUrl(url, basePath);

    let text: string;
    try {
      const rawToken = this.normalizeRawToken(authHeader);
      const res = await axios.get<string>(normalizedUrl, {
        responseType: 'text',
        headers: rawToken
          ? {
              Authorization: `Bearer ${rawToken}`,
              'X-Auth-Token': rawToken,
            }
          : headers,
      });
      text = res.data;
    } catch (e) {
      const err = e as AxiosError;
      const status = err.response?.status;
      const data = err.response?.data;
      const msg =
        typeof data === 'string'
          ? data
          : data
            ? JSON.stringify(data)
            : err.message;
      throw new Error(`Failed download: ${status ?? 'unknown'} ${msg}`);
    }
    const target = path.resolve(this.externalAssetsPath, `${fileKey}${this.fileNameSuffix}`);
    fs.writeFileSync(target, text);

    this.clearCache();
  }

  getBookSongNames(bookName: string): IShortSong[] {
    const book = this.readBook(bookName);
    if (!book) {
      return [];
    }

    return book.songs.map(({ title, number }) => ({
      title,
      number,
      bookName: this.convertBookToShortBook(book),
    }));
  }

  readSong(
    bookName: string,
    songId: number,
    chorusAfterCouplet: boolean
  ): ISong | undefined {
    const book = this.readBook(bookName);
    if (!book) {
      return;
    }

    const keyInCache = `${book.header.bookKey}__${songId}`;

    if (keyInCache in this.songCache) {
      return this.songCache[keyInCache];
    }

    const foundSong = book.songs.find((item) => item.number === songId);
    if (!foundSong) {
      return;
    }

    function updateSong(song: ISong): ISong {
      const cloneSong: ISong = JSON.parse(JSON.stringify(song));

      if (!chorusAfterCouplet) {
        return {
          ...cloneSong,
          lyrics: clearChorus(cloneSong.lyrics),
        };
      }

      // удаляет дублирующиеся куплеты
      function clearChorus(lyrics: Lyric[]) {
        const newLyric: Lyric[] = [];

        lyrics.forEach((lyric) => {
          const foundChorus = newLyric.find(
            (el) => el.type === LyricTypeEnum.CHORUS
          );
          if (foundChorus && lyric.type === LyricTypeEnum.CHORUS) {
            return;
          }
          newLyric.push(lyric);
        });

        return newLyric;
      }

      // добавляет куплеты после припевов
      function insertChorus(lyrics: Lyric[]) {
        const result: Lyric[] = [];
        const chorus = lyrics.find(
          (item) => item.type === LyricTypeEnum.CHORUS
        );
        if (!chorus) return lyrics;

        for (let i = 0; i < lyrics.length; i++) {
          const lyric = lyrics[i];
          const nextLyricIsChorus =
            lyrics[i + 1]?.type === LyricTypeEnum.CHORUS;

          result.push(lyric);

          if (lyric.type === LyricTypeEnum.COUPLET && !nextLyricIsChorus) {
            result.push({
              ...chorus,
              uniqId: lyric.uniqId + (Math.random() * 1000).toFixed(0),
            });
          }
        }

        return result;
      }

      cloneSong.lyrics = insertChorus(song.lyrics);

      return cloneSong;
    }

    const updatedSong = updateSong(foundSong);
    updatedSong.bookName =
      updatedSong.bookName || this.convertBookToShortBook(book);

    this.songCache[keyInCache] = updatedSong;

    return updatedSong;
  }

  private getSongSearchKey(song: ISong): string {
    if (song.search !== undefined) {
      return song.search;
    }

    const lyricsLines = (song.lyrics || []).flatMap((lyric) =>
      (lyric.lines || []).map((line) => line.text)
    );

    return buildSongSearchKey({
      number: song.number,
      title: song.title,
      lyricsLines,
    });
  }

  private getLyricSearchKey(lyric: Lyric): string {
    if (lyric.search !== undefined) {
      return lyric.search;
    }

    return normalizeForSearch(
      (lyric.lines || []).map((line) => line.text).join(' ')
    );
  }

  findSongByText(bookName: string, text: string): ISong[] {
    const book = this.readBook(bookName);
    if (!book) {
      return [];
    }

    const tokens = tokenizeSearchQuery(text);
    if (tokens.length === 0) {
      return [];
    }

    return book.songs.filter((song) =>
      matchesSearchTokens(this.getSongSearchKey(song), tokens)
    );
  }

  convertToShortSong(song: ISong): IShortSong {
    return {
      number: song.number,
      title: song.title,
      bookName: song.bookName,
    };
  }

  convertToSearchSong(song: ISong, query: string): ISongForSearch {
    const tokens = tokenizeSearchQuery(query);
    if (tokens.length === 0) {
      return {
        title: song.title,
        number: song.number,
        bookName: song.bookName,
        inlineContent: '',
      };
    }

    const lyricsWithText = (song.lyrics || []).map((lyric) => ({
      text: (lyric.lines || [])
        .map((line) => line.text)
        .filter((lineText) => lineText.length > 0)
        .join(' '),
      search: this.getLyricSearchKey(lyric),
    }));

    const fullMatchLyrics = lyricsWithText.filter((lyric) =>
      matchesSearchTokens(lyric.search, tokens)
    );

    const matchedLyrics =
      fullMatchLyrics.length > 0
        ? fullMatchLyrics
        : lyricsWithText.filter((lyric) =>
            tokens.some((token) => matchesSearchTokens(lyric.search, [token]))
          );

    const inlineContent = matchedLyrics
      .map((lyric) => lyric.text)
      .filter((text) => text.length > 0)
      .join(' / ');

    return {
      title: song.title,
      number: song.number,
      bookName: song.bookName,
      inlineContent,
    };
  }

  convertBookToShortBook(book: ISongBook): ISongBookName {
    return {
      humanName: book.header.title,
      fileKey: book.header.bookKey,
    };
  }
}
