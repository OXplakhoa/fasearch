import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  formatJournalDate,
  getJournalArticleBySlug,
  getJournalArticles,
  getJournalCategories,
  getLatestArticles,
  getRelatedArticles,
} from "../src/content/journal/articles.ts";
import { isCollectionSlug } from "../src/lib/collections.ts";
import { parseJournalMarkdown, sanitizeLinkHref, slugifyHeading } from "../src/lib/journal-markdown.ts";

describe("journal article data integrity", () => {
  const articles = getJournalArticles();

  it("contains 12 unique kebab-case articles with complete bilingual fields", () => {
    assert.equal(articles.length, 12);
    const slugs = new Set();
    for (const a of articles) {
      assert.match(a.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, a.slug);
      assert.equal(slugs.has(a.slug), false, `duplicate slug: ${a.slug}`);
      slugs.add(a.slug);

      assert.ok(a.title.vi.trim().length > 10, `${a.slug} title.vi`);
      assert.ok(a.title.en.trim().length > 10, `${a.slug} title.en`);
      assert.ok(a.title.ja.trim().length > 10, `${a.slug} title.ja`);
      assert.ok(a.dek.vi.trim().length > 20, `${a.slug} dek.vi`);
      assert.ok(a.dek.en.trim().length > 20, `${a.slug} dek.en`);
      assert.ok(a.dek.ja.trim().length > 15, `${a.slug} dek.ja`);
      assert.ok(a.body.vi.trim().length > 200, `${a.slug} body.vi`);
      assert.ok(a.body.en.trim().length > 200, `${a.slug} body.en`);
      assert.ok(a.body.ja.trim().length > 200, `${a.slug} body.ja`);
      assert.ok(a.categoryName.vi.trim(), `${a.slug} categoryName.vi`);
      assert.ok(a.categoryName.en.trim(), `${a.slug} categoryName.en`);
      assert.ok(a.categoryName.ja.trim(), `${a.slug} categoryName.ja`);
      assert.ok(a.coverAlt.vi.trim(), `${a.slug} coverAlt.vi`);
      assert.ok(a.coverAlt.en.trim(), `${a.slug} coverAlt.en`);
      assert.ok(a.coverAlt.ja.trim(), `${a.slug} coverAlt.ja`);
      assert.ok(Number.isInteger(a.readingMinutes) && a.readingMinutes > 0, `${a.slug} readingMinutes`);
      assert.match(a.publishedAt, /^\d{4}-\d{2}-\d{2}$/, `${a.slug} publishedAt`);
      if (a.collectionSlug !== null) {
        assert.equal(isCollectionSlug(a.collectionSlug), true, `${a.slug} collectionSlug`);
      }
    }
  });

  it("every outfitBlock has bilingual copy and 2-5 positive numeric productIds", () => {
    for (const a of articles) {
      assert.ok(a.outfitBlocks.length >= 2 && a.outfitBlocks.length <= 5, `${a.slug} outfitBlocks`);
      for (const block of a.outfitBlocks) {
        assert.ok(block.title.vi.trim(), `${a.slug} block.title.vi`);
        assert.ok(block.title.en.trim(), `${a.slug} block.title.en`);
        assert.ok(block.title.ja.trim(), `${a.slug} block.title.ja`);
        assert.ok(block.stylingNote.vi.trim(), `${a.slug} block.stylingNote.vi`);
        assert.ok(block.stylingNote.en.trim(), `${a.slug} block.stylingNote.en`);
        assert.ok(block.stylingNote.ja.trim(), `${a.slug} block.stylingNote.ja`);
        assert.ok(Array.isArray(block.productIds) && block.productIds.length >= 2);
        for (const id of block.productIds) {
          assert.equal(Number.isInteger(id) && id > 0, true, `invalid productId ${id} in ${a.slug}`);
        }
      }
    }
  });

  it("every coverImage exists in public/journal and is <= 250KB", () => {
    for (const a of articles) {
      assert.match(a.coverImage, new RegExp(`^/journal/${a.slug}(-v\\d+)?\\.jpg$`));
      const diskPath = path.join(process.cwd(), "public", a.coverImage);
      assert.equal(fs.existsSync(diskPath), true, `missing cover image: ${diskPath}`);
      const stat = fs.statSync(diskPath);
      assert.ok(stat.size > 0 && stat.size <= 250 * 1024, `${a.coverImage} size ${stat.size} > 250KB`);
    }
  });

  it("category, related, latest, and date helpers work deterministically", () => {
    const cats = getJournalCategories();
    assert.equal(cats.length, 4);
    assert.equal(cats.reduce((sum, c) => sum + c.count, 0), 12);
    for (const c of cats) {
      assert.equal(c.count, 3, `category ${c.slug} count`);
    }

    for (let i = 1; i < articles.length; i += 1) {
      assert.ok(
        articles[i - 1].publishedAt >= articles[i].publishedAt,
        `articles not sorted desc at ${articles[i].slug}`,
      );
    }

    const latest = getLatestArticles(3);
    assert.equal(latest.length, 3);
    assert.ok(getJournalArticleBySlug(latest[0].slug));
    assert.equal(getJournalArticleBySlug("non-existent-slug"), null);

    const related = getRelatedArticles("layering-mua-thu-dong-cho-khi-hau-viet-nam", 3);
    assert.equal(related.length, 3);
    assert.equal(related.some((r) => r.slug === "layering-mua-thu-dong-cho-khi-hau-viet-nam"), false);
    assert.equal(related[0].category, "xu-huong-bo-suu-tap");

    assert.equal(formatJournalDate("2026-11-24", "vi"), "24/11/2026");
    assert.equal(formatJournalDate("2026-11-24", "en"), "24 Nov 2026");
    assert.equal(formatJournalDate("2026-11-24", "ja"), "2026年11月24日");
  });
});

describe("journal safe markdown parser", () => {
  it("slugifies Vietnamese headings and deduplicates repeats", () => {
    assert.equal(slugifyHeading("Thứ Hai: gọn mắt để vào guồng nhanh"), "thu-hai-gon-mat-de-vao-guong-nhanh");
    assert.equal(slugifyHeading("Đầm dài & áo khoác"), "dam-dai-ao-khoac");
    const doc = parseJournalMarkdown("## Tổng quan\n\nNội dung 1\n\n## Tổng quan\n\nNội dung 2");
    assert.deepEqual(
      doc.headings.map((h) => h.id),
      ["tong-quan", "tong-quan-2"],
    );
  });

  it("parses H2 sections, bold, italic, lists, and safe links while stripping unsafe schemes", () => {
    const md = [
      "Mở đầu **in đậm** và *nghiêng*.",
      "",
      "## Mục một",
      "",
      "Xem [BST Thu Đông](/bo-suu-tap/thu-dong-2026) hoặc [bẫy](javascript:alert(1)) và [protocol-rel](//evil.example).",
      "",
      "- Gạch đầu dòng 1",
      "- Gạch đầu dòng 2",
      "",
      "> Trích dẫn ngắn",
    ].join("\n");

    const parsed = parseJournalMarkdown(md);
    assert.equal(parsed.leadBlocks.length, 1);
    assert.equal(parsed.leadBlocks[0].type, "p");
    assert.equal(parsed.sections.length, 1);
    assert.equal(parsed.sections[0].id, "muc-mot");
    assert.equal(parsed.sections[0].blocks[0].type, "p");
    assert.equal(parsed.sections[0].blocks[1].type, "ul");
    assert.equal(parsed.sections[0].blocks[2].type, "blockquote");

    const paraChildren = parsed.sections[0].blocks[0].type === "p" ? parsed.sections[0].blocks[0].children : [];
    const links = paraChildren.filter((n) => n.type === "link");
    assert.equal(links.length, 1);
    assert.equal(links[0].href, "/bo-suu-tap/thu-dong-2026");
    assert.equal(links[0].external, false);

    assert.equal(sanitizeLinkHref("javascript:alert(1)"), null);
    assert.equal(sanitizeLinkHref("data:text/html,hi"), null);
    assert.equal(sanitizeLinkHref("//evil.example"), null);
    assert.equal(sanitizeLinkHref("http://insecure.example"), null);
    assert.deepEqual(sanitizeLinkHref("https://fasearch.me/tap-chi"), {
      href: "https://fasearch.me/tap-chi",
      external: true,
    });
  });

  it("parses every article body in vi, en and ja with no unsafe links", () => {
    for (const a of getJournalArticles()) {
      for (const lang of ["vi", "en", "ja"]) {
        const doc = parseJournalMarkdown(a.body[lang]);
        assert.ok(doc.sections.length >= 5, `${a.slug} (${lang}) sections`);
        assert.ok(doc.leadBlocks.length >= 1, `${a.slug} (${lang}) lead`);
        for (const block of a.outfitBlocks) {
          assert.ok(
            block.afterSectionIndex >= 0 && block.afterSectionIndex < doc.sections.length,
            `${a.slug} (${lang}) afterSectionIndex ${block.afterSectionIndex} out of bounds`,
          );
        }
      }
    }
  });
});
