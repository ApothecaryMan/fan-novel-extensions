import { describe, it, expect, beforeAll, vi } from "vitest";
import { loadExtension, ok } from "./helpers.js";

let ext;

const NOVEL_DETAIL = JSON.stringify({
  arabic: "إرث الألم",
  english: "Legacy of Pain",
  about: "طفل صغير يجد نفسه في تدريب جحيمي.",
  poster_url: "https://media.rewayat.club/novel/legacy-of-pain/5ae4.cover.jpg",
  slug: "legacy-of-pain",
  original: false,
  genre: [
    { id: 2, arabic: "أكشن", english: "Action" },
    { id: 6, arabic: "مغامرة", english: "Adventure" },
  ],
  profiles: [],
  contributors: [{ username: "14 Rf", id: 42 }],
  get_novel_status: "متوقفة",
  latest_chapter_date: "2026-10-22T15:57:58.124284+02:00",
});

const NOVELS_PAGE = JSON.stringify({
  count: 2,
  next: null,
  previous: null,
  results: [
    {
      arabic: "إرث الألم",
      english: "Legacy of Pain",
      about: "...",
      poster_url: "https://media.rewayat.club/novel/legacy-of-pain/5ae4.cover.jpg",
      slug: "legacy-of-pain",
      original: false,
      complete: false,
      num_chapters: 71,
      genre: [{ id: 2, arabic: "أكشن", english: "Action" }],
    },
    {
      arabic: "أسطورة السياف",
      english: "Legend Of Swordsman",
      about: "...",
      poster_url: "https://media.rewayat.club/novel/legend-of-swordsman/c.jpg",
      slug: "legend-of-swordsman",
      original: false,
      complete: true,
      num_chapters: 900,
      genre: [{ id: 5, arabic: "مهارات القتال", english: "Martial Arts" }],
    },
  ],
});

const ALL_CHAPTERS = JSON.stringify([
  { number: 1, title: "تدريب؟" },
  { number: 2, title: "# الفصل 2: الاختبار" },
  { number: 72, title: "خبر عاجل" },
]);

const CHAPTERS_P1 = JSON.stringify({
  count: 3,
  next: "https://api.rewayat.club/api/chapters/legacy-of-pain/?ordering=number&page=2",
  previous: null,
  results: [
    { number: 1, title: "تدريب؟", date: "2025-05-21T18:24:30.083721+02:00", uploader: { username: "14 Rf" } },
    { number: 2, title: "# الفصل 2: الاختبار", date: "2025-05-22T18:24:30.083721+02:00", uploader: { username: "14 Rf" } },
  ],
});

const CHAPTERS_P2 = JSON.stringify({
  count: 3,
  next: null,
  previous: "https://api.rewayat.club/api/chapters/legacy-of-pain/?ordering=number&page=1",
  results: [
    { number: 72, title: "خبر عاجل", date: "2026-10-22T15:57:58.124284+02:00", uploader: { username: "14 Rf" } },
  ],
});

const CHAPTER_DETAIL = JSON.stringify({
  id: 292825,
  number: 1,
  title: "تدريب؟",
  date: "2025-05-21T18:24:30.083721+02:00",
  uploader: { username: "14 Rf", id: 42 },
  content: [
    ["<p>\n", "\n<p>\n في إحدى الغابات &amp; السلام.\n", "<p>\n كان صباحًا جميلًا.\n"],
    ["<p>\n", "فقرة أخيرة هنا.\n"],
  ],
  word_count: 10,
});

const COMMENT_NODE_2 = {
  id: "c2",
  seen: false,
  author: { id: "u2", username: "Sheikh", avatar: null, createdAt: "2025-06-30T10:26:31.000Z" },
  deleted: false,
  parent: null,
  body: "<div>واخيرا عادت التعليقات</div>",
  createdAt: "2025-06-30T10:28:56.000Z",
  status: "NONE",
  tags: [],
  actionCounts: { reaction: { total: 0 } },
  viewerActionPresence: null,
  canReply: true,
  replies: { edges: [], pageInfo: { endCursor: null, hasNextPage: false } },
};

const COMMENT_NODE_1 = {
  id: "c1",
  seen: false,
  author: {
    id: "u1",
    username: "Laughing",
    avatar: "https://lh3.googleusercontent.com/a/abc=s96-c",
    createdAt: "2025-07-13T12:06:36.000Z",
  },
  deleted: false,
  parent: null,
  body: "<p>أول تعليق</p>",
  createdAt: "2025-07-13T12:12:24.000Z",
  status: "NONE",
  tags: [],
  actionCounts: { reaction: { total: 3 } },
  viewerActionPresence: null,
  canReply: true,
  allChildComments: {
    edges: [
      {
        node: {
          id: "c1r2",
          author: { id: "u4", username: "Deep", avatar: null, createdAt: "2025-07-13T12:25:00.000Z" },
          deleted: false,
          parent: null,
          ancestorIDs: ["c1", "c1r1"],
          body: "<p>رد عميق من allChildComments</p>",
          createdAt: "2025-07-13T12:25:00.000Z",
          status: "NONE",
          tags: [],
          actionCounts: { reaction: { total: 0 } },
          viewerActionPresence: null,
          canReply: true,
          replies: { edges: [], pageInfo: { endCursor: null, hasNextPage: false } },
        },
      },
    ],
  },
  replies: {
    edges: [
      {
        node: {
          id: "c1r1",
          author: { id: "u3", username: "Reader", avatar: "https://example.com/r.jpg", createdAt: "2025-07-13T12:20:00.000Z" },
          deleted: false,
          parent: { id: "c1" },
          body: "<p>رد على الأول</p>",
          createdAt: "2025-07-13T12:20:00.000Z",
          status: "NONE",
          tags: [],
          actionCounts: { reaction: { total: 1 } },
          viewerActionPresence: null,
          canReply: true,
          replies: { edges: [], pageInfo: { endCursor: null, hasNextPage: false } },
        },
      },
    ],
    pageInfo: { endCursor: null, hasNextPage: false },
  },
};

const CORAL_STREAM = JSON.stringify({
  data: {
    viewer: null,
    story: {
      id: "legacy-of-pain-1",
      url: "https://rewayat.club/novel/legacy-of-pain/1/",
      commentCounts: { totalPublished: 4, tags: { FEATURED: 0, UNANSWERED: 0, REVIEW: 0, QUESTION: 0 } },
    },
    settings: {},
  },
});

function coralPage(edges, endCursor, hasNextPage) {
  return JSON.stringify({
    data: {
      viewer: null,
      story: {
        id: "legacy-of-pain-1",
        commentCounts: { totalPublished: 4, tags: { REVIEW: 0, QUESTION: 0 } },
        comments: { edges, pageInfo: { endCursor, hasNextPage } },
      },
      settings: {},
    },
  });
}

const CORAL_PAGE1 = coralPage(
  [{ node: COMMENT_NODE_1 }, { node: COMMENT_NODE_2 }],
  "2025-06-30T10:28:56.000Z",
  true
);
const CORAL_PAGE2 = coralPage([], "2025-06-30T10:28:56.000Z", false);

const WEEKLY_PAGE = JSON.stringify({
  count: 3,
  next: null,
  previous: null,
  results: [
    {
      number: 10,
      title: "الفصل 10",
      date: "2026-12-09T09:14:41.634448+02:00",
      novel: { arabic: "سلطانة الندم", english: "novel-143-48489", slug: "novel-143-48489", poster_url: "https://media.rewayat.club/novel/x/d526.cover.jpg", original: true },
    },
    {
      number: 9,
      title: "الفصل 9",
      date: "2026-12-09T08:00:00.000000+02:00",
      novel: { arabic: "سلطانة الندم", english: "novel-143-48489", slug: "novel-143-48489", poster_url: "https://media.rewayat.club/novel/x/d526.cover.jpg", original: true },
    },
    {
      number: 3,
      title: "الفصل 3",
      date: "2026-12-08T17:59:19.469079+02:00",
      novel: { arabic: "رواية أخرى", english: "other-novel", slug: "other-novel", poster_url: "https://media.rewayat.club/novel/y/c.jpg", original: false },
    },
  ],
});

const HOME_NOVELS = JSON.stringify({
  novels_recently_added: [
    { arabic: "رواية جديدة", english: "A New Novel", slug: "a-new-novel", poster_url: "https://media.rewayat.club/novel/z/c.jpg", original: true },
  ],
  novels_featured: [],
});

function pagedCtx(totalRows, pageRows, delayMs) {
  const state = { requests: [], inflight: 0, maxInflight: 0 };
  const rows = Array.from({ length: totalRows }, (_, i) => ({
    number: i + 1,
    title: `فصل ${i + 1}`,
    date: "2025-01-01T00:00:00.000000+02:00",
    uploader: { username: "u" },
  }));
  state.log = () => {};
  state.xFetch = async (url) => {
    if (String(url).includes("/all/")) return { ok: false, status: 404, text: "" };
    state.requests.push(url);
    state.inflight++;
    state.maxInflight = Math.max(state.maxInflight, state.inflight);
    await new Promise((r) => setTimeout(r, delayMs));
    state.inflight--;
    const m = String(url).match(/[?&]page=(\d+)/);
    const page = m ? parseInt(m[1], 10) : 1;
    const slice = rows.slice((page - 1) * pageRows, page * pageRows);
    return ok(JSON.stringify({
      count: totalRows,
      next: page * pageRows < totalRows ? "next" : null,
      previous: null,
      results: slice,
    }));
  };
  return state;
}

function apiCtx(extra = {}) {
  const seen = [];
  return {
    seen,
    log: () => {},
    xFetch: async (urlOrOpts, init) => {
      const url = typeof urlOrOpts === "string" ? urlOrOpts : urlOrOpts.url;
      seen.push({ url, init });
      if (url.includes("talk.rewayat.club/api/graphql")) {
        const body = JSON.parse((init && init.body) || "{}");
        if (body.operationName === "StreamQuery") return ok(CORAL_STREAM);
        if (body.operationName === "AllCommentsTabContainerPaginationQuery") {
          return ok(body.variables && body.variables.cursor ? CORAL_PAGE2 : CORAL_PAGE1);
        }
        return ok(JSON.stringify({ errors: [{ message: "unknown op" }] }));
      }
      if (url.includes("/api/chapters/weekly/list/")) return ok(WEEKLY_PAGE);
      if (url.includes("/api/home/novels/")) return ok(HOME_NOVELS);
      if (url.includes("/api/chapters/legacy-of-pain/all/")) return ok(ALL_CHAPTERS);
      if (url.includes("/api/chapters/legacy-of-pain/1/")) return ok(CHAPTER_DETAIL);
      if (url.includes("/api/chapters/legacy-of-pain/")) {
        return ok(url.includes("page=2") ? CHAPTERS_P2 : CHAPTERS_P1);
      }
      if (url.includes("/api/novels/legacy-of-pain")) return ok(NOVEL_DETAIL);
      if (url.includes("/api/novels/")) return ok(NOVELS_PAGE);
      if (url.includes("api.rewayat.club")) return ok(NOVELS_PAGE);
      if (extra[url]) return extra[url];
      return { ok: false, status: 404, text: "" };
    },
  };
}

const NOVEL_URL = "https://rewayat.club/novel/legacy-of-pain";
const CHAPTER_URL = "https://rewayat.club/novel/legacy-of-pain/1";

beforeAll(() => {
  ext = loadExtension("site.rewayat.js");
});

describe("site:rewayat extension", () => {
  it("has valid metadata", () => {
    expect(ext.id).toBe("site:rewayat");
    expect(ext.name).toBe("نادي الروايات");
    expect(ext.lang).toBe("ar");
    expect(ext.version).toBe("1.0.8");
    expect(ext.apiVersion).toBe(2);
    expect(ext.baseUrl).toBe("https://rewayat.club");
  });

  it("parses novel info from the API detail endpoint", async () => {
    const ctx = apiCtx();
    const info = await ext.parseNovelInfo(NOVEL_URL, ctx);
    expect(info.source).toBe("site:rewayat");
    expect(info.url).toBe(NOVEL_URL);
    expect(info.title).toBe("إرث الألم");
    expect(info.author).toBe("14 Rf");
    expect(info.coverUrl).toContain("media.rewayat.club");
    expect(info.summary).toContain("تدريب جحيمي");
    expect(info.status).toBe("متوقفة");
    expect(info.tags).toEqual(["أكشن", "مغامرة"]);
    expect(info.category).toBe("أكشن");
    expect(info.totalChapters).toBe(3);
    expect(ctx.seen.some((s) => s.url.includes("/api/chapters/legacy-of-pain/all/"))).toBe(true);
  });

  it("parseChapterList uses the light all endpoint and cleans titles", async () => {
    const fresh = loadExtension("site.rewayat.js");
    const ctx = apiCtx();
    const chapters = await fresh.parseChapterList(NOVEL_URL, ctx);
    expect(chapters.map((c) => c.number)).toEqual([1, 2, 72]);
    expect(chapters[0].url).toBe(CHAPTER_URL);
    expect(chapters[0].title).toBe("الفصل 1 - تدريب؟");
    expect(chapters[1].title).toBe("الفصل 2 - الاختبار");
    expect(ctx.seen[0].url).toContain("/api/chapters/legacy-of-pain/all/");
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    const again = await fresh.parseChapterList(NOVEL_URL, ctx);
    expect(again[0].uploadedAt).toBe(Date.parse("2025-05-21T18:24:30.083721+02:00"));
  });

  it("normalizes chapter titles across naming styles", async () => {
    const fresh = loadExtension("site.rewayat.js");
    const rows = [
      { number: 1, title: "1" },
      { number: 2, title: "الفصل 2" },
      { number: 3, title: "Chapter 3: النهاية" },
      { number: 4, title: "" },
      { number: 5, title: "#5 - بداية" },
      { number: 6, title: "بداية جديدة" },
      { number: 7, title: "الفصل السابع - البرج" },
      { number: 8, title: "الفصل الثامن" },
      { number: 11, title: "الفصل الحادي عشر: الصعود" },
      { number: "12.5", title: "فصل جانبي" },
    ];
    const ctx = {
      log: () => {},
      xFetch: async (url) => {
        if (String(url).includes("/all/")) return ok(JSON.stringify(rows));
        return ok(JSON.stringify({
          count: rows.length,
          next: null,
          previous: null,
          results: rows.map((r) => ({ ...r, date: "2025-01-01T00:00:00.000000+02:00" })),
        }));
      },
    };
    const chapters = await fresh.parseChapterList("https://rewayat.club/novel/names-novel", ctx);
    expect(chapters.map((c) => c.title)).toEqual([
      "الفصل 1",
      "الفصل 2",
      "الفصل 3 - النهاية",
      "الفصل 4",
      "الفصل 5 - بداية",
      "الفصل 6 - بداية جديدة",
      "الفصل 7 - البرج",
      "الفصل 8",
      "الفصل 11 - الصعود",
      "الفصل 12.5 - فصل جانبي",
    ]);
    expect(chapters[9].number).toBe(12.5);
    expect(chapters[9].url).toBe("https://rewayat.club/novel/names-novel/12.5");
  });

  it("parseChapterContent accepts decimal chapter numbers in the URL", async () => {
    const ctx = {
      log: () => {},
      xFetch: async (url) => {
        if (String(url).includes("/api/chapters/decimal-novel/12.5/")) {
          return ok(JSON.stringify({ content: [["<p>\n", "نص الفصل العشري.\n"]] }));
        }
        return { ok: false, status: 404, text: "" };
      },
    };
    const text = await ext.parseChapterContent("https://rewayat.club/novel/decimal-novel/12.5", ctx);
    expect(text).toBe("نص الفصل العشري.");
  });

  it("separate dates fetch merges publish dates on the next call without blocking the first", async () => {
    const fresh = loadExtension("site.rewayat.js");
    let pagedReqs = 0;
    const ctx = {
      log: () => {},
      xFetch: async (url) => {
        if (String(url).includes("/all/")) {
          return ok(JSON.stringify([{ number: 1, title: "أ" }, { number: 2, title: "ب" }]));
        }
        pagedReqs++;
        await new Promise((r) => setTimeout(r, 30));
        return ok(JSON.stringify({
          count: 2,
          next: null,
          previous: null,
          results: [
            { number: 1, title: "أ", date: "2025-01-01T00:00:00.000000+02:00" },
            { number: 2, title: "ب", date: "2025-01-02T00:00:00.000000+02:00" },
          ],
        }));
      },
    };
    const url = "https://rewayat.club/novel/dates-novel";
    const first = await fresh.parseChapterList(url, ctx);
    expect(first[0].uploadedAt).toBeUndefined();
    await new Promise((r) => setTimeout(r, 80));
    const second = await fresh.parseChapterList(url, ctx);
    expect(second[0].uploadedAt).toBe(Date.parse("2025-01-01T00:00:00.000000+02:00"));
    expect(second[1].uploadedAt).toBe(Date.parse("2025-01-02T00:00:00.000000+02:00"));
    expect(pagedReqs).toBe(1);
  });

  it("dates fetch failure never breaks or repeats within the cache window", async () => {
    const fresh = loadExtension("site.rewayat.js");
    let pagedReqs = 0;
    const ctx = {
      log: () => {},
      xFetch: async (url) => {
        if (String(url).includes("/all/")) {
          return ok(JSON.stringify([{ number: 1, title: "أ" }]));
        }
        pagedReqs++;
        await new Promise((r) => setTimeout(r, 10));
        return { ok: false, status: 500, text: "" };
      },
    };
    const url = "https://rewayat.club/novel/failing-dates-novel";
    const first = await fresh.parseChapterList(url, ctx);
    expect(first).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 80));
    const second = await fresh.parseChapterList(url, ctx);
    expect(second).toHaveLength(1);
    expect(second[0].uploadedAt).toBeUndefined();
    expect(pagedReqs).toBe(1);
  });

  it("parseNovelInfo prefetch is shared with parseChapterList", async () => {
    const fresh = loadExtension("site.rewayat.js");
    const ctx = apiCtx();
    await fresh.parseNovelInfo(NOVEL_URL, ctx);
    const allRequests = () => ctx.seen.filter((s) => s.url.includes("/all/")).length;
    expect(allRequests()).toBe(1);
    const chapters = await fresh.parseChapterList(NOVEL_URL, ctx);
    expect(chapters).toHaveLength(3);
    expect(allRequests()).toBe(1);
  });

  it("parseChapterList fetches remaining pages in parallel", async () => {
    const ctx = pagedCtx(60, 20, 25);
    const chapters = await ext.parseChapterList("https://rewayat.club/novel/big-novel", ctx);
    expect(chapters).toHaveLength(60);
    expect(chapters[59].number).toBe(60);
    expect(ctx.maxInflight).toBeGreaterThan(1);
    expect(ctx.requests.every((u) => u.includes("page_size=250"))).toBe(true);
  });

  it("parseChapterList caches the chapter list per slug", async () => {
    const ctx = pagedCtx(40, 20, 1);
    await ext.parseChapterList("https://rewayat.club/novel/cache-novel", ctx);
    const afterFirst = ctx.requests.length;
    const again = await ext.parseChapterList("https://rewayat.club/novel/cache-novel", ctx);
    expect(again).toHaveLength(40);
    expect(ctx.requests.length).toBe(afterFirst);
  });

  it("fetchLatestChapters returns only chapters after the known slice", async () => {
    const ctx = apiCtx();
    const latest = await ext.fetchLatestChapters(NOVEL_URL, 2, ctx);
    expect(latest.map((c) => c.number)).toEqual([72]);
  });

  it("parseChapterContent flattens nested content fragments into paragraphs", async () => {
    const ctx = apiCtx();
    const text = await ext.parseChapterContent(CHAPTER_URL, ctx);
    expect(text).toBe("في إحدى الغابات & السلام.\n\nكان صباحًا جميلًا.\n\nفقرة أخيرة هنا.");
  });

  it("searchNovels queries the search param and maps summaries", async () => {
    const ctx = apiCtx();
    const results = await ext.searchNovels("إرث", 1, ctx);
    expect(ctx.seen[0].url).toContain("search=");
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      source: "site:rewayat",
      url: NOVEL_URL,
      title: "إرث الألم",
      category: "أكشن",
      status: "مستمرة",
    });
    expect(results[1].status).toBe("مكتملة");
    expect(results[1].url).toBe("https://rewayat.club/novel/legend-of-swordsman");
  });

  it("getCategories returns the site genre list with numeric slugs", async () => {
    const cats = await ext.getCategories(apiCtx());
    expect(cats).toHaveLength(14);
    expect(cats[0]).toEqual({ name: "كوميديا", slug: "1" });
    expect(cats[1]).toEqual({ name: "أكشن", slug: "2" });
  });

  it("getCategoryNovels filters by genre id", async () => {
    const ctx = apiCtx();
    const results = await ext.getCategoryNovels("2", 1, ctx);
    expect(ctx.seen[0].url).toContain("genre=2");
    expect(results[0].title).toBe("إرث الألم");
  });

  it("getSortOptions exposes the site ordering values", async () => {
    const sorts = await ext.getSortOptions(apiCtx());
    expect(sorts.map((s) => s.slug)).toContain("-num_chapters");
    expect(sorts.map((s) => s.slug)).toContain("english");
    expect(sorts.map((s) => s.slug)).toContain("latest-updated");
    expect(sorts.map((s) => s.slug)).toContain("recently-added");
  });

  it("getPopularNovels with latest-updated dedupes the weekly chapters feed", async () => {
    const ctx = apiCtx();
    const results = await ext.getPopularNovels(1, "latest-updated", ctx);
    expect(ctx.seen[0].url).toContain("/api/chapters/weekly/list/?page=1");
    expect(results.map((r) => r.title)).toEqual(["سلطانة الندم", "رواية أخرى"]);
    expect(results[0].url).toBe("https://rewayat.club/novel/novel-143-48489");
    expect(results[0].coverUrl).toContain("media.rewayat.club");
  });

  it("getPopularNovels with recently-added reads the home feed", async () => {
    const ctx = apiCtx();
    const results = await ext.getPopularNovels(1, "recently-added", ctx);
    expect(ctx.seen[0].url).toContain("/api/home/novels/");
    expect(results.map((r) => r.title)).toEqual(["رواية جديدة"]);
    expect(results[0].url).toBe("https://rewayat.club/novel/a-new-novel");
  });

  it("getCommentCount reads totalPublished from Coral StreamQuery", async () => {
    const ctx = apiCtx();
    const res = await ext.getCommentCount(CHAPTER_URL, ctx);
    expect(res.count).toBe(4);
    const body = JSON.parse(ctx.seen[0].init.body);
    expect(body.operationName).toBe("StreamQuery");
    expect(body.variables.storyID).toBe("legacy-of-pain-1");
    expect(body.variables.storyURL).toBe("https://rewayat.club/novel/legacy-of-pain/1/");
  });

  it("getComments flattens replies with likes and avatars, paginating via cursor", async () => {
    const ctx = apiCtx();
    const res = await ext.getComments(CHAPTER_URL, ctx);
    expect(res.count).toBe(4);
    expect(res.comments).toHaveLength(4);
    const byId = Object.fromEntries(res.comments.map((c) => [c.id, c]));
    expect(byId.c1.likes).toBe(3);
    expect(byId.c1.author).toBe("Laughing");
    expect(byId.c1.authorAvatar).toBe("https://lh3.googleusercontent.com/a/abc=s96-c");
    expect(byId.c1.body).toBe("أول تعليق");
    expect(byId.c1.parentId).toBeNull();
    expect(byId.c1r1.parentId).toBe("c1");
    expect(byId.c1r1.likes).toBe(1);
    expect(byId.c1r2.parentId).toBe("c1r1");
    expect(byId.c1r2.body).toBe("رد عميق من allChildComments");
    expect(byId.c2.authorAvatar).toBeUndefined();
    expect(byId.c2.createdAt).toBe(Date.parse("2025-06-30T10:28:56.000Z"));
    // ascending by createdAt
    const times = res.comments.map((c) => c.createdAt);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("getComments fetches all top-level comments in one big pagination request and serves count from cache", async () => {
    const fresh = loadExtension("site.rewayat.js");
    let gql = 0;
    const ctx = {
      log: () => {},
      xFetch: async (url, init) => {
        if (String(url).includes("talk.rewayat.club")) {
          gql++;
          const body = JSON.parse(init.body);
          expect(body.operationName).toBe("AllCommentsTabContainerPaginationQuery");
          expect(body.variables.count).toBe(1000);
          expect(body.variables.cursor).toBeNull();
          return ok(coralPage([{ node: COMMENT_NODE_2 }], null, false));
        }
        return { ok: false, status: 404, text: "" };
      },
    };
    const res = await fresh.getComments(CHAPTER_URL, ctx);
    expect(res.comments).toHaveLength(1);
    expect(gql).toBe(1);
    const cnt = await fresh.getCommentCount(CHAPTER_URL, ctx);
    expect(cnt.count).toBe(4);
    expect(gql).toBe(1);
  });

  it("getComments refetches after 10 seconds while the count peek keeps its 5-minute TTL", async () => {
    const fresh = loadExtension("site.rewayat.js");
    let gql = 0;
    let streams = 0;
    let now = 1700000000000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      const ctx = {
        log: () => {},
        xFetch: async (url, init) => {
          const body = JSON.parse((init && init.body) || "{}");
          if (body.operationName === "StreamQuery") {
            streams += 1;
            return ok(CORAL_STREAM);
          }
          gql += 1;
          if (gql === 1) return ok(CORAL_PAGE1);
          if (gql === 2) return ok(CORAL_PAGE2);
          return ok(coralPage([{ node: COMMENT_NODE_2 }], null, false));
        },
      };
      await fresh.getComments(CHAPTER_URL, ctx);
      expect(gql).toBe(2);
      await fresh.getCommentCount(CHAPTER_URL, ctx);
      expect(streams).toBe(0);
      now += 10001;
      const cachedCount = await fresh.getCommentCount(CHAPTER_URL, ctx);
      expect(cachedCount.count).toBe(4);
      expect(streams).toBe(0);
      const refreshed = await fresh.getComments(CHAPTER_URL, ctx);
      expect(gql).toBe(3);
      expect(refreshed.count).toBe(4);
      expect(refreshed.comments).toHaveLength(1);
      expect(refreshed.comments[0].id).toBe("c2");
      const afterCount = await fresh.getCommentCount(CHAPTER_URL, ctx);
      expect(afterCount.count).toBe(4);
      expect(streams).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("getComments throws when the refetch after 10 seconds fails", async () => {
    const fresh = loadExtension("site.rewayat.js");
    let gql = 0;
    let fail = false;
    let now = 1700000000000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      const ctx = {
        log: () => {},
        xFetch: async () => {
          if (fail) return { ok: false, status: 500, text: "" };
          gql += 1;
          if (gql === 1) return ok(CORAL_PAGE1);
          return ok(CORAL_PAGE2);
        },
      };
      await fresh.getComments(CHAPTER_URL, ctx);
      now += 10001;
      fail = true;
      await expect(fresh.getComments(CHAPTER_URL, ctx)).rejects.toThrow(/فشل جلب التعليقات/);
    } finally {
      spy.mockRestore();
    }
  });

  it("getCommentReplies returns the descendants of a comment", async () => {
    const ctx = apiCtx();
    const res = await ext.getCommentReplies(CHAPTER_URL, "c1", "c1", ctx);
    expect(res.comments.map((c) => c.id)).toEqual(["c1r1", "c1r2"]);
  });

  it("postComment and voteComment are login-gated with a clear error", async () => {
    const ctx = apiCtx();
    await expect(ext.postComment(CHAPTER_URL, { body: "hi" }, ctx)).rejects.toThrow(/rewayat-auth-required/);
    await expect(
      ext.voteComment(CHAPTER_URL, { commentId: "c1", vote: 1, siteUserId: "u1" }, ctx)
    ).rejects.toThrow(/rewayat-auth-required/);
  });
});
