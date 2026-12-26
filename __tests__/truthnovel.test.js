import { describe, it, expect, beforeAll, vi } from "vitest";
import { loadExtension, mockCtx, ok } from "./helpers.js";

let ext;

const NOVEL_URL = "https://arabnovels.com/novels/lord-of-truth";
const READ_URL = "https://arabnovels.com/read/lord-of-truth/2525";

// Minimal but faithful slice of the live Nexus (Next.js) novel page: meta tags
// plus the RSC flight payload carrying the chapter array (escaped quotes,
// literal braces — exactly like the live page).
const NOVEL_PAGE = `
<!DOCTYPE html><html lang="ar"><head>
<title>لورد الحقيقة · Nexus Novels</title>
<meta property="og:title" content="لورد الحقيقة" />
<meta property="og:description" content="عظمة زيوس الجامدة جدي" />
<meta property="og:image" content="https://arabnovels.com/media/covers/cover1.webp" />
</head><body>
<span>المؤلف: اسلام النجار</span>
<span>367 قراءة</span><span>2 متابِع</span>
<span>مستمرة</span>
<p>الحالة: <!-- -->مستمرة</p>
<script>self.__next_f.push([1,"42:[\\"$\\",\\"section\\",null,{\\"children\\":[{\\"slug\\":\\"lord-of-truth\\",\\"chapters\\":[{\\"id\\":\\"c1\\",\\"number\\":2525,\\"title\\":\\"رقم مميز\\",\\"access\\":\\"FREE\\",\\"publishedAt\\":\\"2026-10-27T14:32:06.497Z\\"}]}]}"])</script>
</body></html>
`;

// Live chapter page: server-rendered body + embedded initialPage comments JSON.
const CHAPTER_PAGE = `
<!DOCTYPE html><html lang="ar"><head><title>لورد الحقيقة — الفصل 2525: رقم مميز</title></head><body>
<div id="chapter-body" class="prose-reader"><p style="text-align:right">"...هل لي بكلمة؟"</p><p style="text-align:right">نص الفصل الثاني &amp; تتمته…</p></div>
<script>self.__next_f.push([1,"39:[\\"$\\",\\"X\\",null,{\\"chapterId\\":\\"c1\\",\\"initialPage\\":{\\"comments\\":[{\\"id\\":\\"cm1\\",\\"parentId\\":null,\\"depth\\":0,\\"body\\":\\"اول تعليق\\",\\"status\\":\\"VISIBLE\\",\\"createdAt\\":\\"2026-10-27T14:46:14.335Z\\",\\"replyCount\\":1,\\"reactionCount\\":2,\\"reactions\\":{\\"HAHA\\":1,\\"SAD\\":1},\\"author\\":{\\"name\\":\\"az_xx\\",\\"username\\":\\"az_xx\\",\\"image\\":\\"/media/avatars/a.webp\\"},\\"replies\\":[{\\"id\\":\\"cm2\\",\\"parentId\\":\\"cm1\\",\\"depth\\":1,\\"body\\":\\"اول رد\\",\\"status\\":\\"VISIBLE\\",\\"createdAt\\":\\"2026-10-27T14:49:58.368Z\\",\\"replyCount\\":0,\\"reactionCount\\":0,\\"reactions\\":{},\\"author\\":{\\"name\\":\\"black\\",\\"username\\":\\"black\\"},\\"replies\\":[]}]}],\\"nextCursor\\":12,\\"total\\":23}}]"])</script>
</body></html>
`;

// Faithful slice of the live Nexus /u/ profile page: React SSR comment
// nodes between every text pair, display name in <h1>, exact total, 20
// cards per page, and same-profile ?page=N pager anchors.
const USER_PAGE = `
<!DOCTYPE html><html lang="ar"><head><title>@az_xx · Nexus Novels</title></head><body>
<div><h1 class="text-3xl font-bold">az_xx</h1></div><p><bdi>@<!-- -->az_xx</bdi></p>
<span>انضم في <!-- -->23 نوفمبر 2025</span><span>3<!-- --> تعليق</span>
<section id="comments"><h2>التعليقات<span>3</span></h2><ul class="space-y-3"><li class="panel p-4"><a class="text-xs text-ink-soft hover:text-foreground" href="/read/lord-of-truth/2546#comments">لورد الحقيقة<!-- --> · الفصل <!-- -->2,546</a><p class="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-7">اول تعليق</p><time dateTime="2026-10-27T14:46:14.335Z" class="mt-2 block text-xs text-faint">27 أكتوبر 2026</time></li><li class="panel p-4"><a class="text-xs text-ink-soft hover:text-foreground" href="/read/lord-of-truth/2545#comments">لورد الحقيقة<!-- --> · الفصل <!-- -->2,545</a><p class="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-7">ثاني تعليق</p><time dateTime="2026-10-26T10:00:00.000Z" class="mt-2 block text-xs text-faint">26 أكتوبر 2026</time></li></ul><a href="/u/az_xx?page=2#comments">2</a></div></section>
</body></html>
`;

const USER_PAGE_2 = `
<!DOCTYPE html><html lang="ar"><head><title>@az_xx · Nexus Novels</title></head><body>
<div><h1 class="text-3xl font-bold">az_xx</h1></div>
<span>انضم في <!-- -->23 نوفمبر 2025</span><span>3<!-- --> تعليق</span>
<section id="comments"><ul class="space-y-3"><li class="panel p-4"><a href="/read/lord-of-truth/2544#comments">لورد الحقيقة<!-- --> · الفصل <!-- -->2,544</a><p>ثالث تعليق</p><time dateTime="2026-10-25T10:00:00.000Z">25 أكتوبر 2026</time></li></ul></div></section>
</body></html>
`;

const USER_MISSING = `
<!DOCTYPE html><html lang="ar"><head><title>@ghost · Nexus Novels</title></head><body>
<main id="main"></main>
</body></html>
`;

const CATALOG_PAGE = `
<html><body>
<article class="group relative"><a href="/novels/lord-of-truth"><img alt="غلاف رواية لورد الحقيقة" srcSet="/_next/image?url=%2Fmedia%2Fcovers%2Fcover1.webp&amp;w=256 256w" /><h3>لورد الحقيقة</h3><a href="/u/zeus">اسلام النجار</a></a></article>
<article><a href="/novels/irth-alalm"><img alt="غلاف رواية إرث الألم" src="/media/covers/irth.webp" /><h3>إرث الألم</h3></a></article>
</body></html>
`;

const OTHER_NOVEL_PAGE = `
<!DOCTYPE html><html lang="ar"><head>
<title>إرث الألم · Arab Novels</title>
<meta property="og:title" content="إرث الألم" />
<meta property="og:description" content="ملخص الإرث" />
<meta property="og:image" content="https://arabnovels.com/media/covers/irth.webp" />
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Book","name":"إرث الألم","author":{"@type":"Person","name":"حسن (همم)"}}</script>
</head><body><span>367 قراءة</span><p>الحالة: <!-- -->مستمرة</p>
<script>self.__next_f.push([1,"42:[{\\"slug\\":\\"irth-alalm\\",\\"chapters\\":[{\\"number\\":1,\\"title\\":\\"تدريب\\",\\"publishedAt\\":\\"2026-11-17T14:33:30.240Z\\"}]}]"])</script>
</body></html>
`;

beforeAll(() => {
  ext = loadExtension("site.truthnovel.js");
});

describe("site:truthnovel (Nexus live)", () => {
  it("has stable metadata", () => {
    expect(ext.id).toBe("site:truthnovel");
    expect(ext.name).toBe("Arab Novels");
    expect(ext.lang).toBe("ar");
    expect(ext.version).toBe("2.0.11");
    expect(ext.apiVersion).toBe(2);
    expect(ext.baseUrl).toBe("https://arabnovels.com");
  });

  it("parses novel info from the Nexus novel page", async () => {
    const ctx = mockCtx({ [NOVEL_URL]: ok(NOVEL_PAGE) });
    const info = await ext.parseNovelInfo(NOVEL_URL, ctx);
    expect(info.title).toBe("لورد الحقيقة");
    expect(info.author).toBe("اسلام النجار");
    expect(info.status).toBe("مستمرة");
    expect(info.coverUrl).toContain("arabnovels.com/media/covers/");
    expect(info.summary).toContain("عظمة زيوس");
    expect(info.readersCount).toBe("367");
  });

  it("keeps the header status when a chapter title disagrees", async () => {
    const page = NOVEL_PAGE.replace(
      'رقم مميز',
      'خطة روبين المتوقفة'
    );
    const fresh = loadExtension("site.truthnovel.js");
    const info = await fresh.parseNovelInfo(NOVEL_URL, mockCtx({ [NOVEL_URL]: ok(page) }));
    expect(info.status).toBe("مستمرة");
  });

  it("lists the live chapters from the novel page", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const chapters = await fresh.parseChapterList(NOVEL_URL, mockCtx({ [NOVEL_URL]: ok(NOVEL_PAGE) }));
    expect(chapters).toHaveLength(1);
    expect(chapters[0]).toMatchObject({ number: 2525, url: READ_URL });
    expect(chapters[0].uploadedAt).toBe(Date.parse("2026-10-27T14:32:06.497Z"));
  });

  it("parses live chapter content from #chapter-body", async () => {
    const ctx = mockCtx({ [READ_URL]: ok(CHAPTER_PAGE) });
    const content = await ext.parseChapterContent(READ_URL, ctx);
    expect(content).toContain('"...هل لي بكلمة؟"');
    expect(content).toContain("نص الفصل الثاني & تتمته…");
  });

  it("parses live site comments with nested replies flattened", async () => {
    const ctx = mockCtx({ [READ_URL]: ok(CHAPTER_PAGE) });
    const res = await ext.getComments(READ_URL, ctx);
    expect(res.count).toBe(23);
    expect(res.comments).toHaveLength(2);
    expect(res.comments[0]).toMatchObject({ id: "cm1", parentId: null, author: "az_xx", likes: 2 });
    expect(res.comments[0].authorAvatar).toBe("https://arabnovels.com/media/avatars/a.webp");
    expect(res.comments[0].authorUsername).toBe("az_xx");
    expect(res.comments[1].authorUsername).toBe("black");
    expect("authorAvatar" in res.comments[1]).toBe(false);
    expect(res.comments[1]).toMatchObject({ id: "cm2", parentId: "cm1", author: "black", likes: 0 });
    expect(res.comments[0].createdAt).toBeLessThan(res.comments[1].createdAt);
  });

  it("forwards reply totals and comment attachments", async () => {
    const mini = '<html><body><script>var x={\\"initialPage\\":{\\"comments\\":[{\\"id\\":\\"c1\\",\\"parentId\\":null,\\"body\\":\\"نص\\",\\"createdAt\\":\\"2026-10-27T14:46:14.335Z\\",\\"replyCount\\":3,\\"reactionCount\\":0,\\"reactions\\":{},\\"author\\":{\\"name\\":\\"a\\"},\\"image\\":{\\"url\\":\\"/media/comments/x.webp\\"}}],\\"nextCursor\\":null,\\"total\\":1}};</script></body></html>';
    const otherUrl = READ_URL.replace("/2525", "/2524");
    const ctx = mockCtx({ [otherUrl]: ok(mini) });
    const res = await ext.getComments(otherUrl, ctx);
    expect(res.comments).toHaveLength(1);
    expect(res.comments[0]).toMatchObject({ id: "c1", repliesTotal: 3 });
    expect(res.comments[0].images).toEqual(["https://arabnovels.com/media/comments/x.webp"]);
  });

  it("answers thread replies from the embedded page without paging", async () => {
    let posts = 0;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") { posts += 1; return ok(""); }
        return ok(CHAPTER_PAGE);
      }
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.getCommentReplies(READ_URL, "cm1", "cm1", ctx);
    expect(res.comments.map((c) => c.id)).toEqual(["cm2"]);
    expect(posts).toBe(0);
  });

  it("sums exact chapter views instead of the rounded stat", async () => {
    const page = NOVEL_PAGE.replace(
      '{\\"id\\":\\"c1\\",\\"number\\":2525',
      '{\\"id\\":\\"c1\\",\\"number\\":2525,\\"viewCount\\":1500},{\\"id\\":\\"c2\\",\\"number\\":2524,\\"title\\":\\"zzz\\",\\"access\\":\\"FREE\\",\\"publishedAt\\":\\"2026-10-26T14:32:06.497Z\\",\\"viewCount\\":500}',
    );
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.getTotalViews(NOVEL_URL, mockCtx({ [NOVEL_URL]: ok(page) }));
    expect(res).toEqual({ count: 2000 });
  });

  it("getCommentCount reads the embedded total without a second fetch", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    let hits = 0;
    const ctx = mockCtx({ [READ_URL]: () => { hits += 1; return ok(CHAPTER_PAGE); } });
    expect(await fresh.getCommentCount(READ_URL, ctx)).toEqual({ count: 23 });
    expect(await fresh.getCommentCount(READ_URL, ctx)).toEqual({ count: 23 });
    expect(hits).toBe(1);
  });

  it("strips end-of-chapter footer and preserves links in chapter body", async () => {
    const html = `<html><head><title>الفصل 1</title></head><body>
      <div id="chapter-body"><p>فقرة أولى</p><p><a href="https://discord.gg/EKYC4vmYsY">https://discord.gg/EKYC4vmYsY</a></p></div>
      <footer><p>❖ نهاية الفصل ❖</p><p>الفصل السابق · 2639 · 100%</p></footer>
      <section id="comments"></section></body></html>`;
    const fresh = loadExtension("site.truthnovel.js");
    const content = await fresh.parseChapterContent(READ_URL, mockCtx({ [READ_URL]: ok(html) }));
    expect(content).toContain("فقرة أولى");
    expect(content).toContain("https://discord.gg/EKYC4vmYsY");
    expect(content).not.toContain("نهاية الفصل");
    expect(content).not.toContain("100%");
  });

  it("reports a comment via reportCommentAction with reason and optional details", async () => {
    const chunk = 'x.createServerReference)("1122334455667788aa",s.callServer,void 0,s.findSourceMapURL,"reportCommentAction")';
    let sentBody = null;
    let sentAction = null;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          sentAction = init.headers["Next-Action"];
          sentBody = JSON.parse(init.body);
          return ok('1:{"ok":true}');
        }
        return ok('<html><body><script src="/_next/static/chunks/rep1.js"></script></body></html>');
      },
      "rep1.js": ok(chunk),
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.reportComment(READ_URL, { commentId: "c123", reason: "SPOILER", details: "بدون تنبيه", siteUserId: "u1" }, ctx);
    expect(res).toEqual({ ok: true, id: "c123", reported: true });
    expect(sentAction).toBe("1122334455667788aa");
    expect(sentBody).toEqual([{ commentId: "c123", reason: "SPOILER", details: "بدون تنبيه" }]);
  });

  it("reads author comments from the /u/ profile page", async () => {
    const ctx = mockCtx({ "/u/az_xx": ok(USER_PAGE) });
    const res = await ext.getAuthorComments("az_xx", 1, ctx);
    expect(res.authorName).toBe("az_xx");
    expect(res.totalComments).toBe(3);
    expect(res.totalLikes).toBeNull();
    expect(res.comments).toHaveLength(2);
    expect(res.comments[0].body).toBe("اول تعليق");
    expect(res.comments[0].chapterUrl).toBe("https://arabnovels.com/read/lord-of-truth/2546");
    expect(res.comments[0].chapterTitle).toContain("2,546");
    expect(res.comments[0].id).toContain(String(Date.parse("2026-10-27T14:46:14.335Z")));
    expect(res.hasMore).toBe(true);
  });

  it("pages the profile history and stops at the last page", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({ "/u/az_xx?page=2": ok(USER_PAGE_2) });
    const res = await fresh.getAuthorComments("az_xx", 2, ctx);
    expect(res.comments).toHaveLength(1);
    expect(res.comments[0].body).toBe("ثالث تعليق");
    expect(res.totalComments).toBe(3);
    expect(res.hasMore).toBe(false);
  });

  it("returns empty for an unknown user instead of inventing comments", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({ "/u/ghost": ok(USER_MISSING) });
    const res = await fresh.getAuthorComments("ghost", 1, ctx);
    expect(res).toEqual({ authorName: "ghost", totalComments: 0, totalLikes: null, comments: [], hasMore: false });
  });



  it("getCommentVotes resolves empty without spending requests", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    let hits = 0;
    const ctx = mockCtx({ "arabnovels.com": () => { hits += 1; return ok("x"); } });
    const res = await fresh.getCommentVotes(READ_URL, ["cm1"], ctx);
    expect(res).toEqual({ ok: true, counts: {}, images: {} });
    expect(hits).toBe(0);
  });

  it("searches the multi-novel catalog by title and author", async () => {
    const ctx = mockCtx({ "arabnovels.com/novels": ok(CATALOG_PAGE) });
    const byTitle = await ext.searchNovels("لورد", 1, ctx);
    expect(byTitle).toHaveLength(1);
    expect(byTitle[0]).toMatchObject({ url: NOVEL_URL, title: "لورد الحقيقة", author: "اسلام النجار" });
    expect(byTitle[0].coverUrl).toBe("https://arabnovels.com/media/covers/cover1.webp");
    expect(await ext.searchNovels("إرث الألم", 1, ctx)).toHaveLength(1);
    expect(await ext.searchNovels("", 1, ctx)).toHaveLength(2);
    expect(await ext.searchNovels("roman numerals cookbook", 1, ctx)).toHaveLength(0);
    expect(await ext.searchNovels("لورد", 2, ctx)).toHaveLength(0);
  });

  it("getPopularNovels reads catalog cards and honors the popular sort", async () => {
    const ctx = mockCtx({ "arabnovels.com/novels": ok(CATALOG_PAGE) });
    const res = await ext.getPopularNovels(1, "popular", ctx);
    expect(res).toHaveLength(2);
    expect(res[1].url).toBe("https://arabnovels.com/novels/irth-alalm");
  });

  it("getCategories and getCategoryNovels use the site status filters", async () => {
    const ctx = mockCtx({ "arabnovels.com/novels": ok(CATALOG_PAGE) });
    expect(await ext.getCategories(ctx)).toEqual([
      { name: "مستمرة", slug: "ONGOING" },
      { name: "مكتملة", slug: "COMPLETED" },
    ]);
    const done = await ext.getCategoryNovels("COMPLETED", 1, ctx);
    expect(done[0].status).toBe("مكتملة");
  });

  it("translates legacy truthnovel URLs and the old Arabic slug to the new canonical URL", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({ [NOVEL_URL]: ok(NOVEL_PAGE) });
    const info = await fresh.parseNovelInfo("https://truthnovel.top/novels/لورد-الحقيقة", ctx);
    expect(info.url).toBe(NOVEL_URL);
    expect(info.title).toBe("لورد الحقيقة");
    const chapters = await fresh.parseChapterList("https://truthnovel.top/read/لورد-الحقيقة/2525", ctx);
    expect(chapters[0].url).toBe(READ_URL);
  });

  it("parses another novel generically (author from JSON-LD)", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const otherUrl = "https://arabnovels.com/novels/irth-alalm";
    const ctx = mockCtx({ [otherUrl]: ok(OTHER_NOVEL_PAGE) });
    const info = await fresh.parseNovelInfo(otherUrl, ctx);
    expect(info.title).toBe("إرث الألم");
    expect(info.author).toBe("حسن (همم)");
    expect(info.url).toBe(otherUrl);
    const chapters = await fresh.parseChapterList(otherUrl, ctx);
    expect(chapters).toHaveLength(1);
    expect(chapters[0].url).toBe("https://arabnovels.com/read/irth-alalm/1");
  });

  it("reads compact Arabic thousands in the stats card", async () => {
    const page = NOVEL_PAGE.replace("367 قراءة", "ignore").replace(
      "367",
      "ignore"
    );
    const rsc = '<dl><div><dt>\u0642\u0631\u0627\u0621\u0629</dt><dd>1.2 \u0623\u0644\u0641</dd></div></dl>';
    const ctx = mockCtx({ [NOVEL_URL]: ok(page + rsc) });
    const fresh = loadExtension("site.truthnovel.js");
    const info = await fresh.parseNovelInfo(NOVEL_URL, ctx);
    expect(info.readersCount).toBe("1200");
  });



  it("scopes the unavailable-chapter check to the page title", async () => {
    const withTemplate = CHAPTER_PAGE.replace(
      "</body>",
      '<div style="display:none">هذه الصفحة ضاعت بين الرفوف</div></body>'
    );
    const ctx = mockCtx({ [READ_URL]: ok(withTemplate) });
    const content = await ext.parseChapterContent(READ_URL, ctx);
    expect(content).toContain("هل لي بكلمة");
    const gone =
      '<html><head><title>الفصل غير متاح · Nexus Novels</title></head><body>404</body></html>';
    await expect(
      ext.parseChapterContent(READ_URL, mockCtx({ [READ_URL]: ok(gone) }))
    ).rejects.toThrow(/غير متوفر/);
  });

  it("uses the hardcoded author even when the page carries no author markup", async () => {
    const bare = NOVEL_PAGE.replace(/<span>\u0627\u0644\u0645\u0624\u0644\u0641:[^<]*<\/span>/, "<span></span>");
    expect(bare).not.toContain("اسلام النجار");
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({ [NOVEL_URL]: ok(bare) });
    const info = await fresh.parseNovelInfo(NOVEL_URL, ctx);
    expect(info.author).toBe("اسلام النجار");
  });

  it("declares the login contract the host wires up", () => {
    expect(ext.auth).toMatchObject({ kind: "better-auth" });
    expect(ext.auth.apiBaseUrl).toBe("https://arabnovels.com");
  });

  it("parses server action ids from the read page chunks", async () => {
    const chunk = 'x.createServerReference)("402e3e18802513f03d977101a81da5de8ccc9f70b0",s.callServer,void 0,s.findSourceMapURL,"createCommentAction")'
      + 'x.createServerReference)("409eb4d6a3f84360160b5bfd76b65146beb3bafd39",s.callServer,void 0,s.findSourceMapURL,"reactAction")';
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({
      [READ_URL]: ok('<html><head></head><body><script src="/_next/static/chunks/abc123.js"></script></body></html>'),
      "abc123.js": ok(chunk)
    });
    const ids = await fresh._nxActionIds(READ_URL, ctx);
    expect(ids.create).toBe("402e3e18802513f03d977101a81da5de8ccc9f70b0");
    expect(ids.react).toBe("409eb4d6a3f84360160b5bfd76b65146beb3bafd39");
  });

  it("discovers uploadCommentImageAction in _nxActionIds", async () => {
    const chunk = 'x.createServerReference)("aaaabbbbccccdddd11",s.callServer,void 0,s.findSourceMapURL,"uploadCommentImageAction")';
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({
      [READ_URL]: ok('<html><head></head><body><script src="/_next/static/chunks/abc123.js"></script></body></html>'),
      "abc123.js": ok(chunk)
    });
    const ids = await fresh._nxActionIds(READ_URL, ctx);
    expect(ids.uploadImage).toBe("aaaabbbbccccdddd11");
  });

  it("uploads a comment image as multipart Flight and returns id/url", async () => {
    const chunk = 'x.createServerReference)("aaaabbbbccccdddd11",s.callServer,void 0,s.findSourceMapURL,"uploadCommentImageAction")';
    let seen = null;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          seen = init;
          return ok('1:{"ok":true,"data":{"id":"img1","url":"/media/x.gif","width":10,"height":20}}');
        }
        return ok('<html><body><script src="/_next/static/chunks/abc123.js"></script></body></html>');
      },
      "abc123.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.uploadCommentImage(READ_URL, { base64: "R0lGODlh", mimeType: "image/gif", siteUserId: "u1" }, ctx);
    expect(res).toEqual({ ok: true, id: "img1", url: "https://arabnovels.com/media/x.gif", width: 10, height: 20 });
    expect(seen.headers["Next-Action"]).toBe("aaaabbbbccccdddd11");
    expect(seen.headers["Accept"]).toBe("text/x-component");
    expect(seen.headers["Origin"]).toBe("https://arabnovels.com");
    expect(seen.headers["Referer"]).toBe(READ_URL);
    expect(seen.headers["Content-Type"]).toBeUndefined();
    expect(seen.multipart).toEqual([
      { name: "_1_file", base64: "R0lGODlh", fileName: "image.gif", contentType: "image/gif" },
      { name: "0", value: '["$K1"]' }
    ]);
  });

  it("maps UNAUTHENTICATED upload responses to auth-expired", async () => {
    const chunk = 'x.createServerReference)("aaaabbbbccccdddd11",s.callServer,void 0,s.findSourceMapURL,"uploadCommentImageAction")';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          return ok('1:{"ok":false,"error":{"code":"UNAUTHENTICATED","message":"login required"}}');
        }
        return ok('<html><body><script src="/_next/static/chunks/abc123.js"></script></body></html>');
      },
      "abc123.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    await expect(fresh.uploadCommentImage(READ_URL, { base64: "R0lGODlh", mimeType: "image/gif", siteUserId: "u1" }, ctx))
      .rejects.toThrow(/truthnovel-auth-expired/);
  });

  it("does not treat HTTP 403 on image upload as auth-expired", async () => {
    const chunk = 'x.createServerReference)("aaaabbbbccccdddd11",s.callServer,void 0,s.findSourceMapURL,"uploadCommentImageAction")';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") return { ok: false, status: 403, text: "<html>forbidden</html>" };
        return ok('<html><body><script src="/_next/static/chunks/abc123.js"></script></body></html>');
      },
      "abc123.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    await expect(fresh.uploadCommentImage(READ_URL, { base64: "R0lGODlh", mimeType: "image/gif", siteUserId: "u1" }, ctx))
      .rejects.toThrow(/فشل رفع الصورة: 403/);
  });

  it("refuses image upload without a logged-in user id", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    await expect(fresh.uploadCommentImage(READ_URL, { base64: "R0lGODlh", mimeType: "image/gif" }, mockCtx()))
      .rejects.toThrow(/truthnovel-auth-required/);
  });

  it("posts with attachmentIds and empty body sending imageId and succeeding", async () => {
    const chunk = 'createServerReference)("aaabbbcccddd11",s.callServer,void 0,s.findSourceMapURL,"createCommentAction")"'
      + 'x.createServerReference)("aaaabbbbccccdddd11",s.callServer,void 0,s.findSourceMapURL,"uploadCommentImageAction")';
    let seen = null;
    const pageHtml = '<html><body><script>var x={"chapterId":"c1"};</script><script src="/_next/static/chunks/abc123.js"></script></body></html>';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          seen = init;
          return ok('0:{"ok":true,"data":{"id":"newImg","image":{"url":"/media/comments/x.gif"}}}');
        }
        return ok(pageHtml);
      },
      "abc123.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.postComment(READ_URL, { body: "", attachmentIds: ["img_1"], siteUserId: "u1" }, ctx);
    expect(res.ok).toBe(true);
    expect(res.id).toBe("newImg");
    expect(res.images).toEqual(["https://arabnovels.com/media/comments/x.gif"]);
    const arg = JSON.parse(String(seen.body))[0];
    expect(arg.imageId).toBe("img_1");
    expect(arg.body).toBe("");
  });

  it("refuses writes without a logged-in user id", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx();
    await expect(fresh.postComment(READ_URL, { body: "hi" }, ctx)).rejects.toThrow(/truthnovel-auth-required/);
    await expect(fresh.voteComment(READ_URL, { commentId: "cm1", vote: 1 }, ctx)).rejects.toThrow(/truthnovel-auth-required/);
  });

  it("posts via the create server action and returns the new id", async () => {
    const chunk = 'createServerReference)("aaabbbcccddd11",s.callServer,void 0,s.findSourceMapURL,"createCommentAction")';
    let seen = null;
    const pageHtml = '<html><body><script>var x={"chapterId":"c1"};</script><script src="/_next/static/chunks/abc123.js"></script></body></html>';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          seen = { url: url, headers: (init && init.headers) || {}, body: String((init && init.body) || "") };
          return ok('0:{"ok":true,"id":"new1"}');
        }
        return ok(pageHtml);
      },
      "abc123.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.postComment(READ_URL, { parentId: null, author: "x", body: "hi", siteUserId: "u1" }, ctx);
    expect(res.ok).toBe(true);
    expect(seen.headers["Next-Action"]).toBe("aaabbbcccddd11");
    expect(seen.body).toContain("hi");
    expect(seen.body).toContain("isSpoiler");
  });

  it("pages through every comment chunk until the cursor ends", async () => {
    const chunk = 'createServerReference)("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const page1 = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"depth":0,"body":"اول","status":"VISIBLE","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":12,"total":23}}';
    const page2text = '0:{"ok":true,"data":{"comments":[{"id":"cm9","parentId":null,"depth":0,"body":"اخير","status":"VISIBLE","createdAt":"2026-10-27T15:10:00.000Z","replyCount":0,"reactionCount":5,"reactions":{},"author":{"name":"z"},"replies":[]}],"nextCursor":null,"total":23}}';
    const seen = [];
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          const arg = JSON.parse(String(init.body))[0];
          seen.push(arg);
          return ok(arg.cursor === 0 ? page1 : page2text);
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
      },
      "pg1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.getComments(READ_URL, ctx);
    expect(res.count).toBe(23);
    expect(res.comments.map((c) => c.id)).toEqual(["cm1", "cm9"]);
    expect(res.comments[1].likes).toBe(5);
    expect(seen[0]).toMatchObject({ chapterId: "chap9", sort: "newest", cursor: 0 });
    expect(seen[1].cursor).toBe(12);
  });

  it("second getComments call within 2 minutes makes one incremental request", async () => {
    const chunk = 'createServerReference)("cccccccccccccccccccccccccccccccc",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const firstPage = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":null,"total":1}}';
    const secondPage = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":7,"reactions":{},"author":{"name":"az_xx"},"replies":[]},{"id":"cm3","parentId":null,"body":"جديد","createdAt":"2026-10-27T15:00:00.000Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"new"},"replies":[]}],"nextCursor":null,"total":2}}';
    let posts = 0;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          posts += 1;
          return ok(posts === 1 ? firstPage : secondPage);
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
      },
      "pg1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const first = await fresh.getComments(READ_URL, ctx);
    expect(first.count).toBe(1);
    expect(first.comments.map((c) => c.id)).toEqual(["cm1"]);
    const before = posts;
    const second = await fresh.getComments(READ_URL, ctx);
    expect(posts - before).toBe(1);
    expect(second.count).toBe(2);
    expect(second.comments.map((c) => c.id)).toEqual(["cm1", "cm3"]);
    expect(second.comments[0].likes).toBe(7);
  });

  it("a total change not explained by new ids triggers a full walk", async () => {
    const chunk = 'createServerReference)("dddddddddddddddddddddddddddddddd",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const beforeReply = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":null,"total":1}}';
    const totalBumped = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":1,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":null,"total":2}}';
    const withReply = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":1,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[{"id":"cm1r1","parentId":"cm1","body":"رد جديد","createdAt":"2026-10-27T15:05:00.000Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"r"},"replies":[]}]}],"nextCursor":null,"total":2}}';
    const seen = [];
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          const arg = JSON.parse(String(init.body))[0];
          seen.push(arg);
          if (seen.length === 1) return ok(beforeReply);
          if (seen.length === 2) return ok(totalBumped);
          return ok(withReply);
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
      },
      "pg1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const first = await fresh.getComments(READ_URL, ctx);
    expect(first.comments.map((c) => c.id)).toEqual(["cm1"]);
    const second = await fresh.getComments(READ_URL, ctx);
    expect(seen.length).toBe(3);
    expect(seen[1]).toMatchObject({ chapterId: "chap9", sort: "newest", cursor: 0 });
    expect(seen[2]).toMatchObject({ chapterId: "chap9", sort: "newest", cursor: 0 });
    expect(second.count).toBe(2);
    expect(second.comments.map((c) => c.id)).toEqual(["cm1", "cm1r1"]);
  });

  it("a one-page chapter does a full walk again after 5 seconds", async () => {
    const chunk = 'createServerReference)("ffffffffffffffffffffffffffffffff",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const page = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":null,"total":1}}';
    let now = 1700000000000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      let posts = 0;
      const ctx = mockCtx({
        [READ_URL]: (url, init) => {
          if (init && init.method === "POST") {
            posts += 1;
            return ok(page);
          }
          return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
        },
        "pg1.js": ok(chunk)
      });
      const fresh = loadExtension("site.truthnovel.js");
      const walkSpy = vi.spyOn(fresh, "_nxFullWalkComments");
      await fresh.getComments(READ_URL, ctx);
      expect(walkSpy).toHaveBeenCalledTimes(1);
      expect(posts).toBe(1);
      now += 4999;
      await fresh.getComments(READ_URL, ctx);
      expect(walkSpy).toHaveBeenCalledTimes(1);
      expect(posts).toBe(2);
      now += 1;
      await fresh.getComments(READ_URL, ctx);
      expect(walkSpy).toHaveBeenCalledTimes(2);
      expect(posts).toBe(3);
    } finally {
      spy.mockRestore();
    }
  });

  it("a many-page chapter stays incremental after 5 seconds", async () => {
    const chunk = 'createServerReference)("99999999999999999999999999999999",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const pages = [
      '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"a"},"replies":[]}],"nextCursor":12,"total":3}}',
      '0:{"ok":true,"data":{"comments":[{"id":"cm2","parentId":null,"body":"ثاني","createdAt":"2026-10-27T14:50:00.000Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"b"},"replies":[]}],"nextCursor":24,"total":3}}',
      '0:{"ok":true,"data":{"comments":[{"id":"cm3","parentId":null,"body":"ثالث","createdAt":"2026-10-27T14:55:00.000Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"c"},"replies":[]}],"nextCursor":null,"total":3}}'
    ];
    const incrementalPage = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"a"},"replies":[]},{"id":"cm4","parentId":null,"body":"جديد","createdAt":"2026-10-27T15:00:00.000Z","replyCount":0,"reactionCount":0,"reactions":{},"author":{"name":"d"},"replies":[]}],"nextCursor":null,"total":4}}';
    let posts = 0;
    let now = 1700000000000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      const ctx = mockCtx({
        [READ_URL]: (url, init) => {
          if (init && init.method === "POST") {
            posts += 1;
            if (posts <= 3) return ok(pages[posts - 1]);
            return ok(incrementalPage);
          }
          return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
        },
        "pg1.js": ok(chunk)
      });
      const fresh = loadExtension("site.truthnovel.js");
      const walkSpy = vi.spyOn(fresh, "_nxFullWalkComments");
      const first = await fresh.getComments(READ_URL, ctx);
      expect(first.comments.map((c) => c.id)).toEqual(["cm1", "cm2", "cm3"]);
      expect(walkSpy).toHaveBeenCalledTimes(1);
      expect(posts).toBe(3);
      now += 5000;
      const second = await fresh.getComments(READ_URL, ctx);
      expect(walkSpy).toHaveBeenCalledTimes(1);
      expect(posts).toBe(4);
      expect(second.count).toBe(4);
      expect(second.comments.map((c) => c.id)).toEqual(["cm1", "cm2", "cm3", "cm4"]);
    } finally {
      spy.mockRestore();
    }
  });

  it("throws when a refresh with cached state fails", async () => {
    const chunk = 'createServerReference)("eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const firstPage = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":null,"total":1}}';
    let posts = 0;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          posts += 1;
          if (posts === 1) return ok(firstPage);
          return { ok: false, status: 500, text: "" };
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
      },
      "pg1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    await fresh.getComments(READ_URL, ctx);
    await expect(fresh.getComments(READ_URL, ctx)).rejects.toThrow(/فشل جلب التعليقات/);
  });

  it("after a post, a failing walk rejects instead of returning the embedded page", async () => {
    const chunk = 'x.createServerReference)("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",s.callServer,void 0,s.findSourceMapURL,"createCommentAction")'
      + 'x.createServerReference)("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const firstPage = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"اول","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":2,"reactions":{},"author":{"name":"az_xx"},"replies":[]}],"nextCursor":null,"total":1}}';
    let listPosts = 0;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          const action = init.headers && init.headers["Next-Action"];
          if (action === "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb") {
            listPosts += 1;
            if (listPosts === 1) return ok(firstPage);
            return { ok: false, status: 500, text: "" };
          }
          if (action === "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") {
            return ok('0:{"ok":true,"id":"new1"}');
          }
          return { ok: false, status: 404, text: "" };
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
      },
      "pg1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const initial = await fresh.getComments(READ_URL, ctx);
    expect(initial.comments.map((c) => c.id)).toEqual(["cm1"]);
    const posted = await fresh.postComment(READ_URL, { body: "hi", siteUserId: "u1" }, ctx);
    expect(posted.ok).toBe(true);
    await expect(fresh.getComments(READ_URL, ctx)).rejects.toThrow(/فشل جلب التعليقات/);
  });

  it("reloads HTML older than 10 seconds for the embedded fallback", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    let gets = 0;
    let now = 1700000000000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      const ctx = mockCtx({
        [READ_URL]: () => {
          gets += 1;
          return ok(CHAPTER_PAGE);
        }
      });
      await fresh.getCommentCount(READ_URL, ctx);
      expect(gets).toBe(1);
      now += 11000;
      const res = await fresh.getComments(READ_URL, ctx);
      expect(gets).toBe(2);
      expect(res.count).toBe(23);
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps the embedded page when follow-up chunks fail", async () => {
    const chunk = 'createServerReference)("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") return { ok: false, status: 500, text: "" };
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap9\\"};</script><script src="/_next/static/chunks/pg1.js"></script>' + CHAPTER_PAGE.slice(CHAPTER_PAGE.indexOf("<script>self")) + '</body></html>');
      },
      "pg1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.getComments(READ_URL, ctx);
    expect(res.count).toBe(23);
    expect(res.comments).toHaveLength(2);
  });

  it("maps 401/403 to auth-expired so the app reopens login", async () => {
    const chunk = 'createServerReference)("eeefff00011122",s.callServer,void 0,s.findSourceMapURL,"reactAction")';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") return { ok: false, status: 401, text: "" };
        return ok('<html><body><script src="/_next/static/chunks/abc123.js"></script></body></html>');
      },
      "abc123.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    await expect(fresh.voteComment(READ_URL, { commentId: "cm1", vote: 1, siteUserId: "u1" }, ctx))
      .rejects.toThrow(/truthnovel-auth-expired/);
  });

  it("rejects too-short comments with the site message", async () => {
    const fresh = loadExtension("site.truthnovel.js");
    const ctx = mockCtx({});
    await expect(fresh.postComment(READ_URL, { body: "x", siteUserId: "u1" }, ctx)).rejects.toThrow(/قصير/);
  });

  it("parses RSC Flight T-chunks inline before JSON and resolves $ref bodies", async () => {
    const longBody = "تعليق طويل جدا ".repeat(80).trim();
    const byteLenHex = Buffer.byteLength(longBody, "utf8").toString(16);
    const envelope = JSON.stringify({
      ok: true,
      data: {
        comments: [
          {
            id: "c_long",
            parentId: null,
            body: "$2",
            createdAt: "2026-12-25T12:00:00.000Z",
            reactionCount: 3,
            author: { name: "Reader" },
            replies: []
          }
        ],
        nextCursor: null,
        total: 1
      }
    });
    const rsc = `0:{"a":"$@1","q":"","i":false,"b":"test"}\n2:T${byteLenHex},${longBody}1:${envelope}\n`;
    const chunk = 'createServerReference)("cccccccccccccccccccccccccccccccc",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")';
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") return ok(rsc);
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap_rsc\\"};</script><script src="/_next/static/chunks/rsc1.js"></script></body></html>');
      },
      "rsc1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const res = await fresh.getComments(READ_URL, ctx);
    expect(res.count).toBe(1);
    expect(res.comments).toHaveLength(1);
    expect(res.comments[0].body).toBe(longBody);
  });

  it("forwards myVote from myReaction and updates cached votes in-place without re-walking", async () => {
    const chunk = 'x.createServerReference)("11111111111111111111111111111111",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")'
      + 'x.createServerReference)("22222222222222222222222222222222",s.callServer,void 0,s.findSourceMapURL,"reactAction")';
    const page = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"hi","createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":4,"myReaction":"LIKE","reactions":{"LIKE":4},"author":{"name":"a"},"replies":[]}],"nextCursor":null,"total":1}}';
    let listCalls = 0;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          const action = init.headers && init.headers["Next-Action"];
          if (action === "11111111111111111111111111111111") {
            listCalls += 1;
            return ok(page);
          }
          if (action === "22222222222222222222222222222222") {
            return ok('0:{"ok":true,"data":{"myReaction":null,"reactions":{"LIKE":3}}}');
          }
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap_v\\"};</script><script src="/_next/static/chunks/v1.js"></script></body></html>');
      },
      "v1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const first = await fresh.getComments(READ_URL, ctx);
    expect(first.comments[0].myVote).toBe(1);
    expect(listCalls).toBe(1);
    const voteRes = await fresh.voteComment(READ_URL, { commentId: "cm1", vote: 1, siteUserId: "u1" }, ctx);
    expect(voteRes).toEqual({ ok: true, likes: 3, liked: false });
    expect(listCalls).toBe(1);
  });

  it("discovers edit/delete actions, edits text/images in-place, and deletes from cache", async () => {
    const chunk = 'x.createServerReference)("11111111111111111111111111111111",s.callServer,void 0,s.findSourceMapURL,"listCommentsAction")'
      + 'x.createServerReference)("33333333333333333333333333333333",s.callServer,void 0,s.findSourceMapURL,"editCommentAction")'
      + 'x.createServerReference)("44444444444444444444444444444444",s.callServer,void 0,s.findSourceMapURL,"deleteCommentAction")'
      + 'x.createServerReference)("55555555555555555555555555555555",s.callServer,void 0,s.findSourceMapURL,"discardCommentImageAction")';
    const page = '0:{"ok":true,"data":{"comments":[{"id":"cm1","parentId":null,"body":"قديم","edited":false,"canEdit":true,"canDelete":true,"createdAt":"2026-10-27T14:46:14.335Z","replyCount":0,"reactionCount":1,"reactions":{"LIKE":1},"author":{"id":"u1","name":"a"},"image":{"url":"/media/comments/a.webp"},"replies":[]}],"nextCursor":null,"total":1}}';
    let lastEditBody = null;
    let lastDeleteBody = null;
    const ctx = mockCtx({
      [READ_URL]: (url, init) => {
        if (init && init.method === "POST") {
          const action = init.headers && init.headers["Next-Action"];
          if (action === "11111111111111111111111111111111") return ok(page);
          if (action === "33333333333333333333333333333333") {
            lastEditBody = JSON.parse(init.body);
            return ok('0:{"ok":true,"data":{"id":"cm1","body":"معدل"}}');
          }
          if (action === "44444444444444444444444444444444") {
            lastDeleteBody = JSON.parse(init.body);
            return ok('0:{"ok":true}');
          }
        }
        return ok('<html><body><script>var x={\\"chapterId\\":\\"chap_ed\\"};</script><script src="/_next/static/chunks/ed1.js"></script></body></html>');
      },
      "ed1.js": ok(chunk)
    });
    const fresh = loadExtension("site.truthnovel.js");
    const first = await fresh.getComments(READ_URL, ctx);
    expect(first.comments[0].authorId).toBe("u1");
    expect(first.comments[0].canEdit).toBe(true);
    expect(first.comments[0].canDelete).toBe(true);
    expect(first.comments[0].isEdited).toBe(false);

    const edited = await fresh.editComment(READ_URL, { commentId: "cm1", body: "معدل", removeImage: true, siteUserId: "u1" }, ctx);
    expect(edited).toEqual({ ok: true, id: "cm1", body: "معدل", isEdited: true, images: [] });
    expect(lastEditBody).toEqual([{ commentId: "cm1", body: "معدل", isSpoiler: false, imageId: null }]);

    const deleted = await fresh.deleteComment(READ_URL, { commentId: "cm1", siteUserId: "u1" }, ctx);
    expect(deleted).toEqual({ ok: true, id: "cm1", deleted: true });
    expect(lastDeleteBody).toEqual(["cm1"]);
  });

  it("decodes entities", async () => {
    expect(ext._decodeEntities("a&rlm;b")).toBe("a\u200Fb");
  });
});
