// @id site:rewayat
// @name نادي الروايات
// @lang ar
// @version 1.0.8
// @apiVersion 2
// @baseUrl https://rewayat.club

registerExtension({
  id: 'site:rewayat',
  name: 'نادي الروايات',
  lang: 'ar',
  version: '1.0.8',
  apiVersion: 2,
  baseUrl: 'https://rewayat.club',

  _API: 'https://api.rewayat.club',
  _CORAL: 'https://talk.rewayat.club',
  _CORAL_STREAM_QUERY: '94084eeeed3bd51950064cc8d07b5c40',
  _CORAL_PAGINATION_QUERY: 'fe810f606e292cc9fe27e8975d5dcd9f',
  _GENRES: [
    [1, 'كوميديا'], [2, 'أكشن'], [3, 'دراما'], [4, 'فانتازيا'],
    [5, 'مهارات القتال'], [6, 'مغامرة'], [7, 'رومانسي'], [8, 'خيال علمي'],
    [9, 'الحياة المدرسية'], [10, 'قوى خارقة'], [11, 'سحر'], [12, 'رياضة'],
    [13, 'رعب'], [14, 'حريم']
  ],
  _coralCache: { ttl: 5 * 60 * 1000, cap: 8, map: Object.create(null) },
  _COMMENTS_TTL_MS: 10 * 1000,
  _chapterCache: { ttl: 5 * 60 * 1000, cap: 4, map: Object.create(null) },

  _slugFromUrl: function (url) {
    var m = String(url || '').match(/\/novel\/([^/?#]+)/);
    return m ? m[1] : '';
  },

  _chapterFromUrl: function (url) {
    var m = String(url || '').match(/\/novel\/([^/?#]+)\/(\d+(?:\.\d+)?)/);
    return m ? { slug: m[1], number: parseFloat(m[2]) } : null;
  },

  _novelUrl: function (slug) {
    return this.baseUrl.replace(/\/$/, '') + '/novel/' + slug;
  },

  _chapterUrl: function (slug, number) {
    return this._novelUrl(slug) + '/' + number;
  },

  _decodeEntities: function (str) {
    if (!str) return '';
    var named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', rlm: '' };
    return String(str).replace(/&([a-zA-Z][a-zA-Z0-9]*|#[xX]?[0-9a-fA-F]+);/g, function (m, name) {
      var cp = null;
      if (name.charAt(0) === '#') {
        var hex = name.charAt(1) === 'x' || name.charAt(1) === 'X';
        cp = parseInt(name.substring(hex ? 2 : 1), hex ? 16 : 10);
      } else if (Object.prototype.hasOwnProperty.call(named, name)) {
        return named[name];
      } else {
        return m;
      }
      if (!cp || cp < 0 || cp > 0x10FFFF) return m;
      if (cp > 0xFFFF) {
        cp -= 0x10000;
        return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      }
      return String.fromCharCode(cp);
    }).replace(/&amp;/gi, '&');
  },

  _cleanText: function (html) {
    var t = String(html || '')
      .replace(/<br\b[^>]*>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ');
    t = this._decodeEntities(t);
    var lines = [];
    var parts = t.split('\n');
    for (var i = 0; i < parts.length; i++) {
      var line = parts[i].replace(/\s+/g, ' ').trim();
      if (line) lines.push(line);
    }
    return lines.join('\n');
  },

  _fetchJson: async function (url, ctx, label) {
    var res;
    try {
      res = await ctx.xFetch(url);
    } catch (e) {
      throw new Error((label || 'فشل الاتصال') + ': ' + (e && e.message ? e.message : String(e)));
    }
    if (!res || !res.ok) throw new Error((label || 'فشل الجلب') + ': ' + (res ? res.status : 'network'));
    try {
      return JSON.parse(res.text || '{}');
    } catch (e) {
      throw new Error((label || 'فشل الجلب') + ': استجابة غير صالحة');
    }
  },

  _statusAr: function (raw, complete) {
    var s = String(raw || '');
    if (/مكتمل/.test(s) || complete === true) return 'مكتملة';
    if (/متوقف/.test(s)) return 'متوقفة';
    return 'مستمرة';
  },

  _genreNames: function (row) {
    var out = [];
    var list = (row && row.genre) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].arabic && out.indexOf(list[i].arabic) === -1) out.push(list[i].arabic);
    }
    return out;
  },

  _contributors: function (row) {
    var names = [];
    var list = (row && row.contributors) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].username) names.push(list[i].username);
    }
    return names.length ? names.join(', ') : 'غير معروف';
  },

  _summary: function (row) {
    var tags = this._genreNames(row);
    return {
      source: this.id,
      url: this._novelUrl(row.slug),
      title: row.arabic || row.english || row.slug || '',
      author: this._contributors(row),
      coverUrl: row.poster_url || undefined,
      category: tags.length ? tags[0] : 'روايات مترجمة',
      tags: tags.length ? tags : undefined,
      status: this._statusAr(row.get_novel_status, row.complete)
    };
  },

  _listNovels: async function (params, ctx) {
    var qs = [];
    var keys = Object.keys(params);
    for (var i = 0; i < keys.length; i++) {
      var v = params[keys[i]];
      if (v === undefined || v === null || v === '') continue;
      qs.push(encodeURIComponent(keys[i]) + '=' + encodeURIComponent(v));
    }
    var url = this._API + '/api/novels/' + (qs.length ? '?' + qs.join('&') : '');
    var res;
    try {
      res = await ctx.xFetch(url);
    } catch (e) {
      return [];
    }
    if (!res || !res.ok) return [];
    var data;
    try {
      data = JSON.parse(res.text || '{}');
    } catch (e) {
      return [];
    }
    var rows = data.results || [];
    var out = [];
    for (var r = 0; r < rows.length; r++) out.push(this._summary(rows[r]));
    return out;
  },

  _pageNum: function (page) {
    var n = parseInt(page, 10);
    return isNaN(n) || n < 1 ? 1 : Math.floor(n);
  },

  parseNovelInfo: async function (url, ctx) {
    var slug = this._slugFromUrl(url);
    if (!slug) throw new Error('رابط الرواية غير صالح');
    var listPromise = this._getChapterList(slug, ctx);
    var detail = await this._fetchJson(this._API + '/api/novels/' + encodeURIComponent(slug) + '/', ctx, 'فشل جلب بيانات الرواية');
    var info = this._summary(detail);
    info.url = this._novelUrl(slug);
    info.summary = detail.about || undefined;
    var totalChapters;
    try {
      totalChapters = (await listPromise).length;
    } catch (e) {
      try {
        var page1 = await this._fetchJson(
          this._API + '/api/chapters/' + encodeURIComponent(slug) + '/?ordering=number&page=1&page_size=1', ctx, 'فشل جلب الفصول');
        if (typeof page1.count === 'number') totalChapters = page1.count;
      } catch (e2) { /* count is a nice-to-have */ }
    }
    if (totalChapters !== undefined) info.totalChapters = totalChapters;
    return info;
  },

  _fetchAllRows: async function (slug, ctx) {
    var res;
    try {
      res = await ctx.xFetch(this._API + '/api/chapters/' + encodeURIComponent(slug) + '/all/');
    } catch (e) {
      return null;
    }
    if (!res || !res.ok) return null;
    var data;
    try {
      data = JSON.parse(res.text || 'null');
    } catch (e) {
      return null;
    }
    return Array.isArray(data) ? data : null;
  },

  _fetchPagedRows: async function (slug, ctx) {
    var self = this;
    var fetchPage = function (page) {
      return self._fetchJson(
        self._API + '/api/chapters/' + encodeURIComponent(slug) + '/?ordering=number&page_size=250&page=' + page,
        ctx, 'فشل جلب قائمة الفصول');
    };
    var first = await fetchPage(1);
    var rows = (first.results || []).slice();
    var count = typeof first.count === 'number' ? first.count : NaN;
    if (!isNaN(count) && count > rows.length && rows.length > 0) {
      var totalPages = Math.ceil(count / rows.length);
      var pages = [];
      for (var p = 2; p <= totalPages; p++) pages.push(p);
      for (var b = 0; b < pages.length; b += 16) {
        var datas = await Promise.all(pages.slice(b, b + 16).map(fetchPage));
        for (var d = 0; d < datas.length; d++) rows = rows.concat(datas[d].results || []);
      }
    } else {
      var next = first.next;
      var guard = 0;
      while (next && guard++ < 200) {
        var data = await this._fetchJson(String(next).replace(/^http:\/\//, 'https://'), ctx, 'فشل جلب قائمة الفصول');
        rows = rows.concat(data.results || []);
        next = data.next;
      }
    }
    return rows;
  },

  _toLatinDigits: function (str) {
    return String(str || '')
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); });
  },

  _finalChapterTitle: function (raw, number) {
    var numStr = String(number);
    var t = this._toLatinDigits(raw).trim();
    t = t.replace(/^#+\s*/, '');
    var prefixRe = /^(?:chapter|chap\.?|ch\.?|الفصل(?:\s+رقم)?|فصل)\s*[-:]?\s*(?:\d+(?:\.\d+)?|الحادي(?:ة)?\s+عشر|الثاني(?:ة)?\s+عشر|الثالث(?:ة)?\s+عشر|الرابع(?:ة)?\s+عشر|الخامس(?:ة)?\s+عشر|الحادي(?:ة)?|ال(?:أول(?:ى)?|ثاني(?:ة)?|ثالث(?:ة)?|رابع(?:ة)?|خامس(?:ة)?|سادس(?:ة)?|سابع(?:ة)?|ثامن(?:ة)?|تاسع(?:ة)?|عاشر(?:ة)?|أخير(?:ة)?))\s*(?:[-–—:.]\s*)?/i;
    var guard = 0;
    while (prefixRe.test(t) && guard++ < 2) t = t.replace(prefixRe, '').trim();
    t = t.replace(/^#+\s*/, '').replace(/^\d+(?:\.\d+)?\s*(?:[-–—:.]\s*)/, '').trim();
    t = t.replace(/^[-–—:.،\s]+/, '').trim();
    if (!t || /^\d+(?:\.\d+)?$/.test(t)) return 'الفصل ' + numStr;
    return 'الفصل ' + numStr + ' - ' + t;
  },

  _rowsToChapters: function (slug, rows) {
    var chapters = [];
    for (var i = 0; i < rows.length; i++) {
      var num = parseFloat(rows[i].number);
      if (isNaN(num)) continue;
      var ts = rows[i].date ? Date.parse(rows[i].date) : NaN;
      chapters.push({
        url: this._chapterUrl(slug, String(rows[i].number).trim() || String(num)),
        number: num,
        title: this._finalChapterTitle(rows[i].title, num),
        uploadedAt: isNaN(ts) ? undefined : ts
      });
    }
    chapters.sort(function (a, b) { return a.number - b.number; });
    return chapters;
  },

  _fetchDatesMap: async function (slug, ctx) {
    var map = Object.create(null);
    var collect = function (rows) {
      for (var i = 0; i < (rows || []).length; i++) {
        var num = parseInt(rows[i].number, 10);
        var ts = rows[i].date ? Date.parse(rows[i].date) : NaN;
        if (!isNaN(num) && !isNaN(ts)) map[num] = ts;
      }
    };
    try {
      var self = this;
      var fetchPage = function (page) {
        return self._fetchJson(
          self._API + '/api/chapters/' + encodeURIComponent(slug) + '/?ordering=number&page_size=250&page=' + page,
          ctx, 'فشل جلب تواريخ الفصول');
      };
      var first = await fetchPage(1);
      collect(first.results);
      var count = typeof first.count === 'number' ? first.count : NaN;
      var pageSize = (first.results || []).length || 250;
      if (!isNaN(count) && count > pageSize) {
        var totalPages = Math.min(Math.ceil(count / pageSize), 40);
        var pages = [];
        for (var p = 2; p <= totalPages; p++) pages.push(p);
        for (var b = 0; b < pages.length; b += 16) {
          var settled = await Promise.allSettled(pages.slice(b, b + 16).map(fetchPage));
          for (var s = 0; s < settled.length; s++) {
            if (settled[s].status === 'fulfilled') collect(settled[s].value.results);
          }
        }
      }
    } catch (e) { /* dates are best-effort */ }
    return map;
  },

  _startDatesFetch: function (slug, ctx, entry) {
    if (!entry || entry.datesPromise || entry.datesDone) return;
    var self = this;
    entry.datesPromise = (async function () {
      var map = await self._fetchDatesMap(slug, ctx);
      entry.datesDone = true;
      if (entry.chapters) {
        for (var i = 0; i < entry.chapters.length; i++) {
          var ts = map[entry.chapters[i].number];
          if (ts) entry.chapters[i].uploadedAt = ts;
        }
      }
      return map;
    })();
    entry.datesPromise.catch(function () {});
  },

  _getChapterList: function (slug, ctx) {
    var cache = this._chapterCache;
    var hit = cache.map[slug];
    if (hit && (Date.now() - hit.t) < cache.ttl) {
      if (hit.chapters) return Promise.resolve(hit.chapters);
      if (hit.promise) return hit.promise;
    }
    var self = this;
    var promise = (async function () {
      var rows = await self._fetchAllRows(slug, ctx);
      var fromAll = !!rows;
      if (!rows) rows = await self._fetchPagedRows(slug, ctx);
      var chapters = self._rowsToChapters(slug, rows);
      var entry = cache.map[slug];
      if (entry && entry.promise === promise) {
        entry.chapters = chapters;
        entry.t = Date.now();
        if (fromAll) self._startDatesFetch(slug, ctx, entry);
      }
      return chapters;
    })();
    cache.map[slug] = { t: Date.now(), promise: promise, chapters: null };
    var keys = Object.keys(cache.map);
    if (keys.length > cache.cap) delete cache.map[keys[0]];
    promise.catch(function () {
      if (cache.map[slug] && cache.map[slug].promise === promise) delete cache.map[slug];
    });
    return promise;
  },

  parseChapterList: async function (novelUrl, ctx) {
    var slug = this._slugFromUrl(novelUrl);
    if (!slug) throw new Error('رابط الرواية غير صالح');
    var chapters = await this._getChapterList(slug, ctx);
    return chapters.slice();
  },

  fetchLatestChapters: async function (novelUrl, knownCount, ctx) {
    var all = await this.parseChapterList(novelUrl, ctx);
    var known = parseInt(knownCount, 10);
    if (isNaN(known) || known < 0) known = 0;
    if (known >= all.length) return [];
    return all.slice(known);
  },

  _flattenContent: function (node, out) {
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) this._flattenContent(node[i], out);
    } else if (typeof node === 'string') {
      out.push(node);
    } else if (node !== null && node !== undefined) {
      out.push(String(node));
    }
  },

  _contentParagraphs: function (content) {
    var parts = [];
    this._flattenContent(content, parts);
    var raw = parts.join('');
    var chunks = raw.split(/<p\b[^>]*>/i);
    var out = [];
    for (var i = 0; i < chunks.length; i++) {
      var text = this._cleanText(chunks[i]);
      if (text) out.push(text);
    }
    return out;
  },

  parseChapterContent: async function (chapterUrl, ctx) {
    var m = this._chapterFromUrl(chapterUrl);
    if (!m) throw new Error('رابط الفصل غير صالح');
    var data = await this._fetchJson(
      this._API + '/api/chapters/' + encodeURIComponent(m.slug) + '/' + m.number + '/',
      ctx, 'فشل جلب نص الفصل');
    var paragraphs = this._contentParagraphs(data.content);
    if (!paragraphs.length) throw new Error('تعذر العثور على نص الفصل');
    return paragraphs.join('\n\n');
  },

  searchNovels: async function (query, page, ctx) {
    var q = String(query || '').trim();
    if (!q) return this.getPopularNovels(page, ctx);
    return this._listNovels({ search: q, page: this._pageNum(page) }, ctx);
  },

  _latestUpdatedNovels: async function (page, ctx) {
    var res;
    try {
      res = await ctx.xFetch(this._API + '/api/chapters/weekly/list/?page=' + page);
    } catch (e) {
      return [];
    }
    if (!res || !res.ok) return [];
    var data;
    try {
      data = JSON.parse(res.text || '{}');
    } catch (e) {
      return [];
    }
    var rows = data.results || [];
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var novel = rows[i] && rows[i].novel;
      if (!novel || !novel.slug || seen[novel.slug]) continue;
      seen[novel.slug] = true;
      out.push(this._summary(novel));
    }
    return out;
  },

  _recentlyAddedNovels: async function (page, ctx) {
    var res;
    try {
      res = await ctx.xFetch(this._API + '/api/home/novels/');
    } catch (e) {
      return [];
    }
    if (!res || !res.ok) return [];
    var data;
    try {
      data = JSON.parse(res.text || '{}');
    } catch (e) {
      return [];
    }
    var rows = data.novels_recently_added || [];
    if (!rows.length) return [];
    var start = (page - 1) * rows.length;
    var out = [];
    for (var i = start; i < Math.min(start + rows.length, rows.length); i++) {
      out.push(this._summary(rows[i]));
    }
    return out;
  },

  getPopularNovels: async function (page, sort, ctx) {
    if (sort && typeof sort.xFetch === 'function') { ctx = sort; sort = ''; }
    var pageNum = this._pageNum(page);
    if (sort === 'latest-updated') return this._latestUpdatedNovels(pageNum, ctx);
    if (sort === 'recently-added') return this._recentlyAddedNovels(pageNum, ctx);
    var ordering = (typeof sort === 'string' && sort) ? sort : '-num_chapters';
    return this._listNovels({ ordering: ordering, page: pageNum }, ctx);
  },

  getSortOptions: async function () {
    return [
      { name: 'الأحدث تحديثًا', slug: 'latest-updated' },
      { name: 'الأحدث إضافة', slug: 'recently-added' },
      { name: 'عدد الفصول - من الأعلى للأقل', slug: '-num_chapters' },
      { name: 'عدد الفصول - من الأقل للأعلى', slug: 'num_chapters' },
      { name: 'الاسم - A to Z', slug: 'english' },
      { name: 'الاسم - Z to A', slug: '-english' }
    ];
  },

  getCategories: async function () {
    var out = [];
    for (var i = 0; i < this._GENRES.length; i++) {
      out.push({ name: this._GENRES[i][1], slug: String(this._GENRES[i][0]) });
    }
    return out;
  },

  getCategoryNovels: async function (categorySlug, page, sort, ctx) {
    if (sort && typeof sort.xFetch === 'function') { ctx = sort; sort = ''; }
    var params = { genre: categorySlug, page: this._pageNum(page) };
    if (typeof sort === 'string' && sort) params.ordering = sort;
    return this._listNovels(params, ctx);
  },

  _coralVariables: function (slug, number) {
    return {
      storyID: slug + '-' + number,
      storyURL: this._chapterUrl(slug, number) + '/',
      storyMode: null
    };
  },

  _coralPost: async function (operationName, queryId, variables, ctx) {
    var res;
    try {
      res = await ctx.xFetch(this._CORAL + '/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ operationName: operationName, query: 'PERSISTED_QUERY', id: queryId, variables: variables })
      });
    } catch (e) {
      throw new Error('فشل جلب التعليقات: ' + (e && e.message ? e.message : String(e)));
    }
    if (!res || !res.ok) throw new Error('فشل جلب التعليقات: ' + (res ? res.status : 'network'));
    var payload;
    try {
      payload = JSON.parse(res.text || '{}');
    } catch (e) {
      throw new Error('فشل جلب التعليقات: استجابة غير صالحة');
    }
    if (payload.errors && payload.errors.length) {
      throw new Error('فشل جلب التعليقات: ' + (payload.errors[0].message || payload.errors[0].code || 'خطأ'));
    }
    return payload.data || {};
  },

  getCommentCount: async function (chapterUrl, ctx) {
    var m = this._chapterFromUrl(chapterUrl);
    if (!m) throw new Error('رابط الفصل غير صالح');
    var hit = this._coralCache.map[this._chapterUrl(m.slug, m.number)];
    if (hit && hit.data && (Date.now() - hit.t) < this._coralCache.ttl) return { count: hit.data.count };
    var data = await this._coralPost('StreamQuery', this._CORAL_STREAM_QUERY, this._coralVariables(m.slug, m.number), ctx);
    var total = data.story && data.story.commentCounts ? data.story.commentCounts.totalPublished : NaN;
    return { count: isNaN(total) || total < 0 ? 0 : total };
  },

  _coralComment: function (node, fallbackParentId, chapterUrl) {
    var parentId = null;
    if (node.parent && node.parent.id) parentId = String(node.parent.id);
    else if (Array.isArray(node.ancestorIDs) && node.ancestorIDs.length) parentId = String(node.ancestorIDs[node.ancestorIDs.length - 1]);
    else if (fallbackParentId) parentId = String(fallbackParentId);
    var author = node.author || {};
    var ts = node.createdAt ? Date.parse(node.createdAt) : NaN;
    var likes = node.actionCounts && node.actionCounts.reaction ? node.actionCounts.reaction.total : 0;
    var c = {
      id: String(node.id),
      parentId: parentId,
      author: author.username || 'غير معروف',
      body: this._cleanText(node.body || ''),
      createdAt: isNaN(ts) ? 0 : ts,
      likes: typeof likes === 'number' && likes > 0 ? likes : 0,
      url: chapterUrl
    };
    if (author.avatar) c.authorAvatar = author.avatar;
    if (author.username) c.authorUsername = author.username;
    return c;
  },

  _flattenCoralTree: function (nodes, chapterUrl) {
    var byId = Object.create(null);
    var self = this;
    var register = function (node) {
      if (!node || !node.id) return false;
      var id = String(node.id);
      if (byId[id]) return false;
      byId[id] = node;
      return true;
    };
    var walkTree = function (node) {
      if (!register(node)) return;
      var rel = node.replies && node.replies.edges ? node.replies.edges : [];
      for (var i = 0; i < rel.length; i++) walkTree(rel[i] && rel[i].node ? rel[i].node : rel[i]);
    };
    for (var i = 0; i < nodes.length; i++) walkTree(nodes[i]);
    var scanned = Object.create(null);
    var progress = true;
    while (progress) {
      progress = false;
      var snapshot = Object.keys(byId);
      for (var s = 0; s < snapshot.length; s++) {
        if (scanned[snapshot[s]]) continue;
        scanned[snapshot[s]] = true;
        var holder = byId[snapshot[s]];
        var flat = holder.allChildComments && holder.allChildComments.edges ? holder.allChildComments.edges : [];
        for (var j = 0; j < flat.length; j++) {
          var before = Object.keys(byId).length;
          walkTree(flat[j] && flat[j].node ? flat[j].node : flat[j]);
          if (Object.keys(byId).length > before) progress = true;
        }
      }
    }
    var children = Object.create(null);
    var out = [];
    var ids = Object.keys(byId);
    for (var k = 0; k < ids.length; k++) {
      var node = byId[ids[k]];
      if (node.deleted) continue;
      var c = self._coralComment(node, null, chapterUrl);
      if (c.parentId && !byId[c.parentId]) c.parentId = null;
      if (c.parentId === c.id) c.parentId = null;
      if (c.parentId) {
        if (!children[c.parentId]) children[c.parentId] = [];
        children[c.parentId].push(c);
      }
      out.push(c);
    }
    for (var m = 0; m < out.length; m++) {
      var total = 0;
      var queue = [out[m].id];
      var seen = Object.create(null);
      while (queue.length) {
        var cur = queue.shift();
        var kids = children[cur] || [];
        for (var q = 0; q < kids.length; q++) {
          if (seen[kids[q].id]) continue;
          seen[kids[q].id] = true;
          total++;
          queue.push(kids[q].id);
        }
      }
      if (total > 0) out[m].repliesTotal = total;
    }
    out.sort(function (a, b) { return a.createdAt - b.createdAt; });
    return out;
  },

  _fetchCoralComments: async function (chapterUrl, ctx, maxAgeMs) {
    var m = this._chapterFromUrl(chapterUrl);
    if (!m) throw new Error('رابط الفصل غير صالح');
    var canonical = this._chapterUrl(m.slug, m.number);
    var cache = this._coralCache;
    var key = canonical;
    var ttl = (typeof maxAgeMs === 'number' && maxAgeMs >= 0) ? maxAgeMs : cache.ttl;
    var hit = cache.map[key];
    if (hit && (Date.now() - hit.t) < ttl) return hit.data;

    var vars = this._coralVariables(m.slug, m.number);
    var first = await this._coralPost('AllCommentsTabContainerPaginationQuery', this._CORAL_PAGINATION_QUERY, {
      storyID: vars.storyID, cursor: null, count: 1000,
      flattenReplies: false, orderBy: 'CREATED_AT_DESC',
      ratingFilter: null, refreshStream: false, tag: null
    }, ctx);
    var story = first.story;
    if (!story) return { count: 0, comments: [] };
    var total = story.commentCounts ? story.commentCounts.totalPublished : NaN;
    var conn = story.comments || {};
    var roots = [];
    var edges = conn.edges || [];
    for (var i = 0; i < edges.length; i++) roots.push(edges[i] && edges[i].node ? edges[i].node : edges[i]);

    var guard = 0;
    while (conn.pageInfo && conn.pageInfo.hasNextPage && guard++ < 25) {
      var next = await this._coralPost('AllCommentsTabContainerPaginationQuery', this._CORAL_PAGINATION_QUERY, {
        storyID: vars.storyID, cursor: conn.pageInfo.endCursor, count: 1000,
        flattenReplies: false, orderBy: 'CREATED_AT_DESC',
        ratingFilter: null, refreshStream: false, tag: null
      }, ctx);
      var nconn = next.story ? next.story.comments : null;
      if (!nconn) break;
      var nedges = nconn.edges || [];
      for (var j = 0; j < nedges.length; j++) roots.push(nedges[j] && nedges[j].node ? nedges[j].node : nedges[j]);
      conn = nconn;
    }

    var comments = this._flattenCoralTree(roots, canonical);
    var data = { count: isNaN(total) || total < 0 ? comments.length : total, comments: comments };
    cache.map[key] = { t: Date.now(), data: data };
    var keys = Object.keys(cache.map);
    if (keys.length > cache.cap) delete cache.map[keys[0]];
    return data;
  },

  getComments: async function (chapterUrl, offset, ctx) {
    if (offset && typeof offset === 'object') { ctx = offset; offset = 0; }
    var data = await this._fetchCoralComments(chapterUrl, ctx, this._COMMENTS_TTL_MS);
    return { count: data.count, comments: data.comments, nextOffset: 0, hasMore: false };
  },

  getCommentReplies: async function (chapterUrl, parentId, rootId, ctx) {
    if (rootId && typeof rootId === 'object') { ctx = rootId; rootId = null; }
    var pid = String(parentId || '');
    if (!pid) throw new Error('معرف التعليق مطلوب');
    var data = await this._fetchCoralComments(chapterUrl, ctx);
    var children = Object.create(null);
    for (var i = 0; i < data.comments.length; i++) {
      var c = data.comments[i];
      if (c.parentId) {
        if (!children[c.parentId]) children[c.parentId] = [];
        children[c.parentId].push(c);
      }
    }
    var out = [];
    var seen = Object.create(null);
    var queue = [pid];
    while (queue.length) {
      var cur = queue.shift();
      var kids = children[cur] || [];
      for (var j = 0; j < kids.length; j++) {
        if (seen[kids[j].id]) continue;
        seen[kids[j].id] = true;
        out.push(kids[j]);
        queue.push(kids[j].id);
      }
    }
    out.sort(function (a, b) { return a.createdAt - b.createdAt; });
    return { comments: out };
  },

  postComment: async function () {
    throw new Error('rewayat-auth-required: التعليق يتطلب تسجيل الدخول على موقع نادي الروايات');
  },

  voteComment: async function () {
    throw new Error('rewayat-auth-required: الإعجاب يتطلب تسجيل الدخول على موقع نادي الروايات');
  },

  getCommentVotes: async function () {
    return { ok: true, counts: {}, images: {} };
  }
});
