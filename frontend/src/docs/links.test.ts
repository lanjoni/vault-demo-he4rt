import { readFile } from "node:fs/promises";
import { join } from "node:path";
import GithubSlugger from "github-slugger";
import { marked } from "marked";
import { expect, test } from "vitest";
import { sections } from "./links";

test.each(Object.entries(sections))(
  "%s links to a guide heading",
  async (_, link) => {
    const [file, fragment] = link.split("#");
    if (!file || !fragment)
      throw new Error(`Missing file or heading in ${link}`);
    expect(file).toMatch(/^\d{2}-[a-z0-9-]+\.md$/);

    const markdown = await readFile(
      join(process.cwd(), "../docs", file),
      "utf8",
    );
    const template = document.createElement("template");
    template.innerHTML = await marked.parse(markdown);
    const slugger = new GithubSlugger();
    const anchors = Array.from(
      template.content.querySelectorAll("h1, h2, h3, h4, h5, h6"),
      (heading) => slugger.slug(heading.textContent ?? ""),
    );

    expect(anchors, link).toContain(decodeURIComponent(fragment));
  },
);
