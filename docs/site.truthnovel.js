/**
 * Extension: Arab Novels (سيد الحقيقة سابقًا — منصة Nexus)
 *
 * Live site (https://arabnovels.com, formerly truthnovel.top) is a
 * multi-novel Next.js platform ("Nexus Novels"). The old domain 301s here
 * and its Arabic slug maps to lord-of-truth; both are translated so stored
 * library entries keep working.
 * This extension reads the server-rendered pages:
 *   novel info / chapter list / chapter text / comments are all embedded
 *   in the HTML (meta tags + RSC flight payload), no login needed.
 * All chapters are served live by the site.
 *
 * Writing (post/vote) on the new site is login-gated server actions, which
 * the sandbox cannot perform: those methods throw an Arabic message telling
 * the reader to participate on the site directly.
 */

// @id site:truthnovel
// @name Arab Novels
// @lang ar
// @version 2.0.13
// @apiVersion 2
// @baseUrl https://arabnovels.com

var _htmlCache = {};
var _CACHE_TTL_MS = 10 * 60 * 1000;
var _CACHE_MAX_ENTRIES = 40;
var _CACHE_MAX_BYTES = 12 * 1024 * 1024;
var _CACHE_BYTES = 0;
var _inflight = {};
var _commentStates = {};
var _COMMENT_STATE_MAX = 8;
var _COMMENT_INCREMENTAL_TTL_MS = 2 * 60 * 1000;
var _COMMENT_PAGE_TTL_MS = 5 * 1000;
var _COMMENT_FALLBACK_HTML_MAX_AGE_MS = 10 * 1000;
var _COMMENT_WALK_MAX_PAGES = 50;

function _evictCache() {
  var keys = Object.keys(_htmlCache);
  while (keys.length > _CACHE_MAX_ENTRIES || _CACHE_BYTES > _CACHE_MAX_BYTES) {
    var oldestKey = null;
    var oldestUsed = Infinity;
    for (var i = 0; i < keys.length; i++) {
      var e = _htmlCache[keys[i]];
      if (!e) continue;
      if (e.used < oldestUsed) { oldestUsed = e.used; oldestKey = keys[i]; }
    }
    if (!oldestKey) return;
    _CACHE_BYTES -= _htmlCache[oldestKey].text.length;
    delete _htmlCache[oldestKey];
    keys = Object.keys(_htmlCache);
  }
}

function _fetchCachedPage(url, ctx) {
  var now = Date.now();
  var hit = _htmlCache[url];
  if (hit && now - hit.ts < _CACHE_TTL_MS) {
    hit.used = now;
    return Promise.resolve({ ok: true, status: hit.status || 200, text: hit.text, headers: hit.headers });
  }
  if (hit) _CACHE_BYTES -= hit.text.length;
  var pending = _inflight[url];
  if (pending) return pending;
  var p = ctx.xFetch(url).then(function (res) {
    delete _inflight[url];
    if (res.ok && typeof res.text === "string") {
      _htmlCache[url] = { text: res.text, ts: now, used: now, headers: res.headers, status: res.status };
      _CACHE_BYTES += res.text.length;
      _evictCache();
    }
    return res;
  }, function (err) {
    delete _inflight[url];
    throw err;
  });
  _inflight[url] = p;
  return p;
}

/** Like _fetchCachedPage, but rejects a cached copy older than maxAgeMs. */
function _fetchRecentPage(url, ctx, maxAgeMs) {
  var now = Date.now();
  var hit = _htmlCache[url];
  if (hit && now - hit.ts <= maxAgeMs) {
    hit.used = now;
    return Promise.resolve({ ok: true, status: hit.status || 200, text: hit.text, headers: hit.headers });
  }
  if (hit) {
    _CACHE_BYTES -= hit.text.length;
    delete _htmlCache[url];
  }
  return _fetchCachedPage(url, ctx);
}

function _commentStateSet(key, state) {
  state.used = Date.now();
  _commentStates[key] = state;
  var keys = Object.keys(_commentStates);
  while (keys.length > _COMMENT_STATE_MAX) {
    var oldestKey = null;
    var oldestUsed = Infinity;
    for (var i = 0; i < keys.length; i++) {
      var e = _commentStates[keys[i]];
      if (!e) continue;
      var used = e.used || 0;
      if (used < oldestUsed) { oldestUsed = used; oldestKey = keys[i]; }
    }
    if (!oldestKey) break;
    delete _commentStates[oldestKey];
    keys = Object.keys(_commentStates);
  }
}

/** Unescape a JS-string-escaped payload (RSC flight data). */
function _unescapeJs(s) {
  return String(s).replace(/\\(u[0-9a-fA-F]{4}|n|t|r|b|f|"|\\|\/)/g, function (m, c) {
    if (c === "n") return "\n";
    if (c === "t") return "\t";
    if (c === "r") return "\r";
    if (c === "b") return "\b";
    if (c === "f") return "\f";
    if (c === "\"") return "\"";
    if (c === "\\") return "\\";
    if (c === "/") return "/";
    return String.fromCharCode(parseInt(c.slice(1), 16));
  });
}

/**
 * Balanced scan from an opening bracket, respecting "..." strings and
 * backslash escapes. Returns the substring INCLUDING the brackets.
 */
function _balanced(src, openIdx, openCh, closeCh) {
  var depth = 0;
  var inStr = false;
  for (var i = openIdx; i < src.length; i++) {
    var c = src[i];
    if (c === '"') {
      var bs = 0;
      for (var j = i - 1; j >= openIdx && src[j] === "\\"; j--) bs++;
      if (bs % 2 === 0) inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (c === openCh) depth++;
    else if (c === closeCh) {
      depth--;
      if (depth === 0) return src.slice(openIdx, i + 1);
    }
  }
  return null;
}

/** Extract the object after `"key":` (raw or JS-escaped marker), unescaped. */
function _extractObject(html, key) {
  var at = html.indexOf('"' + key + '":');
  if (at === -1) at = html.indexOf('\\"' + key + '\\":');
  if (at === -1) return null;
  var open = html.indexOf("{", at);
  if (open === -1) return null;
  var raw = _balanced(html, open, "{", "}");
  if (!raw) return null;
  return raw.indexOf('\"') !== -1 ? _unescapeJs(raw) : raw;
}

/** Extract the array after `"key":` (raw or JS-escaped marker), unescaped. */
function _extractArray(html, key) {
  var at = html.indexOf('"' + key + '":');
  if (at === -1) at = html.indexOf('\\"' + key + '\\":');
  if (at === -1) return null;
  var open = html.indexOf("[", at);
  if (open === -1) return null;
  var raw = _balanced(html, open, "[", "]");
  if (!raw) return null;
  return raw.indexOf('\"') !== -1 ? _unescapeJs(raw) : raw;
}

registerExtension({
  id: "site:truthnovel",
  name: "Arab Novels",
  lang: "ar",
  version: "2.0.11",
  apiVersion: 2,
  baseUrl: "https://arabnovels.com",

  // Login contract for the host (same shape as the kolnovel auth block:
  // the host discovers this after install and wires the login sheet,
  // session storage, and credential injection — the sandbox never sees
  // passwords). Nexus signs in via Better Auth (email + password) and
  // keeps a session cookie the host cookie-jar replays on xFetch.
  auth: {
    kind: "better-auth",
    apiBaseUrl: "https://arabnovels.com",
    loginPath: "/login",
    registerPath: "/register"
  },

  _DEFAULT_SLUG: "lord-of-truth",
  _LEGACY_SLUGS: { "لورد-الحقيقة": "lord-of-truth" },
  _LORD_AUTHOR: "اسلام النجار",
  _coverFallback: "https://arabnovels.com/media/covers/1eb35d9a-cb8d-4d7f-ae0e-51912e07b049.webp",

  _normalizeSlug: function (raw) {
    var s = String(raw || "").trim();
    try { s = decodeURIComponent(s); } catch (e) { /* keep raw slug */ }
    if (this._LEGACY_SLUGS && this._LEGACY_SLUGS[s]) return this._LEGACY_SLUGS[s];
    return s;
  },

  _slugFromUrl: function (url) {
    var m = String(url || "").match(/\/(?:novels|read)\/([^/?#]+)/);
    return m ? this._normalizeSlug(m[1]) : "";
  },

  _resolveSlug: function (slugOrUrl) {
    if (!slugOrUrl) return this._DEFAULT_SLUG;
    var s = String(slugOrUrl);
    if (s.indexOf("/") !== -1) {
      var fromUrl = this._slugFromUrl(s);
      return fromUrl || this._DEFAULT_SLUG;
    }
    return this._normalizeSlug(s) || this._DEFAULT_SLUG;
  },

  _novelUrl: function (slugOrUrl) {
    return this.baseUrl.replace(/\/$/, "") + "/novels/" + this._resolveSlug(slugOrUrl);
  },

  _parsedMemo: null,
  _parsedNovelPage: async function (slugOrUrl, ctx) {
    var url = this._novelUrl(slugOrUrl);
    var res = await _fetchCachedPage(url, ctx);
    if (!res || !res.ok || !res.text) throw new Error("فشل جلب صفحة الرواية");
    if (!this._parsedMemo) this._parsedMemo = {};
    var memo = this._parsedMemo[url];
    if (memo && memo.size === res.text.length) return memo.parsed;
    var parsed = this._parseNovelPage(res.text, this._resolveSlug(slugOrUrl));
    this._parsedMemo[url] = { size: res.text.length, parsed: parsed };
    return parsed;
  },

  _readUrl: function (slug, number) {
    if (number === undefined) { number = slug; slug = this._DEFAULT_SLUG; }
    return this.baseUrl.replace(/\/$/, "") + "/read/" + this._resolveSlug(slug) + "/" + number;
  },

  _absUrl: function (url) {
    if (!url) return "";
    if (url.indexOf("http://") === 0 || url.indexOf("https://") === 0) return url;
    var base = this.baseUrl.replace(/\/$/, "");
    return base + (url.charAt(0) === "/" ? "" : "/") + url;
  },

  _stripTags: function (html) {
    if (!html) return "";
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  },

  _decodeEntities: function (str) {
    if (!str) return '';
    var named = {
      amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
      hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’',
      ldquo: '“', rdquo: '”', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™',
      rlm: '\u200F'
    };
    var res = String(str).replace(/&amp;/gi, '&');
    res = res.replace(/&([a-zA-Z][a-zA-Z0-9]*|#[xX]?[0-9a-fA-F]+);/g, function (m, name) {
      var low = name.toLowerCase();
      var cp = null;
      if (low.charAt(0) === '#') {
        var hex = low.charAt(1) === 'x';
        cp = parseInt(low.substring(hex ? 2 : 1), hex ? 16 : 10);
      } else if (Object.prototype.hasOwnProperty.call(named, low)) {
        cp = named[low].charCodeAt(0);
      } else {
        return m;
      }
      if (!cp || cp < 0 || cp > 0x10FFFF) return m;
      if (cp > 0xFFFF) {
        cp -= 0x10000;
        return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      }
      return String.fromCharCode(cp);
    });
    res = res.replace(/;(\d{2,6})#/g, function (m, digits) {
      var cp = parseInt(digits, 10);
      if (!cp || cp < 0 || cp > 0x10FFFF) return m;
      if (cp > 0xFFFF) {
        cp -= 0x10000;
        return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      }
      return String.fromCharCode(cp);
    });
    return res
      .replace(/;8230#/g, '…')
      .replace(/&#8230;/g, '…')
      .replace(/;8220#/g, '“')
      .replace(/;8221#/g, '”')
      .replace(/;8211#/g, '–')
      .replace(/;8212#/g, '—')
      .replace(/&hellip;/gi, '…');
  },

  _toLatinDigits: function (str) {
    if (!str) return "";
    return String(str)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); })
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "");
  },

  _meta: function (html, prop) {
    var m = html.match(new RegExp('<meta[^>]+property="' + prop + '"[^>]+content="([^"]*)"', 'i'))
      || html.match(new RegExp('<meta[^>]+content="([^"]*)"[^>]+property="' + prop + '"', 'i'))
      || html.match(new RegExp('<meta[^>]+name="' + prop + '"[^>]+content="([^"]*)"', 'i'));
    return m ? m[1] : "";
  },

  /**
   * Novel page -> metadata + live chapter entries.
   * Chapters come from the RSC payload `"chapters":[{number,title,publishedAt}]`.
   */
  _ldAuthor: function (html) {
    var src = String(html || "");
    var m = src.match(/"author"\s*:\s*\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"([^"]+)"/) ||
            src.match(/\\"author\\":\{\\"@type\\":\\"Person\\",\\"name\\":\\"([^"\\]+)\\"/);
    return m ? this._decodeEntities(m[1]).trim() : "";
  },

  _ldGenres: function (html) {
    var self = this;
    var out = [];
    var add = function (v) {
      var val = self._decodeEntities(_unescapeJs(String(v || ""))).trim();
      if (val && out.indexOf(val) === -1) out.push(val);
    };
    var raw = _extractArray(html, "genres");
    if (raw) {
      var nm;
      var reN = /"name"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
      while ((nm = reN.exec(raw)) !== null) add(nm[1]);
      if (!out.length) {
        var sm;
        var reS = /"([^"]+)"/g;
        while ((sm = reS.exec(raw)) !== null) add(sm[1]);
      }
    }
    if (!out.length) {
      var rawOne = _extractArray(html, "genre");
      if (rawOne) {
        var gm;
        var reG = /"([^"]+)"/g;
        while ((gm = reG.exec(rawOne)) !== null) add(gm[1]);
      }
    }
    return out;
  },

  _parseNovelPage: function (html, slug) {
    var self = this;
    var title = self._decodeEntities(self._meta(html, "og:title")).trim();
    if (!title) {
      var tm = html.match(/<title>([\s\S]*?)<\/title>/i);
      title = tm ? self._decodeEntities(self._stripTags(tm[1])).split(/[·—|\-]/)[0].trim() : "لورد الحقيقة";
    }
    var author = this._ldAuthor(html);
    if (!author && slug === this._DEFAULT_SLUG) author = this._LORD_AUTHOR;
    var cover = self._meta(html, "og:image") || "";
    if (cover && cover.charAt(0) === "/") cover = self._absUrl(cover);
    if (!cover) cover = self._coverFallback;
    var summary = self._decodeEntities(self._meta(html, "og:description") || self._meta(html, "description")).trim();
    // Scoped to the header's "الحالة:" label: the old whole-page regex
    // matched chapter titles (verified live: ch.1300 "خطة روبين المتوقفة"
    // flipped an ongoing novel to "متوقفة"). SSR comment nodes may sit
    // between the label and the value.
    var status = "مستمرة";
    var stM = html.match(/الحالة:(?:<!--[\s\S]*?-->|\s)*([^\s<"']+)/);
    if (stM) {
      if (/متوقف/.test(stM[1])) status = "متوقفة";
      else if (/مكتمل/.test(stM[1])) status = "مكتملة";
      else if (/مستمر/.test(stM[1])) status = "مستمرة";
    }
    var readersCount;
    try {
      var pairRe = /<dt[\s\S]*?<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/gi;
      var pm;
      while ((pm = pairRe.exec(html)) !== null) {
        var dtPart = pm[0].slice(0, pm[0].indexOf("</dt>") + 5);
        var label = self._decodeEntities(self._stripTags(dtPart)).trim();
        if (label === "\u0642\u0631\u0627\u0621\u0629" || (label.indexOf("\u0642\u0631\u0627\u0621\u0629") !== -1 && label.indexOf("\u062f\u0642\u064a\u0642\u0629") === -1)) {
          readersCount = self._normCompactCount(pm[1]);
          break;
        }
      }
    } catch (e) { readersCount = undefined; }
    if (!readersCount) {
      var rm = self._toLatinDigits(html).match(/([\d,]+)\s*قراءة/);
      if (rm) readersCount = rm[1].replace(/,/g, "");
    }
    var chapters = [];
    var viewsSum = 0;
    var arr = _extractArray(html, "chapters");
    if (arr) {
      var objRe = /\{([^{}]*)\}/g;
      var om;
      while ((om = objRe.exec(arr)) !== null) {
        var body = om[1];
        var nm = body.match(/"number"\s*:\s*(\d+(?:\.\d+)?)/);
        if (!nm) continue;
        var num = parseFloat(nm[1]);
        var titleM = body.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        var chTitle = titleM ? _unescapeJs(titleM[1]) : "";
        var dateM = body.match(/"publishedAt"\s*:\s*"([^"]*)"/);
        var ts = dateM ? Date.parse(dateM[1]) : NaN;
        var vwM = body.match(/"viewCount"\s*:\s*(\d+)/);
        var vw = vwM ? parseInt(vwM[1], 10) : 0;
        if (!isNaN(vw) && vw > 0) viewsSum += vw;
        chapters.push({ number: num, title: chTitle, publishedAt: isNaN(ts) ? 0 : ts });
      }
    }
    return { title: title, author: author, cover: cover, summary: summary, status: status, readersCount: readersCount, viewsSum: viewsSum, chapters: chapters, genres: self._ldGenres(html) };
  },

  /** Compact Arabic counters ("1.2 ألف", "367") -> plain digits. */
  _normCompactCount: function (raw) {
    var s = this._toLatinDigits(String(raw || "")).replace(/,/g, "");
    var m = s.match(/([\d.]+)\s*(ألف|مليون)/);
    if (m) {
      var v = parseFloat(m[1]);
      if (isNaN(v)) return undefined;
      if (m[2] === "ألف") v *= 1000;
      else v *= 1000000;
      return String(Math.round(v));
    }
    var d = s.match(/\d+/);
    return d ? d[0] : undefined;
  },

  /** Live chapter entry -> ChapterMeta. */
  _liveChapter: function (entry, slug) {
    var num = entry.number || 0;
    var clean = String(entry.title || "").trim();
    var ch = {
      url: this._readUrl(slug, num),
      number: num,
      title: "الفصل " + (num || "") + (clean ? " - " + clean : "")
    };
    if (entry.publishedAt) ch.uploadedAt = entry.publishedAt;
    return ch;
  },


  parseNovelInfo: async function (url, ctx) {
    var slug = this._resolveSlug(url);
    var parsed = null;
    try { parsed = await this._parsedNovelPage(slug, ctx); }
    catch (e) { parsed = null; }
    var isDefault = slug === this._DEFAULT_SLUG;
    var tags = (parsed && parsed.genres && parsed.genres.length) ? parsed.genres : undefined;
    var info = {
      source: this.id,
      url: this._novelUrl(slug),
      title: (parsed && parsed.title) || (isDefault ? "لورد الحقيقة" : slug),
      author: (parsed && parsed.author) || (isDefault ? this._LORD_AUTHOR : "غير معروف"),
      coverUrl: (parsed && parsed.cover) || (isDefault ? this._coverFallback : undefined),
      summary: (parsed && parsed.summary) || (isDefault ? "لورد الحقيقة — رواية عربية على منصة Arab Novels." : undefined),
      status: (parsed && parsed.status) || "مستمرة",
      category: tags ? tags[0] : "روايات",
      tags: tags
    };
    if (parsed && parsed.readersCount) info.readersCount = parsed.readersCount;
    return info;
  },

  getTotalViews: async function (novelUrl, ctx) {
    try {
      var parsed = await this._parsedNovelPage(novelUrl, ctx);
      // Exact sum of the per-chapter viewCounts the page already carries
      // (verified live: it rounds to the displayed "8.5 مليون" stat).
      if (parsed.viewsSum > 0) return { count: parsed.viewsSum };
      var n = parsed.readersCount ? parseInt(parsed.readersCount, 10) : NaN;
      if (!isNaN(n) && n >= 0) return { count: n };
    } catch (e) { /* unavailable */ }
    return { count: 0 };
  },

  parseChapterList: async function (novelUrl, ctx) {
    var slug = this._resolveSlug(novelUrl);
    var out = [];
    var parsed = await this._parsedNovelPage(slug, ctx);
    for (var i = 0; i < parsed.chapters.length; i++) out.push(this._liveChapter(parsed.chapters[i], slug));
    out.sort(function (x, y) { return (x.number || 0) - (y.number || 0); });
    return out;
  },

  /**
   * Incremental refresh: rows are append-only, so the newest
   * `total - knownCount` rows are exactly the unknown ones.
   */
  fetchLatestChapters: async function (novelUrl, knownCount, ctx) {
    var known = parseInt(knownCount, 10);
    if (isNaN(known) || known < 0) known = 0;
    var all = await this.parseChapterList(novelUrl, ctx);
    if (known >= all.length) return [];
    return all.slice(known);
  },

  /** Live #chapter-body inner paragraphs -> text. */
  _liveContent: function (html) {
    var start = html.indexOf('id="chapter-body"');
    if (start === -1) return null;
    start = html.indexOf(">", start);
    if (start === -1) return null;
    start += 1;
    var end = html.length;
    var markers = ['id="comments"', "❖ نهاية الفصل", "<footer"];
    for (var mi = 0; mi < markers.length; mi++) {
      var idx = html.indexOf(markers[mi], start);
      if (idx !== -1 && idx < end) end = idx;
    }
    if (end === html.length) end = Math.min(start + 500000, html.length);
    var block = html.slice(start, end);
    block = block
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
    var paragraphs = [];
    var pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    var pm;
    while ((pm = pRegex.exec(block)) !== null) {
      var text = this._decodeEntities(this._stripTags(pm[1])).trim();
      if (!text) continue;
      text = text.replace(/[ \t\u00A0]{2,}/g, " ");
      text = text.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "").trim();
      if (text) paragraphs.push(text);
    }
    return paragraphs.length ? paragraphs.join("\n\n") : null;
  },


  parseChapterContent: async function (chapterUrl, ctx) {
    var fullUrl = this._absUrl(chapterUrl);
    var res = await ctx.xFetch(fullUrl);
    if (!res.ok) throw new Error("فشل جلب نص الفصل: " + res.status);
    var html = res.text || "";
    var titleM = html.match(/<title>([\s\S]*?)<\/title>/i);
    var titleText = titleM ? titleM[1] : "";
    if (/الفصل غير متاح|٤٠٤|ضاعت بين الرفوف/.test(titleText)) {
      throw new Error("الفصل غير متوفر على الموقع");
    }
    var content = this._liveContent(html);
    if (!content) throw new Error("تعذر استخراج نص الفصل");
    return content;
  },

  /** Flatten the embedded initialPage tree (replies nested under parents). */
  _flattenInitial: function (nodes, chapterUrl, out) {
    for (var i = 0; i < (nodes || []).length; i++) {
      var n = nodes[i];
      if (!n || !n.id) continue;
      var reactions = n.reactions || {};
      var likes = (typeof n.reactionCount === "number") ? n.reactionCount : 0;
      if (typeof n.reactionCount !== "number") {
        for (var k in reactions) likes += reactions[k] || 0;
      }
      var author = (n.author && (n.author.name || n.author.username)) || "—";
      var entry = {
        id: String(n.id),
        parentId: n.parentId ? String(n.parentId) : null,
        author: String(author),
        body: String(n.body || ""),
        createdAt: Date.parse(n.createdAt) || 0,
        likes: likes,
        url: chapterUrl
      };
      // Nexus serves real avatars at /media/avatars/*.webp (null = none).
      // Keyed `authorAvatar` (not `authorAvatarUrl`): that is the raw-extension
      // field the host adapter reads and forwards as the app's authorAvatarUrl.
      var avatar = n.author && (n.author.image || n.author.avatar);
      if (avatar) entry.authorAvatar = this._absUrl(String(avatar));
      // The login handle behind the display name: the profile history page
      // addresses /u/<username>, and the two differ for stylized names.
      if (n.author && n.author.username) entry.authorUsername = String(n.author.username);
      if (n.author && n.author.id) entry.authorId = String(n.author.id);
      if (typeof n.edited === "boolean") entry.isEdited = n.edited;
      if (typeof n.canEdit === "boolean") entry.canEdit = n.canEdit;
      if (typeof n.canDelete === "boolean") entry.canDelete = n.canDelete;
      // Comment attachments arrive inline as {url,width,height} (null when
      // none); the host caps the strip at four, one is all the site sends.
      if (n.image && n.image.url) entry.images = [this._absUrl(String(n.image.url))];
      // Per-viewer reaction state lets the app keep hearts lit across refreshes
      // instead of resetting every liked comment back to unliked.
      if (typeof n.myReaction !== "undefined") entry.myVote = n.myReaction ? 1 : 0;
      else if (typeof n.liked === "boolean") entry.myVote = n.liked ? 1 : 0;
      // Total reply count drives the thread's "view N replies" toggle; the
      // flattened cards alone cannot say whether the thread is complete.
      if (typeof n.replyCount === "number" && n.replyCount > 0) entry.repliesTotal = n.replyCount;
      out.push(entry);
      if (n.replies && n.replies.length) this._flattenInitial(n.replies, chapterUrl, out);
    }
    return out;
  },


  _nxCommentsResult: function (state) {
    var list = [];
    var ids = Object.keys(state.byId);
    for (var i = 0; i < ids.length; i++) list.push(state.byId[ids[i]]);
    list.sort(function (a, b) { return a.createdAt - b.createdAt; });
    var total = state.total;
    if (!total) total = list.length;
    return { count: total, comments: list };
  },

  _nxFullWalkComments: async function (fullUrl, chapterId, listId, ctx) {
    var self = this;
    var byId = Object.create(null);
    var total = 0;
    var hasTotal = false;
    var pages = 0;

    function absorb(pd) {
      pages += 1;
      var flat = self._flattenInitial(pd.comments, fullUrl, []);
      for (var i = 0; i < flat.length; i++) {
        byId[String(flat[i].id)] = flat[i];
      }
      if (typeof pd.total === "number" && pd.total >= 0) {
        total = pd.total;
        hasTotal = true;
      }
    }

    var pr0 = await self._nxCall(fullUrl, listId, {
      chapterId: chapterId, sort: "newest", cursor: 0
    }, ctx, "فشل جلب التعليقات");
    var pd0 = (pr0 && pr0.data) ? pr0.data : null;
    if (!pd0 || !Array.isArray(pd0.comments)) throw new Error("فشل جلب التعليقات");
    absorb(pd0);

    var next = (typeof pd0.nextCursor === "undefined") ? null : pd0.nextCursor;
    var step = (typeof next === "number" && next > 0) ? next : 0;
    if (next !== null && step > 0 && pd0.comments.length === step && hasTotal && total > step) {
      var cursors = [];
      for (var c = step; c < total && cursors.length < _COMMENT_WALK_MAX_PAGES - 1; c += step) {
        cursors.push(c);
      }
      var results = new Array(cursors.length);
      var idx = 0;
      var workers = [];
      var conc = Math.min(5, cursors.length);
      function spawnWorker() {
        return (async function () {
          while (idx < cursors.length) {
            var myIdx = idx++;
            var pr = await self._nxCall(fullUrl, listId, {
              chapterId: chapterId, sort: "newest", cursor: cursors[myIdx]
            }, ctx, "فشل جلب التعليقات");
            var pd = (pr && pr.data) ? pr.data : null;
            if (!pd || !Array.isArray(pd.comments)) throw new Error("فشل جلب التعليقات");
            results[myIdx] = pd;
          }
        })();
      }
      for (var w = 0; w < conc; w++) workers.push(spawnWorker());
      await Promise.all(workers);
      var extraCursor = null;
      for (var r = 0; r < results.length; r++) {
        absorb(results[r]);
      }
      var lastPd = results.length ? results[results.length - 1] : null;
      if (lastPd && typeof lastPd.nextCursor === "number" && lastPd.nextCursor > cursors[cursors.length - 1]) {
        extraCursor = lastPd.nextCursor;
      }
      var extraGuard = pages;
      while (extraCursor !== null && extraGuard++ < _COMMENT_WALK_MAX_PAGES) {
        var prE = await self._nxCall(fullUrl, listId, {
          chapterId: chapterId, sort: "newest", cursor: extraCursor
        }, ctx, "فشل جلب التعليقات");
        var pdE = (prE && prE.data) ? prE.data : null;
        if (!pdE || !Array.isArray(pdE.comments)) throw new Error("فشل جلب التعليقات");
        absorb(pdE);
        extraCursor = (typeof pdE.nextCursor === "undefined") ? null : pdE.nextCursor;
      }
    } else {
      var cursor = next;
      var guard = 1;
      while (cursor !== null && guard++ < _COMMENT_WALK_MAX_PAGES) {
        var prS = await self._nxCall(fullUrl, listId, {
          chapterId: chapterId, sort: "newest", cursor: cursor
        }, ctx, "فشل جلب التعليقات");
        var pdS = (prS && prS.data) ? prS.data : null;
        if (!pdS || !Array.isArray(pdS.comments)) throw new Error("فشل جلب التعليقات");
        absorb(pdS);
        cursor = (typeof pdS.nextCursor === "undefined") ? null : pdS.nextCursor;
      }
    }
    if (!hasTotal) total = Object.keys(byId).length;
    return { byId: byId, total: total, lastFullAt: Date.now(), pages: pages };
  },

  _nxFallbackComments: async function (fullUrl, ctx) {
    var res = await _fetchRecentPage(fullUrl, ctx, _COMMENT_FALLBACK_HTML_MAX_AGE_MS);
    if (!res || !res.ok) throw new Error("فشل جلب تعليقات الفصل: " + (res ? res.status : "network"));
    var html = res.text || "";
    var raw = _extractObject(html, "initialPage");
    if (!raw) return { count: 0, comments: [] };
    var page;
    try { page = JSON.parse(raw); } catch (e) { return { count: 0, comments: [] }; }
    var flat = this._flattenInitial(page.comments, fullUrl, []);
    var total = (typeof page.total === "number" && page.total >= 0) ? page.total : flat.length;
    var seenIds = {};
    var dedup = [];
    for (var i = 0; i < flat.length; i++) {
      var cid = String(flat[i].id);
      if (seenIds[cid]) continue;
      seenIds[cid] = true;
      dedup.push(flat[i]);
    }
    dedup.sort(function (a, b) { return a.createdAt - b.createdAt; });
    if (!total) total = dedup.length;
    return { count: total, comments: dedup };
  },

  getComments: async function (chapterUrl, ctx) {
    var fullUrl = this._absUrl(chapterUrl);
    var key = this._normKey(fullUrl);
    var state = _commentStates[key] || null;
    var res = await _fetchCachedPage(fullUrl, ctx);
    if (!res || !res.ok) throw new Error("فشل جلب تعليقات الفصل: " + (res ? res.status : "network"));
    var html = res.text || "";
    var chapterId = this._nxChapterId(html);
    var ids = null;
    try { ids = await this._nxActionIds(fullUrl, ctx); } catch (e) { ids = null; }
    var canList = !!(chapterId && ids && ids.list);

    if (state) {
      if (!canList) throw new Error("فشل تحديث التعليقات");
      var now = Date.now();
      var pages = (typeof state.pages === "number" && state.pages > 0) ? state.pages : 1;
      var windowMs = Math.min(_COMMENT_INCREMENTAL_TTL_MS, pages * _COMMENT_PAGE_TTL_MS);
      if (now - (state.lastFullAt || 0) < windowMs) {
        var pr = await this._nxCall(fullUrl, ids.list,
          { chapterId: chapterId, sort: "newest", cursor: 0 }, ctx, "فشل جلب التعليقات");
        var pd = (pr && pr.data) ? pr.data : null;
        if (!pd || !Array.isArray(pd.comments)) throw new Error("فشل جلب التعليقات");
        var incoming = this._flattenInitial(pd.comments, fullUrl, []);
        var seenIn = Object.create(null);
        var added = 0;
        var clean = [];
        for (var ii = 0; ii < incoming.length; ii++) {
          var iid = String(incoming[ii].id);
          if (seenIn[iid]) continue;
          seenIn[iid] = true;
          clean.push(incoming[ii]);
          if (!state.byId[iid]) added++;
        }
        var newTotal = (typeof pd.total === "number" && pd.total >= 0) ? pd.total : state.total;
        if (newTotal === state.total + added) {
          for (var mi = 0; mi < clean.length; mi++) state.byId[String(clean[mi].id)] = clean[mi];
          state.total = newTotal;
          state.used = Date.now();
          return this._nxCommentsResult(state);
        }
      }
      var freshState = await this._nxFullWalkComments(fullUrl, chapterId, ids.list, ctx);
      _commentStateSet(key, freshState);
      return this._nxCommentsResult(freshState);
    }

    if (canList) {
      try {
        var firstState = await this._nxFullWalkComments(fullUrl, chapterId, ids.list, ctx);
        _commentStateSet(key, firstState);
        return this._nxCommentsResult(firstState);
      } catch (e) { /* fall back to embedded page below */ }
    }
    return this._nxFallbackComments(fullUrl, ctx);
  },

  getCommentCount: async function (chapterUrl, ctx) {
    var fullUrl = this._absUrl(chapterUrl);
    var res = await _fetchCachedPage(fullUrl, ctx);
    if (!res || !res.ok || !res.text) throw new Error("فشل جلب عدد التعليقات");
    var html = res.text;
    var raw = _extractObject(html, "initialPage");
    if (raw) {
      try {
        var page = JSON.parse(raw);
        if (typeof page.total === "number" && page.total >= 0) return { count: page.total };
      } catch (e) { /* fall through */ }
    }
    return { count: 0 };
  },

  getCommentReplies: async function (chapterUrl, parentId, rootId, ctx) {
    var target = String(rootId || parentId || "");
    // Fast path: the embedded first page already nests every reply under its
    // parent. When the parent's own replyCount covers the loaded cards, this
    // thread is complete and no cursor chain is needed for it.
    try {
      var pageRes = await _fetchCachedPage(this._absUrl(chapterUrl), ctx);
      if (pageRes && pageRes.ok && pageRes.text) {
        var raw = _extractObject(pageRes.text, "initialPage");
        if (raw) {
          var first = JSON.parse(raw);
          var flat = this._flattenInitial(first.comments || [], this._absUrl(chapterUrl), []);
          var want = -1;
          for (var f = 0; f < flat.length; f++) {
            if (String(flat[f].id) === target && typeof flat[f].repliesTotal === "number") {
              want = flat[f].repliesTotal;
              break;
            }
          }
          var have = flat.filter(function (c) { return c.parentId === target; });
          if (want >= 0 && have.length >= want) return { comments: have };
        }
      }
    } catch (e) { /* fall through to the full fetch */ }
    var full = await this.getComments(chapterUrl, ctx);
    return { comments: full.comments.filter(function (c) { return c.parentId === target; }) };
  },

  /**
   * Recent comments of a reader from their public /u/<username> page.
   * Read-only and login-free; the page shows recent items only.
   */
  /**
   * Previous comments of a reader from their public /u/<username> page.
   *
   * Verified live against the Nexus profile page: a header card carries the
   * display name (<h1>), the handle, the join date ("انضم في ...") and the
   * exact total ("145 تعليق"), then a #comments list of 20 `<li class="panel">`
   * cards per page (`?page=N`, pager links are same-profile ?page=N anchors).
   * Each card links its chapter (`/read/<slug>/<num>#comments`, numbers use
   * thousands separators: "الفصل 2,546") and stamps an ISO <time datetime>.
   * The site shows no per-comment likes here, so likes stay unknown (null)
   * and cards render no number rather than a wrong zero.
   */
  getAuthorComments: async function (authorName, page, ctx) {
    var name = (authorName || "").trim();
    if (!name) return { authorName: "", totalComments: 0, totalLikes: null, comments: [], hasMore: false };
    var pageNum = typeof page === "number" && page >= 1 ? Math.floor(page) : 1;
    var base = this.baseUrl.replace(/\/$/, "") + "/u/" + encodeURIComponent(name);
    var profileUrl = pageNum > 1 ? base + "?page=" + pageNum : base;
    var res;
    try { res = await _fetchCachedPage(profileUrl, ctx); }
    catch (e) { return { authorName: name, totalComments: 0, totalLikes: null, comments: [], hasMore: false }; }
    if (!res || !res.ok || !res.text) {
      return { authorName: name, totalComments: 0, totalLikes: null, comments: [], hasMore: false };
    }
    // Fast path: check header presence before stripping comments on the full document.
    var raw = res.text;
    var headerIdx = raw.indexOf("انضم في");
    if (headerIdx === -1) {
      return { authorName: name, totalComments: 0, totalLikes: null, comments: [], hasMore: false };
    }
    var headerSlice = raw.slice(Math.max(0, headerIdx - 4000), Math.min(raw.length, headerIdx + 2000))
      .replace(/<!--[\s\S]*?-->/g, "");
    var display = name;
    var h1 = headerSlice.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1) {
      var dn = this._decodeEntities(this._stripTags(h1[1])).trim();
      if (dn) display = dn;
    }
    var total = 0;
    var tm = this._toLatinDigits(headerSlice).match(/([\d,]+)\s*تعليق/);
    if (tm) total = parseInt(tm[1].replace(/,/g, ""), 10) || 0;
    // Slice to the #comments container so we never run regex over Next.js RSC <script> payloads.
    var cStart = raw.indexOf('id="comments"');
    var cEnd = cStart !== -1 ? raw.indexOf("</main>", cStart) : -1;
    var html = (cStart !== -1
      ? raw.slice(cStart, cEnd !== -1 ? cEnd : raw.length)
      : raw.slice(headerIdx)
    ).replace(/<!--[\s\S]*?-->/g, "");
    var comments = [];
    var liRe = /<li[^>]*class="[^"]*panel[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
    var lm;
    while ((lm = liRe.exec(html)) !== null) {
      var item = lm[1];
      var hrefM = item.match(/href="([^"]+)"/i);
      var link = hrefM ? hrefM[1] : "";
      var chUrl = link ? this._absUrl(link.split("#")[0]) : "";
      var labelM = item.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
      var label = labelM ? this._decodeEntities(this._stripTags(labelM[1])).trim().replace(/\s+/g, " ") : "";
      var bodyM = item.match(/<\/a>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) || item.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      var body = bodyM ? this._decodeEntities(this._stripTags(bodyM[1])).trim() : "";
      if (!body) continue;
      var timeM = item.match(/<time[^>]+datetime="([^"]*)"/i);
      var ts = timeM ? (Date.parse(timeM[1]) || Date.now()) : Date.now();
      comments.push({
        // Stable across pages: the old per-page index collided, so page 2
        // cards were dropped as duplicates of page 1 by the history screen.
        id: chUrl + "#" + ts,
        body: body,
        createdAt: ts,
        chapterTitle: label || "لورد الحقيقة",
        chapterUrl: chUrl
      });
    }
    if (!total) total = comments.length;
    // The pager links are same-profile ?page=N anchors; the highest N is the
    // last page. A single-page profile carries no pager at all.
    var lastPage = pageNum;
    var pgRe = /\/u\/[^"?\s]+\?page=(\d+)/g;
    var pm;
    while ((pm = pgRe.exec(html)) !== null) {
      var pn = parseInt(pm[1], 10);
      if (!isNaN(pn) && pn > lastPage) lastPage = pn;
    }
    return { authorName: display, totalComments: total, totalLikes: null, comments: comments, hasMore: lastPage > pageNum };
  },

  // ---------------------------------------------------------------
  // Authenticated writes via the site's own Next.js Server Actions.
  //
  // Verified live (Oct 2026): POSTing the chapter URL with a `Next-Action`
  // header and a JSON-arg body reaches the action; without a session the
  // site answers {"ok":false,"error":{"code":"UNAUTHENTICATED",...}} and
  // creates nothing. So the channel is proven and login is the only gate:
  // the host must sign in (Better Auth email+password, cookie session
  // replayed by its cookie jar) and hand the user id in as siteUserId,
  // exactly like the kolnovel auth block. Missing id / 401 / UNAUTHENTICATED
  // surface as stable `truthnovel-auth-*` errors the app matches to reopen
  // login. Action ids rotate per site deploy and are re-parsed every time
  // (cached per session), so a redeploy cannot strand a hardcoded id.
  // ---------------------------------------------------------------
  // Action ids are build-level: identical for every chapter until the next
  // site deploy, so one global slot replaces the old per-chapter map (which
  // re-scanned up to ~19 chunks for every newly opened chapter).
  _nxActionCache: null,

  /** create/react/list Server Action ids parsed out of the page chunks. */
  _nxActionIds: async function (readUrl, ctx) {
    var self = this;
    if (self._nxActionCache) return self._nxActionCache;
    var pageRes = await _fetchCachedPage(readUrl, ctx);
    if (!pageRes || !pageRes.ok || !pageRes.text) throw new Error("فشل فتح صفحة الفصل");
    var html = pageRes.text;
    var urls = [];
    var seen = {};
    var chunkRe = /src="(\/_next\/static\/chunks\/[^"]+\.js)"/g;
    var cm;
    while ((cm = chunkRe.exec(html)) !== null) {
      var curl = self._absUrl(cm[1]);
      if (!seen[curl]) { seen[curl] = true; urls.push(curl); }
    }
    // One burst for all chunks instead of a sequential chain; every result
    // lands in the page cache, so discovery costs one burst per session.
    // Verified live (chunk 0lliyoc1bx8la.js): all comment actions ship in a
    // single chunk, so the scan usually stops at the first hit.
    var texts = await Promise.all(urls.map(function (u) {
      return _fetchCachedPage(u, ctx).then(
        function (r) { return (r && r.ok && r.text) ? r.text : ""; },
        function () { return ""; });
    }));
    var found = {};
    var names = [
      "createCommentAction",
      "reactAction",
      "listCommentsAction",
      "uploadCommentImageAction",
      "editCommentAction",
      "deleteCommentAction",
      "discardCommentImageAction",
      "reportCommentAction"
    ];
    for (var t = 0; t < texts.length; t++) {
      var txt = texts[t];
      if (!txt || txt.indexOf("createServerReference") === -1) continue;
      for (var i = 0; i < names.length; i++) {
        if (found[names[i]]) continue;
        var am = txt.match(new RegExp("createServerReference\\)?\\(\"([0-9a-f]{10,})\"[^)]*\"" + names[i] + "\""));
        if (am) found[names[i]] = am[1];
      }
      if (found.createCommentAction && found.reactAction && found.listCommentsAction &&
          found.uploadCommentImageAction && found.editCommentAction &&
          found.deleteCommentAction && found.discardCommentImageAction &&
          found.reportCommentAction) break;
    }
    var ids = {
      create: found.createCommentAction || "",
      react: found.reactAction || "",
      list: found.listCommentsAction || "",
      uploadImage: found.uploadCommentImageAction || "",
      edit: found.editCommentAction || "",
      delete: found.deleteCommentAction || "",
      discardImage: found.discardCommentImageAction || "",
      report: found.reportCommentAction || ""
    };
    self._nxActionCache = ids;
    return ids;
  },

  _normKey: function (url) {
    return String(url || "").split("#")[0].split("?")[0].replace(/\/+$/, "").toLowerCase();
  },

  /** Nexus chapter id (e.g. cmvqsb...) the actions address chapters by. */
  _nxChapterId: function (html) {
    var m = String(html || "").match(/\\"chapterId\\":\\"([^"\\]+)\\"/)
      || String(html || "").match(/"chapterId":"([^"]+)"/);
    return m ? m[1] : "";
  },

  _nxSiteUserId: function (input) {
    var id = input && (input.siteUserId || input.authUserId);
    id = id ? String(id).trim() : "";
    if (!id) throw new Error("truthnovel-auth-required: سجّل الدخول على arabnovels.com للمشاركة");
    return id;
  },

  _nxAuthError: function (res, parsed, label) {
    var code = parsed && parsed.error && parsed.error.code;
    if (code === "UNAUTHENTICATED" || res.status === 401) {
      throw new Error("truthnovel-auth-expired: انتهت الجلسة، سجّل الدخول مجددا");
    }
    var msg = (parsed && parsed.error && parsed.error.message) || (label + ": " + res.status);
    throw new Error(msg);
  },

  _utf8ByteLenAt: function (str, start, byteCount) {
    var bytes = 0;
    var i = start;
    while (i < str.length && bytes < byteCount) {
      var code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes += 1;
        i += 1;
      } else if (code < 0x800) {
        bytes += 2;
        i += 1;
      } else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        var next = str.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          bytes += 4;
          i += 2;
        } else {
          bytes += 3;
          i += 1;
        }
      } else {
        bytes += 3;
        i += 1;
      }
    }
    return i;
  },

  _resolveFlightRefs: function (value, chunks) {
    if (typeof value === "string") {
      if (value.charAt(0) === "$") {
        var ref = value.slice(1);
        if (ref.charAt(0) === "$") return ref;
        if (Object.prototype.hasOwnProperty.call(chunks, ref)) return chunks[ref];
      }
      return value;
    }
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) value[i] = this._resolveFlightRefs(value[i], chunks);
      return value;
    }
    var keys = Object.keys(value);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      value[key] = this._resolveFlightRefs(value[key], chunks);
    }
    return value;
  },

  _parseFlightEnvelope: function (text) {
    var parsed = null;
    var fallback = null;
    var chunks = {};
    var i = 0;
    var len = text.length;
    while (i < len) {
      while (i < len && (text.charAt(i) === "\n" || text.charAt(i) === "\r")) i++;
      if (i >= len) break;
      var colon = text.indexOf(":", i);
      if (colon === -1) break;
      var id = text.slice(i, colon);
      if (!/^[0-9a-zA-Z]+$/.test(id)) {
        var nl = text.indexOf("\n", i);
        i = nl === -1 ? len : nl + 1;
        continue;
      }
      var pos = colon + 1;
      if (text.charAt(pos) === "T") {
        var comma = text.indexOf(",", pos + 1);
        var hex = comma !== -1 ? text.slice(pos + 1, comma) : "";
        if (comma !== -1 && /^[0-9a-fA-F]+$/.test(hex)) {
          var byteLen = parseInt(hex, 16);
          var bodyStart = comma + 1;
          var bodyEnd = this._utf8ByteLenAt(text, bodyStart, byteLen);
          chunks[id] = text.slice(bodyStart, bodyEnd);
          i = bodyEnd;
          continue;
        }
      }
      var lineEnd = text.indexOf("\n", pos);
      var ln = lineEnd === -1 ? text.slice(pos) : text.slice(pos, lineEnd);
      i = lineEnd === -1 ? len : lineEnd + 1;
      if (ln.charAt(0) !== "{" && ln.charAt(0) !== "[") continue;
      try {
        var cand = JSON.parse(ln);
        if (!cand || typeof cand !== "object") continue;
        if (typeof cand.ok !== "undefined" || cand.error || typeof cand.success !== "undefined") {
          if (!parsed) parsed = cand;
        } else if (cand.id || cand.commentId || cand.comment_id) {
          if (!fallback) fallback = cand;
        } else if (!fallback) {
          fallback = cand;
        }
      } catch (e) { /* not JSON */ }
    }
    var result = parsed || fallback;
    if (result && Object.keys(chunks).length) {
      result = this._resolveFlightRefs(result, chunks);
    }
    return result;
  },

  /** One Server Action call; returns the parsed {ok,...} envelope. */
  _nxCall: async function (readUrl, actionId, args, ctx, label) {
    var res = await ctx.xFetch(readUrl, {
      method: "POST",
      headers: { "Next-Action": actionId, "Content-Type": "application/json", "Accept": "text/x-component" },
      body: JSON.stringify([args])
    });
    if (!res) throw new Error(label + ": network");
    var parsed = this._parseFlightEnvelope(res.text || "");
    if (!res.ok && !parsed) this._nxAuthError(res, parsed, label);
    if (!parsed) throw new Error(label + ": " + res.status);
    if (parsed.ok === false || parsed.success === false) this._nxAuthError(res, parsed, label);
    return parsed;
  },

  uploadCommentImage: async function (chapterUrl, input, ctx) {
    this._nxSiteUserId(input);
    var allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
    var mimeType = input && input.mimeType ? String(input.mimeType) : "";
    if (!input || typeof input.base64 !== "string" || !input.base64.trim() || allowed.indexOf(mimeType) === -1) {
      throw new Error("صورة غير صالحة للرفع");
    }
    var extMap = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
    var fileName = (input.fileName && String(input.fileName).trim())
      ? String(input.fileName)
      : ("image." + (extMap[mimeType] || "jpg"));
    if (!fileName) fileName = "image.jpg";
    var fullUrl = this._absUrl(chapterUrl);
    var ids = await this._nxActionIds(fullUrl, ctx);
    if (!ids.uploadImage) throw new Error("تعذر رفع الصور (تحديث الموقع؟)");
    var label = "فشل رفع الصورة";
    var res = await ctx.xFetch(fullUrl, {
      method: "POST",
      headers: { "Next-Action": ids.uploadImage, "Accept": "text/x-component", "Origin": "https://arabnovels.com", "Referer": fullUrl },
      multipart: [{ name: "_1_file", base64: String(input.base64), fileName: fileName, contentType: mimeType }, { name: "0", value: '["$K1"]' }]
    });
    if (!res) throw new Error(label + ": network");
    var parsed = this._parseFlightEnvelope(res.text || "");
    if (!res.ok && !parsed) this._nxAuthError(res, parsed, label);
    if (!parsed) throw new Error(label + ": " + res.status);
    if (parsed.ok === false || parsed.success === false) this._nxAuthError(res, parsed, label);
    var d = (parsed && parsed.data) ? parsed.data : parsed;
    return { ok: true, id: String(d.id), url: d.url ? this._absUrl(d.url) : undefined, width: d.width || null, height: d.height || null };
  },

  _nxBustChapter: function (readUrl) {
    for (var k in _htmlCache) {
      if (this._normKey(k) === this._normKey(readUrl)) {
        _CACHE_BYTES -= _htmlCache[k].text.length;
        delete _htmlCache[k];
      }
    }
    for (var u in _inflight) {
      if (this._normKey(u) === this._normKey(readUrl)) delete _inflight[u];
    }
  },

  _nxDropComments: function (readUrl) {
    var state = _commentStates[this._normKey(readUrl)];
    if (state) state.lastFullAt = 0;
  },

  postComment: async function (chapterUrl, input, ctx) {
    this._nxSiteUserId(input);
    var attIds = (input && Array.isArray(input.attachmentIds)) ? input.attachmentIds.filter(Boolean) : [];
    var imageId = attIds.length ? String(attIds[0]) : null;
    var body = input && input.body ? String(input.body).trim() : "";
    if (!imageId && !body) throw new Error("نص التعليق فارغ");
    if (!imageId && body.length < 2) throw new Error("التعليق قصير جدًا");
    var fullUrl = this._absUrl(chapterUrl);
    var pageRes = await _fetchCachedPage(fullUrl, ctx);
    if (!pageRes || !pageRes.ok || !pageRes.text) throw new Error("فشل فتح صفحة الفصل");
    var chapterId = this._nxChapterId(pageRes.text);
    if (!chapterId) throw new Error("تعذر تحديد الفصل");
    var ids = await this._nxActionIds(fullUrl, ctx);
    if (!ids.create) throw new Error("تعذر تجهيز التعليقات (تحديث الموقع؟)");
    var parentRaw = input && input.parentId ? String(input.parentId).trim() : "";
    var created = await this._nxCall(fullUrl, ids.create, {
      chapterId: chapterId, parentId: parentRaw || null, body: body, isSpoiler: false, imageId: imageId
    }, ctx, "فشل نشر التعليق");
    this._nxDropComments(fullUrl);
    var d = created && created.data ? created.data : created;
    var newId = d && (d.id || d.commentId || d.comment_id);
    var result = { ok: true, id: newId ? String(newId) : undefined };
    var imgUrl = d && ((d.image && d.image.url) || d.imageUrl);
    if (imgUrl) result.images = [this._absUrl(String(imgUrl))];
    return result;
  },

  voteComment: async function (chapterUrl, input, ctx) {
    this._nxSiteUserId(input);
    var cid = input && input.commentId ? String(input.commentId).trim() : "";
    if (!cid) throw new Error("تعذر تحديد التعليق");
    var vote = input && input.vote === -1 ? -1 : 1;
    if (vote === -1) throw new Error("التصويت السلبي غير مدعوم على الموقع الجديد");
    var fullUrl = this._absUrl(chapterUrl);
    var ids = await this._nxActionIds(fullUrl, ctx);
    if (!ids.react) throw new Error("تعذر تجهيز التصويت (تحديث الموقع؟)");
    var out = await this._nxCall(fullUrl, ids.react, { commentId: cid, type: "LIKE" }, ctx, "فشل التصويت");
    var d = out && out.data ? out.data : out;
    var state = _commentStates[this._normKey(fullUrl)];
    var cached = (state && state.byId && state.byId[cid]) ? state.byId[cid] : null;
    var likes = undefined;
    if (d) {
      if (typeof d.likeCount === "number") likes = d.likeCount;
      else if (typeof d.likes === "number") likes = d.likes;
      else if (typeof d.reactionCount === "number") likes = d.reactionCount;
      else if (d.reactions && typeof d.reactions === "object") {
        var sum = 0;
        var hasNum = false;
        for (var rk in d.reactions) {
          if (typeof d.reactions[rk] === "number") { sum += d.reactions[rk]; hasNum = true; }
        }
        if (hasNum) likes = sum;
      }
    }
    var liked = true;
    if (d && typeof d.liked !== "undefined") liked = !!d.liked;
    else if (d && typeof d.myReaction !== "undefined") liked = !!d.myReaction;
    else if (cached && typeof cached.myVote === "number") liked = cached.myVote === 0;
    if (typeof likes !== "number" && cached && typeof cached.likes === "number") {
      likes = Math.max(0, cached.likes + (liked ? 1 : -1));
    }
    if (typeof likes !== "number" || likes < 0) likes = 0;
    if (cached) {
      cached.likes = likes;
      cached.myVote = liked ? 1 : 0;
      state.used = Date.now();
    }
    return { ok: true, likes: likes, liked: liked };
  },

  getCommentVotes: async function (chapterUrl, commentIds, ctx) {
    return { ok: true, counts: {}, images: {} };
  },

  editComment: async function (chapterUrl, input, ctx) {
    this._nxSiteUserId(input);
    var cid = input && input.commentId ? String(input.commentId).trim() : "";
    if (!cid) throw new Error("تعذر تحديد التعليق");
    var body = (input && typeof input.body === "string") ? input.body.trim() : "";
    var removeImage = !!(input && input.removeImage);
    var imageId = (input && input.imageId) ? String(input.imageId).trim() : "";
    if (!body && !imageId) throw new Error("نص التعليق فارغ");
    var fullUrl = this._absUrl(chapterUrl);
    var ids = await this._nxActionIds(fullUrl, ctx);
    if (!ids.edit) throw new Error("تعذر تعديل التعليق (تحديث الموقع؟)");
    if (removeImage && input.discardImageId && ids.discardImage) {
      try {
        await this._nxCall(fullUrl, ids.discardImage, String(input.discardImageId), ctx, "فشل حذف الصورة");
      } catch (e) { /* best-effort discard */ }
    }
    var payload = { commentId: cid, body: body, isSpoiler: false };
    if (imageId) payload.imageId = imageId;
    else if (removeImage) payload.imageId = null;
    var out = await this._nxCall(fullUrl, ids.edit, payload, ctx, "فشل تعديل التعليق");
    var d = out && out.data ? out.data : out;
    var state = _commentStates[this._normKey(fullUrl)];
    var cached = (state && state.byId && state.byId[cid]) ? state.byId[cid] : null;
    var imgUrl = d && ((d.image && d.image.url) || d.imageUrl);
    var nextImages = imgUrl
      ? [this._absUrl(String(imgUrl))]
      : (removeImage ? [] : (cached && Array.isArray(cached.images) ? cached.images : []));
    var nextBody = (d && typeof d.body === "string") ? d.body : body;
    if (cached) {
      cached.body = nextBody;
      cached.isEdited = true;
      cached.images = nextImages;
      state.used = Date.now();
    }
    return { ok: true, id: cid, body: nextBody, isEdited: true, images: nextImages };
  },

  deleteComment: async function (chapterUrl, input, ctx) {
    this._nxSiteUserId(input);
    var cid = input && input.commentId ? String(input.commentId).trim() : "";
    if (!cid) throw new Error("تعذر تحديد التعليق");
    var fullUrl = this._absUrl(chapterUrl);
    var ids = await this._nxActionIds(fullUrl, ctx);
    if (!ids.delete) throw new Error("تعذر حذف التعليق (تحديث الموقع؟)");
    await this._nxCall(fullUrl, ids.delete, cid, ctx, "فشل حذف التعليق");
    var state = _commentStates[this._normKey(fullUrl)];
    if (state && state.byId && state.byId[cid]) {
      delete state.byId[cid];
      if (typeof state.total === "number" && state.total > 0) state.total -= 1;
      state.used = Date.now();
    }
    return { ok: true, id: cid, deleted: true };
  },

  reportComment: async function (chapterUrl, input, ctx) {
    this._nxSiteUserId(input);
    var cid = input && input.commentId ? String(input.commentId).trim() : "";
    if (!cid) throw new Error("تعذر تحديد التعليق");
    var reason = input && input.reason ? String(input.reason).trim().toUpperCase() : "";
    var allowed = ["SPAM", "ABUSE", "HARASSMENT", "SPOILER", "OTHER"];
    if (allowed.indexOf(reason) === -1) throw new Error("اختر سبب البلاغ");
    var details = (input && typeof input.details === "string") ? input.details.trim() : "";
    var fullUrl = this._absUrl(chapterUrl);
    var ids = await this._nxActionIds(fullUrl, ctx);
    if (!ids.report) throw new Error("تعذر إرسال البلاغ (تحديث الموقع؟)");
    var payload = { commentId: cid, reason: reason };
    if (details) payload.details = details;
    await this._nxCall(fullUrl, ids.report, payload, ctx, "فشل إرسال البلاغ");
    return { ok: true, id: cid, reported: true };
  },

  _notifCache: null,
  _notifInflight: null,

  /** Authenticated notifications feed (replies, mentions, reactions) from /api/notifications. */
  getNotifications: async function (ctx) {
    var self = this;
    var now = Date.now();
    if (self._notifCache && (now - self._notifCache.ts) < 30 * 1000) {
      return self._notifCache.data;
    }
    if (self._notifInflight) return self._notifInflight;
    var url = self.baseUrl.replace(/\/$/, "") + "/api/notifications?items=1";
    var p = ctx.xFetch(url, {
      method: "GET",
      headers: { "Accept": "application/json" }
    }).then(function (res) {
      self._notifInflight = null;
      if (!res) throw new Error("فشل تحميل الإشعارات");
      if (res.status === 401) {
        throw new Error("truthnovel-auth-expired: انتهت الجلسة، سجّل الدخول مجددا");
      }
      if (!res.ok || !res.text) {
        throw new Error("فشل تحميل الإشعارات: " + res.status);
      }
      var data;
      try { data = JSON.parse(res.text); }
      catch (e) { throw new Error("تعذر قراءة الإشعارات"); }
      var out = {
        unread: typeof (data && data.unread) === "number" ? data.unread : 0,
        items: Array.isArray(data && data.items) ? data.items : []
      };
      self._notifCache = { ts: Date.now(), data: out };
      return out;
    }, function (err) {
      self._notifInflight = null;
      throw err;
    });
    self._notifInflight = p;
    return p;
  },

  _parseCatalogCards: function (html) {
    var self = this;
    var clean = String(html || "").replace(/<!--[\s\S]*?-->/g, "");
    var cards = [];
    var seen = {};
    var artRe = /<article[^>]*>([\s\S]*?)<\/article>/gi;
    var am;
    while ((am = artRe.exec(clean)) !== null) {
      var block = am[1];
      var hrefM = block.match(/href="\/novels\/([^"/]+)"/);
      if (!hrefM) continue;
      var slug = self._normalizeSlug(hrefM[1]);
      if (!slug || seen[slug]) continue;
      seen[slug] = true;
      var title = "";
      var altM = block.match(/<img[^>]+alt="([^"]*)"/i);
      if (altM) title = self._decodeEntities(altM[1]).replace(/^غلاف رواية\s*/, "").trim();
      if (!title) {
        var hM = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
        if (hM) title = self._decodeEntities(self._stripTags(hM[1])).trim();
      }
      if (!title) title = slug;
      var coverUrl;
      var srcM = block.match(/<img[^>]+srcSet="([^"]+)"/i) || block.match(/<img[^>]+src="([^"]+)"/i);
      if (srcM) {
        var first = srcM[1].split(/\s+/)[0].replace(/&amp;/g, "&");
        var urlParam = first.match(/[?&]url=([^&]+)/);
        if (urlParam) {
          try { first = decodeURIComponent(urlParam[1]); } catch (e) { /* keep raw */ }
        }
        coverUrl = first.indexOf("http") === 0 ? first : self._absUrl(first);
      }
      var author = "غير معروف";
      var auM = block.match(/href="\/u\/[^"]+"[^>]*>([^<]+)<\/a>/);
      if (auM) author = self._decodeEntities(self._stripTags(auM[1])).trim() || author;
      cards.push({
        source: self.id,
        url: self._novelUrl(slug),
        title: title,
        author: author,
        coverUrl: coverUrl,
        category: "روايات",
        status: "مستمرة"
      });
    }
    return cards;
  },

  _fetchCatalog: async function (qs, ctx) {
    var url = this._absUrl("/novels" + (qs || ""));
    var res;
    try {
      res = await _fetchCachedPage(url, ctx);
    } catch (e) {
      return [];
    }
    if (!res || !res.ok || !res.text) return [];
    return this._parseCatalogCards(res.text);
  },

  searchNovels: async function (query, page, ctx) {
    if (page && page > 1) return [];
    var cards = await this._fetchCatalog("", ctx);
    var q = String(query || "").trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(function (c) {
      var hay = (c.title + " " + c.author + " " + c.url).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  },

  getPopularNovels: async function (page, sort, ctx) {
    if (sort && typeof sort.xFetch === "function") { ctx = sort; sort = ""; }
    if (page && page > 1) return [];
    return this._fetchCatalog(sort === "popular" ? "?sort=popular" : "", ctx);
  },

  getSortOptions: async function () {
    return [{ name: "الأكثر شعبية", slug: "popular" }];
  },

  getCategories: async function () {
    return [
      { name: "مستمرة", slug: "ONGOING" },
      { name: "مكتملة", slug: "COMPLETED" }
    ];
  },

  getCategoryNovels: async function (categorySlug, page, sort, ctx) {
    if (sort && typeof sort.xFetch === "function") { ctx = sort; sort = ""; }
    if (page && page > 1) return [];
    var status = String(categorySlug || "").trim().toUpperCase() === "COMPLETED" ? "COMPLETED" : "ONGOING";
    var cards = await this._fetchCatalog("?status=" + status, ctx);
    for (var i = 0; i < cards.length; i++) cards[i].status = status === "COMPLETED" ? "مكتملة" : "مستمرة";
    return cards;
  }
});
