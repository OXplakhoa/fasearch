export type InlineNode =
  | { type: "text"; text: string }
  | { type: "strong"; children: InlineNode[] }
  | { type: "em"; children: InlineNode[] }
  | { type: "link"; label: string; href: string; external: boolean };

export type MarkdownBlock =
  | { type: "p"; children: InlineNode[] }
  | { type: "h3"; id: string; children: InlineNode[] }
  | { type: "ul" | "ol"; items: InlineNode[][] }
  | { type: "blockquote"; children: InlineNode[] };

export type MarkdownSection = {
  id: string;
  heading: string;
  blocks: MarkdownBlock[];
};

export type ParsedJournalDocument = {
  leadBlocks: MarkdownBlock[];
  sections: MarkdownSection[];
  headings: Array<{ id: string; text: string }>;
};

export function slugifyHeading(text: string): string {
  const normalized = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "section";
}

export function sanitizeLinkHref(raw: string): { href: string; external: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { href: trimmed, external: false };
  }
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:") {
        return { href: parsed.toString(), external: true };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function parseInline(input: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let cursor = 0;

  const pushText = (text: string) => {
    if (!text) return;
    const prev = nodes[nodes.length - 1];
    if (prev && prev.type === "text") {
      prev.text += text;
    } else {
      nodes.push({ type: "text", text });
    }
  };

  while (cursor < input.length) {
    // 1. Markdown link: [label](href)
    if (input[cursor] === "[") {
      const closeBracket = input.indexOf("]", cursor + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === "(") {
        const closeParen = input.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          const label = input.slice(cursor + 1, closeBracket);
          const rawHref = input.slice(closeBracket + 2, closeParen);
          const safe = sanitizeLinkHref(rawHref);
          if (safe && label.trim()) {
            nodes.push({ type: "link", label, href: safe.href, external: safe.external });
          } else {
            pushText(label);
          }
          cursor = closeParen + 1;
          continue;
        }
      }
    }

    // 2. Bold: **text**
    if (input.startsWith("**", cursor)) {
      const close = input.indexOf("**", cursor + 2);
      if (close !== -1 && close > cursor + 2) {
        const inner = input.slice(cursor + 2, close);
        nodes.push({ type: "strong", children: parseInline(inner) });
        cursor = close + 2;
        continue;
      }
    }

    // 3. Italic: *text* (not **)
    if (input[cursor] === "*" && input[cursor + 1] !== "*") {
      const close = input.indexOf("*", cursor + 1);
      if (close !== -1 && close > cursor + 1 && input[close - 1] !== " ") {
        const inner = input.slice(cursor + 1, close);
        nodes.push({ type: "em", children: parseInline(inner) });
        cursor = close + 1;
        continue;
      }
    }

    // Advance plain text to the next potential token
    const nextLink = input.indexOf("[", cursor + 1);
    const nextStar = input.indexOf("*", cursor + 1);
    const candidates = [nextLink, nextStar].filter((idx) => idx !== -1);
    const nextStop = candidates.length > 0 ? Math.min(...candidates) : input.length;
    pushText(input.slice(cursor, nextStop));
    cursor = nextStop;
  }

  return nodes;
}

function makeUniqueSlugger() {
  const counts = new Map<string, number>();
  return (heading: string): string => {
    const base = slugifyHeading(heading);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };
}

function parseBlocks(lines: string[], uniqueId: (text: string) => string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    // H3 heading
    if (line.startsWith("### ")) {
      const text = line.slice(4).trim();
      if (text) {
        blocks.push({ type: "h3", id: uniqueId(text), children: parseInline(text) });
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2).trim());
        i += 1;
      }
      blocks.push({ type: "blockquote", children: parseInline(quoteLines.join(" ")) });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(line)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(parseInline(lines[i].trim().replace(/^[-*]\s+/, "")));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(parseInline(lines[i].trim().replace(/^\d+\.\s+/, "")));
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraph (collect contiguous non-empty, non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith("### ") ||
        cur.startsWith("> ") ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "p", children: parseInline(paraLines.join(" ")) });
    }
  }

  return blocks;
}

export function parseJournalMarkdown(markdown: string): ParsedJournalDocument {
  const uniqueId = makeUniqueSlugger();
  const rawLines = markdown.replace(/\r\n/g, "\n").split("\n");

  const leadLines: string[] = [];
  const rawSections: Array<{ heading: string; lines: string[] }> = [];
  let current: { heading: string; lines: string[] } | null = null;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("## ")) {
      const heading = trimmed.slice(3).trim();
      if (heading) {
        current = { heading, lines: [] };
        rawSections.push(current);
        continue;
      }
    }
    if (current) {
      current.lines.push(line);
    } else {
      leadLines.push(line);
    }
  }

  const leadBlocks = parseBlocks(leadLines, uniqueId);
  const headings: Array<{ id: string; text: string }> = [];
  const sections: MarkdownSection[] = rawSections.map((sec) => {
    const id = uniqueId(sec.heading);
    headings.push({ id, text: sec.heading });
    return {
      id,
      heading: sec.heading,
      blocks: parseBlocks(sec.lines, uniqueId),
    };
  });

  return { leadBlocks, sections, headings };
}
