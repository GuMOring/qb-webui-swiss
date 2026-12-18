/**
 * Local-only Torrent Name Intelligent Parser (src/utils/parseTorrentName.ts)
 * V3.1 Hardened Edition:
 * - Extracts mainTitle, release year, season/range, episode/range, and CJK script dominance cleanly.
 * - Preserves numeric titles (e.g. 2001 A Space Odyssey, 12 Angry Men, Blade Runner 2049, 1917).
 * - Linear O(N) parsing with input length capping (zero catastrophic backtracking / ReDoS).
 * - Zero external network calls, zero AI/TMDB requests, never mutates real torrent names.
 * - Memoized via Map cache with explicit clearTorrentNameCache() for logout privacy cleanup.
 */

export interface ParsedTorrentName {
  /** Full flattened string for aria-label, tooltips, search, and V3 baseline rendering */
  title: string;
  /** Primary display name (without detached year/season/episode) */
  mainTitle: string;
  /** Release year if confidently extracted (e.g. "2014", "2023") */
  year?: string;
  /** Season marker if extracted (e.g. "S02", "S01-S05") */
  season?: string;
  /** Episode or range marker if extracted (e.g. "E14", "E01-E09", "01–28") */
  episode?: string;
  /** True when the primary display title is CJK-dominant (selects CJK typography tokens) */
  isCjkPrimary: boolean;
  raw: string;
  isParsed: boolean;
  confidence: 'high' | 'medium' | 'low';
  kind: 'iso' | 'software' | 'dataset' | 'movie' | 'series' | 'anime' | 'music' | 'archive' | 'other';
}

const CACHE = new Map<string, ParsedTorrentName>();
const MAX_CACHE_SIZE = 15000;
const MAX_PARSE_INPUT_LEN = 1024;

export function clearTorrentNameCache(): void {
  CACHE.clear();
}

const STRIP_EXTENSIONS =
  /\.(iso|tar\.xz|tar\.zst|tar\.gz|tar\.bz2|xml\.bz2|osm\.pbf|parquet|mkv|mp4|avi|flac|zip|7z|rar|zim|img|dmg|deb|rpm|pdf|epub)$/i;

const NOISE_CUTOFF =
  /\b(2160p|1080p|1080i|720p|480p|4K|UHD|BluRay|Blu-Ray|BDRip|BDRemux|REMUX|WEB-DL|WEBRip|HDTV|DVDRip|HEVC|H\.?265|H\.?264|x265|x264|AV1|10bit|Ma10p|Hi10P|HDR10\+?|HDR|DoVi|DV|Dolby\.?Vision|DTS-HD\.?MA|DTS-X|DTS|TrueHD|Atmos|DDP\d\.\d|DD\d\.\d|AAC|FLAC|FLAC24|24bit|96kHz|48kHz|NF|AMZN|MAX|DSNP|ATVP|HMAX|CR|B-Global|MULTi|CHS|CHT|BIG5|GB|Subbed|PROPER|REPACK|INTERNAL|HQ|Complete)\b/i;

const CJK_SCRIPT_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;

function getMaxValidReleaseYear(): number {
  return new Date().getFullYear() + 1;
}

function isValidReleaseYear(yearStr: string): boolean {
  if (!/^\d{4}$/.test(yearStr)) return false;
  const n = Number(yearStr);
  return n >= 1900 && n <= getMaxValidReleaseYear();
}

function hasCjkPrimary(str: string): boolean {
  const cjkCount = (str.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const latinCount = (str.match(/[A-Za-z]/g) || []).length;
  return cjkCount > 0 && cjkCount >= latinCount * 0.4;
}

/** Add crisp typographic space between Chinese characters and trailing sequel numbers (e.g. 流浪地球2 -> 流浪地球 2) */
function formatCjkSpacing(str: string): string {
  return str
    .replace(/([\u4e00-\u9fff])(\d{1,2})(?=$|\s|：|:)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanSeparators(str: string): string {
  return str
    .replace(/[._]+/g, ' ')
    .replace(/\s*-\s*$/g, '')
    .replace(/[\[(【]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strictly O(N) CJK/Japanese/Korean bilingual prefix extraction.
 * Requires at least one CJK/Kana/Hangul character before the Latin translation so
 * pure numeric English titles like "2001.A.Space.Odyssey" or "12.Angry.Men" are NEVER truncated.
 */
function extractCjkBilingualPrefix(rawTitle: string): string | null {
  const firstLatin = rawTitle.search(/[A-Za-z]/);
  if (firstLatin <= 0) return null;
  const prevChar = rawTitle[firstLatin - 1];
  if (prevChar !== '.' && prevChar !== '_' && prevChar !== ' ') return null;
  const prefix = rawTitle.slice(0, firstLatin).replace(/[._\s]+$/g, '').trim();
  if (!prefix || !CJK_SCRIPT_RE.test(prefix)) return null;
  // Preserve decimal versions like "ゴジラ-1.0" while turning dot separators between words into spaces
  const cleaned = prefix
    .replace(/(?<!\d)\.(?!\d)/g, ' ')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length >= 1 ? cleaned : null;
}

function smartTitleCase(str: string): string {
  const KEEP_CASE = new Set([
    'LTS', 'ISO', 'OS', 'BSD', 'LLVM', 'GCC', 'RFC', 'MIT', 'ETH', 'NASA',
    'CERN', 'ESA', 'GNU', 'QEMU', 'KVM', 'VE', 'II', 'III', 'IV', 'HD', 'AI',
    'CPU', 'GPU', 'PT', 'TV',
  ]);
  return str
    .split(' ')
    .map((word) => {
      if (!word) return '';
      const upper = word.toUpperCase();
      if (KEEP_CASE.has(upper)) return upper;
      if (/^S\d{2}(?:-S?\d{2}|E\d{2})?$/i.test(word)) return upper;
      if (/^[a-z]/.test(word) && !/[A-Z]/.test(word.slice(1))) {
        return word[0].toUpperCase() + word.slice(1);
      }
      return word;
    })
    .join(' ');
}

function makeResult(
  raw: string,
  mainTitle: string,
  opts: {
    year?: string;
    season?: string;
    episode?: string;
    isParsed: boolean;
    confidence: 'high' | 'medium' | 'low';
    kind: ParsedTorrentName['kind'];
  },
): ParsedTorrentName {
  const cleanMain =
    opts.isParsed && hasCjkPrimary(mainTitle) ? formatCjkSpacing(mainTitle) : mainTitle;
  const metaPart = [opts.season, opts.episode].filter(Boolean).join('');
  let title = cleanMain;
  if (metaPart) title += ` · ${metaPart}`;
  if (opts.year) title += ` (${opts.year})`;

  return {
    title,
    mainTitle: cleanMain,
    year: opts.year,
    season: opts.season,
    episode: opts.episode,
    isCjkPrimary: hasCjkPrimary(cleanMain),
    raw,
    isParsed: opts.isParsed,
    confidence: opts.confidence,
    kind: opts.kind,
  };
}

/** O(N) anime fansub parser supporting [...], 【...】, double [...][...], and ★...★ banners */
function parseAnimeFansub(raw: string, work: string): ParsedTorrentName | null {
  const groupMatch = work.match(/^(?:\[[^\]\r\n]{1,80}\]|【[^】\r\n]{1,80}】)/);
  if (!groupMatch) return null;

  let rest = work.slice(groupMatch[0].length).trim();
  // Strip optional decorative seasonal banner like ★01月新番★ or ★
  rest = rest.replace(/^(?:★[^★\r\n]{0,30}★|★)\s*/, '').trim();
  if (!rest) return null;

  let baseTitle = '';
  let tail = '';
  let epNum: string | undefined;
  let season: string | undefined;

  // Case A: Bracketed title immediately following subgroup (e.g. [Sub][Title / Alt][01-28][1080p])
  const bracketTitle = rest.match(/^(?:\[([^\]\r\n]+)\]|【([^】\r\n]+)】)/);
  if (bracketTitle) {
    baseTitle = (bracketTitle[1] ?? bracketTitle[2] ?? '').trim();
    tail = rest.slice(bracketTitle[0].length);
  } else {
    // Case B: Plain title up to first bracket/paren or technical noise cutoff
    const noExtRest = rest.replace(STRIP_EXTENSIONS, '');
    const delimIdx = noExtRest.search(/[\[【(]/);
    let titleChunk = delimIdx >= 0 ? noExtRest.slice(0, delimIdx).trim() : noExtRest.trim();
    tail = delimIdx >= 0 ? noExtRest.slice(delimIdx) : '';

    const noisePos = titleChunk.search(NOISE_CUTOFF);
    if (noisePos > 0) {
      tail = `${titleChunk.slice(noisePos)} ${tail}`;
      titleChunk = titleChunk.slice(0, noisePos).trim();
    }

    // Extract trailing " - 14" episode marker
    const trailingEp = titleChunk.match(/^(.*?)\s+[-–]\s+(\d{1,3})$/);
    if (trailingEp && trailingEp[1].trim().length >= 1) {
      titleChunk = trailingEp[1].trim();
      epNum = `E${trailingEp[2].padStart(2, '0')}`;
    }

    // Extract trailing " S04" season marker
    const trailingSeason = titleChunk.match(/^(.*?)\s+(S\d{2}(?:-S?\d{2})?)$/i);
    if (trailingSeason && trailingSeason[1].trim().length >= 1) {
      titleChunk = trailingSeason[1].trim();
      season = trailingSeason[2].toUpperCase();
    }

    baseTitle = titleChunk;
  }

  // Pick primary side if bilingual slash-separated ("葬送的芙莉莲 / Sousou no Frieren")
  if (baseTitle.includes('/')) {
    const firstSide = baseTitle.split('/')[0].trim();
    if (firstSide.length >= 1) baseTitle = firstSide;
  }

  baseTitle = cleanSeparators(baseTitle);
  if (baseTitle.length < 2) return null;

  // Inspect tail brackets for episode range or single episode
  let episode = epNum;
  if (!episode) {
    const rangeMatch = tail.match(/[\[【](\d{2,3})\s*[-–~]\s*(\d{2,3})(?:\s*[^\]]*)?[\]】]/);
    if (rangeMatch) {
      episode = `${rangeMatch[1]}–${rangeMatch[2]}`;
    } else {
      const singleBracketEp = tail.match(/[\[【](\d{1,3})[\]】]/);
      if (singleBracketEp) {
        episode = `E${singleBracketEp[1].padStart(2, '0')}`;
      }
    }
  }

  if (!season) {
    const seasonMatch = tail.match(/\b(S\d{2}(?:-S?\d{2})?)\b/i);
    if (seasonMatch) season = seasonMatch[1].toUpperCase();
  }

  return makeResult(raw, baseTitle, {
    season,
    episode,
    isParsed: true,
    confidence: 'high',
    kind: 'anime',
  });
}

function parseInternal(raw: string): ParsedTorrentName {
  const trimmed = raw.trim();
  if (!trimmed) {
    return makeResult(raw, trimmed, { isParsed: false, confidence: 'low', kind: 'other' });
  }

  const work = trimmed.length > MAX_PARSE_INPUT_LEN ? trimmed.slice(0, MAX_PARSE_INPUT_LEN) : trimmed;

  // 1. Curated Linux Distributions / OS ISOs (preserve version digits inside mainTitle)
  const isoRules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^debian[-_. ](\d+(?:\.\d+){1,2})/i, (m) => `Debian ${m[1]}`],
    [/^ubuntu[-_. ](\d{2}\.\d{2}(?:\.\d+)?)(?:[-_. ]LTS)?[-_. ][^\r\n]*server/i, (m) => `Ubuntu Server ${m[1]}`],
    [/^ubuntu[-_. ](\d{2}\.\d{2}(?:\.\d+)?)(?:[-_. ]LTS)?/i, (m) => `Ubuntu ${m[1]}`],
    [/^archlinux[-_. ]/i, () => 'Arch Linux'],
    [/^FreeBSD[-_. ](\d+\.\d+)/i, (m) => `FreeBSD ${m[1]}`],
    [/^OpenBSD[-_. ](\d+\.\d+)/i, (m) => `OpenBSD ${m[1]}`],
    [/^NetBSD[-_. ](\d+\.\d+)/i, (m) => `NetBSD ${m[1]}`],
    [/^Fedora[-_. ](?:Workstation|Server)?[-_. ]?(\d+)/i, (m) => `Fedora ${m[1]}`],
    [/^NixOS[-_. ](\d{2}\.\d{2})/i, (m) => `NixOS ${m[1]}`],
    [/^Alpine[-_. ]Linux[-_. ](\d+\.\d+)/i, (m) => `Alpine Linux ${m[1]}`],
    [/^RockyLinux[-_. ](\d+\.\d+)/i, (m) => `Rocky Linux ${m[1]}`],
    [/^AlmaLinux[-_. ](\d+\.\d+)/i, (m) => `AlmaLinux ${m[1]}`],
    [/^Kali[-_. ]Linux[-_. ](\d{4}\.\d+)/i, (m) => `Kali Linux ${m[1]}`],
    [/^Linux[-_. ]Mint[-_. ](\d+\.\d+)/i, (m) => `Linux Mint ${m[1]}`],
    [/^Proxmox[-_. ]VE[-_. ](\d+\.\d+)/i, (m) => `Proxmox VE ${m[1]}`],
    [/^openSUSE[-_. ]Tumbleweed/i, () => 'openSUSE Tumbleweed'],
    [/^Gentoo[-_. ]Linux/i, () => 'Gentoo Linux Stage3'],
    [/^Void[-_. ]Linux/i, () => 'Void Linux'],
    [/^CachyOS/i, () => 'CachyOS Desktop'],
  ];
  for (const [re, fmt] of isoRules) {
    const m = work.match(re);
    if (m) return makeResult(raw, fmt(m), { isParsed: true, confidence: 'high', kind: 'iso' });
  }

  // 2. Software / Toolchains
  const blender = work.match(/^blender[-_. ](\d+\.\d+)(?:\.\d+)?/i);
  if (blender) {
    const isLts = /lts|4\.5|4\.2|3\.6/i.test(work);
    return makeResult(raw, `Blender ${blender[1]}${isLts ? ' LTS' : ''}`, {
      isParsed: true,
      confidence: 'high',
      kind: 'software',
    });
  }
  const swRules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^LLVM[-_. ](\d+\.\d+\.\d+)/i, (m) => `LLVM ${m[1]} Toolchain`],
    [/^Rust[-_. ](\d+\.\d+\.\d+)/i, (m) => `Rust ${m[1]} Toolchain`],
    [/^TeX[-_. ]Live[-_. ](\d{4})/i, (m) => `TeX Live ${m[1]}`],
    [/^KiCad[-_. ](\d+\.\d+)/i, (m) => `KiCad ${m[1]}`],
    [/^FreeCAD[-_. ](\d+\.\d+)/i, (m) => `FreeCAD ${m[1]}`],
    [/^OpenWRT[-_. ](\d+\.\d+)/i, (m) => `OpenWrt ${m[1]} SDK`],
    [/^QEMU[-_. ](\d+\.\d+)/i, (m) => `QEMU ${m[1]} KVM`],
  ];
  for (const [re, fmt] of swRules) {
    const m = work.match(re);
    if (m) return makeResult(raw, fmt(m), { isParsed: true, confidence: 'high', kind: 'software' });
  }

  // 3. Well-known Open Datasets & Archives (dynamically preserve real version/year from filename)
  const commonCrawl = work.match(/^CommonCrawl[-_. ](\d{4})/i);
  if (commonCrawl) {
    return makeResult(raw, `Common Crawl ${commonCrawl[1]}`, {
      isParsed: true,
      confidence: 'high',
      kind: 'dataset',
    });
  }
  const wiki = work.match(/^Wiki(?:media|pedia)[-_. ](zh|en)wiki[-_. ](\d{4})/i);
  if (wiki) {
    const lang = wiki[1].toLowerCase() === 'zh' ? '中文维基百科' : 'English Wikipedia';
    return makeResult(raw, `${lang} ${wiki[2]}`, {
      isParsed: true,
      confidence: 'high',
      kind: 'archive',
    });
  }
  const dataRules: [RegExp, (m: RegExpMatchArray) => string, ParsedTorrentName['kind']][] = [
    [/^OpenStreetMap[-_. ]Planet/i, () => 'OpenStreetMap Planet', 'dataset'],
    [/^Kiwix[-_. ]([A-Za-z0-9]+)(?:[-_. ](ZH|EN))?/i, (m) => `Kiwix ${m[1]}${m[2] ? ` (${m[2]})` : ''}`, 'archive'],
    [/^CERN[-_. ]OpenData/i, () => 'CERN OpenData CMS', 'dataset'],
    [/^NASA[-_. ]Earth[-_. ]Observatory/i, () => 'NASA Landsat 9 GeoTIFF', 'dataset'],
    [/^arXiv[-_. ](\d{4}(?:[-_.]\d{2})?)/i, (m) => `arXiv ${m[1].replace(/[_.]/g, '-')}`, 'dataset'],
    [/^ImageNet[-_. ]22K/i, () => 'ImageNet-22K Dataset', 'dataset'],
    [/^Mozilla[-_. ]Common[-_. ]Voice[-_. ](\d+(?:\.\d+)?)/i, (m) => `Mozilla Common Voice ${m[1]}`, 'dataset'],
    [/^Swisstopo|^Swiss[-_. ]Federal[-_. ]Topography/i, () => 'Swisstopo DEM 0.5m', 'dataset'],
  ];
  for (const [re, fmt, kind] of dataRules) {
    const m = work.match(re);
    if (m) return makeResult(raw, fmt(m), { isParsed: true, confidence: 'high', kind });
  }

  // 4. Anime Fansub bracketed format: [...] or 【...】
  const animeParsed = parseAnimeFansub(raw, work);
  if (animeParsed) return animeParsed;

  const noExt = work.replace(STRIP_EXTENSIONS, '');

  // 5. TV Series: Title.S02, Title.S01-S05, Title.S02E05, Title.S01E01-E09
  const seriesMatch = noExt.match(
    /^(.+?)[._\s-]+(S\d{2}(?:-S?\d{2})?)(E\d{2,3}(?:-E?\d{2,3})?)?(?=[._\s-]|$)/i,
  );
  if (seriesMatch) {
    let rawTitle = seriesMatch[1];
    const yearBefore = rawTitle.match(/[._\s-]+((?:19|20)\d{2})$/);
    let validYearBefore: string | undefined;
    if (yearBefore && isValidReleaseYear(yearBefore[1])) {
      validYearBefore = yearBefore[1];
      rawTitle = rawTitle.slice(0, yearBefore.index);
    }
    const afterCode = noExt.slice((seriesMatch.index ?? 0) + seriesMatch[0].length);
    const yearAfter = afterCode.match(/^[._\s-]+((?:19|20)\d{2})(?=[._\s-]|$)/);
    const validYearAfter =
      yearAfter && isValidReleaseYear(yearAfter[1]) ? yearAfter[1] : undefined;
    const year = validYearBefore ?? validYearAfter;

    const season = seriesMatch[2].toUpperCase();
    const episode = seriesMatch[3] ? seriesMatch[3].toUpperCase() : undefined;

    const cjkPrefix = extractCjkBilingualPrefix(rawTitle);
    const cleanTitle = cjkPrefix ?? smartTitleCase(cleanSeparators(rawTitle));
    if (cleanTitle.length >= 2) {
      return makeResult(raw, cleanTitle, {
        year,
        season,
        episode,
        isParsed: true,
        confidence: 'high',
        kind: 'series',
      });
    }
  }

  // 6. Movies with Year: Greedy prefix ensures titles containing years (e.g. Blade Runner 2049 (2017))
  //    keep "2049" inside mainTitle and extract only a valid release year (1900..currentYear+1).
  const movieMatch = noExt.match(/^(.+)[._\s(-]+((?:19|20)\d{2})\)?(?=[._\s-]|$)/);
  if (movieMatch && isValidReleaseYear(movieMatch[2])) {
    const afterYear = noExt.slice((movieMatch.index ?? 0) + movieMatch[0].length);
    const hasNoiseAfter = NOISE_CUTOFF.test(afterYear);
    const isCleanYearAtEnd =
      afterYear.trim() === '' &&
      !/^[^A-Za-z\u4e00-\u9fff]*$/.test(movieMatch[1].trim()) &&
      !/[-_]\d{4}$/.test(movieMatch[1]);
    // Also check "1917 (2019)" where title itself is numeric and year is parenthesized at end
    const isParenthesizedAtEnd =
      afterYear.trim() === '' && /\(\d{4}\)\s*$/.test(noExt);

    if (hasNoiseAfter || isCleanYearAtEnd || isParenthesizedAtEnd) {
      const rawTitle = movieMatch[1];
      const year = movieMatch[2];
      const cjkPrefix = extractCjkBilingualPrefix(rawTitle);
      const cleanTitle = cjkPrefix ?? smartTitleCase(cleanSeparators(rawTitle));
      if (cleanTitle.length >= 2) {
        return makeResult(raw, cleanTitle, {
          year,
          isParsed: true,
          confidence: 'high',
          kind: 'movie',
        });
      }
    }
  }

  // 7. Music Lossless Archives (FLAC / 24bit / 96kHz)
  if (/FLAC|24bit|96kHz|DSD|APE|ALAC/i.test(noExt)) {
    const cut = noExt.split(NOISE_CUTOFF)[0];
    const cleaned = cleanSeparators(cut).replace(/[-–]\s*Complete$/i, '').trim();
    if (cleaned.length >= 4 && cleaned.length < work.length - 4) {
      return makeResult(raw, cleaned, { isParsed: true, confidence: 'medium', kind: 'music' });
    }
  }

  // 8. Generic structured release cleanup (before technical release tokens)
  const noiseIdx = noExt.search(NOISE_CUTOFF);
  if (noiseIdx > 4) {
    const candidate = cleanSeparators(noExt.slice(0, noiseIdx));
    if (candidate.length >= 3 && candidate.length <= 80) {
      return makeResult(raw, candidate, { isParsed: true, confidence: 'medium', kind: 'other' });
    }
  }

  // 9. Dot-separated plain title readability (e.g. "The.Quick.Brown.Fox..." or "2001.A.Space.Odyssey")
  //    Never truncates words and never alters versioned/dashed archives (e.g. Python-3.13.2).
  if (
    !STRIP_EXTENSIONS.test(work) &&
    !/[-_/\\]/.test(work) &&
    /^[A-Za-z0-9]+(?:\.[A-Za-z0-9]+){2,}$/.test(work) &&
    /[A-Za-z]/.test(work)
  ) {
    const spaced = cleanSeparators(work);
    return makeResult(raw, spaced, { isParsed: true, confidence: 'medium', kind: 'other' });
  }

  // Low confidence -> return raw verbatim without truncation or mutation
  return makeResult(raw, trimmed, { isParsed: false, confidence: 'low', kind: 'other' });
}

export function parseTorrentName(raw: string, enabled = true): ParsedTorrentName {
  if (!enabled) {
    return {
      title: raw,
      mainTitle: raw,
      isCjkPrimary: hasCjkPrimary(raw),
      raw,
      isParsed: false,
      confidence: 'low',
      kind: 'other',
    };
  }
  const hit = CACHE.get(raw);
  if (hit) return hit;

  const parsed = parseInternal(raw);
  if (CACHE.size >= MAX_CACHE_SIZE) {
    CACHE.clear();
  }
  CACHE.set(raw, parsed);
  return parsed;
}
