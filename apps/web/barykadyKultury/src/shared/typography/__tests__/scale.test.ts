/**
 * T-007 — Type scale unit tests.
 *
 * WHY this test exists:
 * The brandbook anchors (DESIGN_SYSTEM.md §2) must be enforced mechanically so
 * a future edit to scale.ts cannot silently drift from the brandbook or from
 * typography.css. scale.ts is the single source of truth; these tests are the
 * contract between the TypeScript module and the CSS file.
 *
 * Review findings applied (rev-2, B):
 *   The gate now covers ALL 7 font-size tokens (not just display + body),
 *   plus all line-height, weight, and measure tokens. A future edit to
 *   scale.ts that is not mirrored in typography.css will fail this suite.
 *
 * D-57 (brand typeface → GNU FreeSans, owner directive 2026-10-28) keeps
 *   D-40's file inventory, weight literals and real-face invariants — 9 static
 *   faces, weights restricted to {400, 700}, a designed oblique declared as
 *   italic for <em>/fallback styles, and the brand-critical Polish + Ukrainian
 *   unicode ranges gated in CSS.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, beforeAll } from "vitest";
import {
  scale,
  lineHeights,
  weights,
  measure
} from "@/shared/typography/scale";

// ─── 1. Brandbook anchors ────────────────────────────────────────────────────

describe("type scale — brandbook anchors (DESIGN_SYSTEM.md §2, brandbook p.13–14)", () => {
  it("display desktop value equals 64px (brandbook anchor)", () => {
    expect(scale.display.desktop).toBe("64px");
  });

  it("section heading (h2) desktop value equals 34px (brandbook anchor)", () => {
    expect(scale.h2.desktop).toBe("34px");
  });

  it("body desktop value equals 16px (brandbook anchor)", () => {
    expect(scale.body.desktop).toBe("16px");
  });
});

// ─── 2. Monotonic scale at mobile and desktop ────────────────────────────────

/**
 * Parse the numeric pixel value from a string like "64px" → 64.
 * Throws if the string is not in `<number>px` form — a deliberate guard
 * against silent parse failures (e.g. a future change to rem units would
 * break this assertion rather than silently passing).
 */
function px(value: string): number {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (!match?.[1]) throw new Error(`Expected a px value, got: "${value}"`);
  return parseFloat(match[1]);
}

describe("type scale — monotonic at mobile design width (375 px)", () => {
  it("display > h1 > h2 > h3 > h4 > body > small", () => {
    expect(px(scale.display.mobile)).toBeGreaterThan(px(scale.h1.mobile));
    expect(px(scale.h1.mobile)).toBeGreaterThan(px(scale.h2.mobile));
    expect(px(scale.h2.mobile)).toBeGreaterThan(px(scale.h3.mobile));
    expect(px(scale.h3.mobile)).toBeGreaterThan(px(scale.h4.mobile));
    expect(px(scale.h4.mobile)).toBeGreaterThan(px(scale.body.mobile));
    expect(px(scale.body.mobile)).toBeGreaterThan(px(scale.small.mobile));
  });

  it("no two adjacent levels overlap at mobile", () => {
    const levels = [
      scale.display,
      scale.h1,
      scale.h2,
      scale.h3,
      scale.h4,
      scale.body,
      scale.small
    ];
    for (let i = 0; i < levels.length - 1; i++) {
      // Mobile value of each level must be strictly larger than the next.
      expect(px(levels[i]!.mobile)).toBeGreaterThan(px(levels[i + 1]!.mobile));
    }
  });
});

describe("type scale — monotonic at desktop design width (1280 px)", () => {
  it("display > h1 > h2 > h3 > h4 > body > small", () => {
    expect(px(scale.display.desktop)).toBeGreaterThan(px(scale.h1.desktop));
    expect(px(scale.h1.desktop)).toBeGreaterThan(px(scale.h2.desktop));
    expect(px(scale.h2.desktop)).toBeGreaterThan(px(scale.h3.desktop));
    expect(px(scale.h3.desktop)).toBeGreaterThan(px(scale.h4.desktop));
    expect(px(scale.h4.desktop)).toBeGreaterThan(px(scale.body.desktop));
    expect(px(scale.body.desktop)).toBeGreaterThan(px(scale.small.desktop));
  });
});

// ─── Shared CSS fixture ───────────────────────────────────────────────────────

const TYPOGRAPHY_CSS_PATH = join(process.cwd(), "src/css/typography.css");

// Helper: strip CSS comments and collapse whitespace for reliable contains()
// checks. This prevents comment-only appearances of a value from passing the
// assertion.
function strippedCss(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "") // remove /* ... */ comments
    .replace(/\s+/g, " ") // collapse whitespace
    .trim();
}

// ─── 3. Font file coverage in typography.css ─────────────────────────────────
//
// WHY: The font loading strategy must be proven, not assumed (T-007 scope).
// D-57 (following D-40) ships GNU FreeSans: three static styles-worth of faces
// (normal 400, bold 700, oblique 400) across three unicode-range subsets. This
// gate pins the distributed file inventory and the brand-critical unicode
// ranges inside the CSS so a future edit cannot silently drop Polish or
// Ukrainian coverage.

/** Extract @font-face blocks (comment-stripped) from the raw CSS source. */
function fontFaceBlocks(text: string): string[] {
  const withoutComments = text.replace(/\/\*[\s\S]*?\*\//g, "");
  return withoutComments.match(/@font-face\s*\{[^}]+\}/g) ?? [];
}

/** True when the block's unicode-range claims the codepoint. */
function unicodeRangeCovers(block: string, cp: number): boolean {
  const match = /unicode-range:\s*([^;]+);/.exec(block);
  if (!match?.[1]) return false;
  for (const token of match[1].split(",")) {
    const m = /^U\+([0-9A-F]+)(?:-([0-9A-F]+))?$/i.exec(token.trim());
    if (!m?.[1]) continue;
    const start = parseInt(m[1], 16);
    const end = m[2] ? parseInt(m[2], 16) : start;
    if (cp >= start && cp <= end) return true;
  }
  return false;
}

describe("typography.css — FreeSans subset coverage (D-57)", () => {
  let cssText = "";

  beforeAll(() => {
    cssText = readFileSync(TYPOGRAPHY_CSS_PATH, "utf-8");
  });

  const subsets = ["latin", "latin-ext", "cyrillic"] as const;
  // File-name style keys: the designed oblique is shipped as `oblique` but
  // declared under font-style: italic in typography.css (see the style test).
  const faces = ["normal", "bold", "oblique"] as const;

  for (const subset of subsets) {
    for (const face of faces) {
      it(`references freesans-${subset}-${face}.woff2`, () => {
        expect(cssText).toContain(`freesans-${subset}-${face}.woff2`);
      });
    }
  }

  it("declares exactly 9 @font-face rules (3 subsets × 3 faces)", () => {
    expect(fontFaceBlocks(cssText)).toHaveLength(9);
  });

  it("every @font-face declares the FreeSans family (no Inter/FreeSerif remnants)", () => {
    for (const block of fontFaceBlocks(cssText)) {
      expect(block).toMatch(/font-family:\s*"FreeSans"/);
      expect(block).not.toMatch(/Inter|FreeSerif/);
    }
  });

  it("every @font-face pins a real weight: 400 or 700 only (no faux-bold axis)", () => {
    // FreeSans ships static instances; a range like `font-weight: 100 900`
    // or an intermediate 500/600 would mean the browser picks a nearest
    // face and the design token no longer describes what renders.
    for (const block of fontFaceBlocks(cssText)) {
      const match = /font-weight:\s*([^;]+);/.exec(block);
      expect(match?.[1]?.trim()).toMatch(/^(400|700)$/);
    }
  });

  it("declares the designed oblique under font-style: italic (never synthesized)", () => {
    for (const block of fontFaceBlocks(cssText)) {
      expect(block).toMatch(/font-style:\s*(normal|italic);/);
    }
    const italics = fontFaceBlocks(cssText).filter(b =>
      /font-style:\s*italic/.test(b)
    );
    // <em> (reader + richText) and the card fallback styles use italic — the
    // designed oblique face must exist for every subset, never a synthesized
    // slant. The file is named `oblique`; the CSS keyword is `italic` so
    // existing markup keeps matching it.
    expect(italics).toHaveLength(3);
    for (const block of italics) {
      expect(block).toContain("-oblique.woff2");
    }
  });

  it("cyrillic subset claims the Ukrainian letters (U+0400-045F + Ґ U+0490-0491)", () => {
    const cyrillic = fontFaceBlocks(cssText).filter(b =>
      b.includes("freesans-cyrillic")
    );
    expect(cyrillic).toHaveLength(3);
    for (const block of cyrillic) {
      expect(block).toContain("U+0400-045F");
      expect(block).toContain("U+0490-0491");
    }
  });

  it("latin-ext subset claims the Polish Latin Ext-A range (U+0100-02BA)", () => {
    const latinExt = fontFaceBlocks(cssText).filter(b =>
      b.includes("freesans-latin-ext")
    );
    expect(latinExt.length).toBeGreaterThan(0);
    for (const block of latinExt) {
      expect(block).toContain("U+0100-02BA");
    }
  });

  it("unicode-ranges actually cover the brand-critical codepoints (D-57)", () => {
    // WHY parse the ranges instead of only asserting the range string: the
    // string can be right while a codepoint sits outside it. This pins the
    // exact Polish and Ukrainian letters the owner directive makes
    // non-negotiable, so a future range edit cannot silently drop one to a
    // system fallback (the binary gate already proves the glyphs exist).
    const blocks = fontFaceBlocks(cssText);
    const cases: [RegExp, number[]][] = [
      // ą ć ę ł ń ś ź ż + capitals
      [
        /freesans-latin-ext-(normal|bold|oblique)\.woff2/,
        [
          0x0105, 0x0107, 0x0119, 0x0142, 0x0144, 0x015b, 0x017a, 0x017c,
          0x0104, 0x0106, 0x0118, 0x0141, 0x0143, 0x015a, 0x0179, 0x017b
        ]
      ],
      // ó Ó — routed to the latin subset (NOT latin-ext)
      [/freesans-latin-(normal|bold|oblique)\.woff2/, [0x00f3, 0x00d3]],
      // Ґ ґ Є є І і Ї ї
      [
        /freesans-cyrillic-(normal|bold|oblique)\.woff2/,
        [0x0490, 0x0491, 0x0404, 0x0454, 0x0406, 0x0456, 0x0407, 0x0457]
      ]
    ];
    for (const [pattern, codepoints] of cases) {
      const matching = blocks.filter(b => pattern.test(b));
      expect(matching, `${pattern} must claim 3 styles`).toHaveLength(3);
      for (const block of matching) {
        for (const cp of codepoints) {
          expect(
            unicodeRangeCovers(block, cp),
            `U+${cp.toString(16).toUpperCase()} is not claimed by ${pattern}`
          ).toBe(true);
        }
      }
    }
  });

  it("all @font-face declarations use font-display: swap", () => {
    // Every @font-face block must opt into swap display (T-007 scope).
    const fontFaceBlocksParsed = fontFaceBlocks(cssText);
    expect(fontFaceBlocksParsed.length).toBeGreaterThan(0);
    for (const block of fontFaceBlocksParsed) {
      expect(block).toContain("font-display: swap");
    }
  });

  it("does not reference fonts.googleapis.com or fonts.gstatic.com (no third-party CDN)", () => {
    expect(cssText).not.toMatch(/fonts\.(googleapis|gstatic)\.com/i);
  });
});

// ─── 4. CSS custom properties — ALL font sizes gate (rev-2 finding B) ────────
//
// WHY all 7 (not just display + body):
//   scale.ts claims to be the source of truth. Gating only 2 of 7 leaves 5
//   sizes free to drift silently. This gate makes drift mechanically impossible
//   for every token.

describe("typography.css — ALL --font-size-* tokens match scale.ts (rev-2 gate)", () => {
  let css = "";

  beforeAll(() => {
    css = strippedCss(readFileSync(TYPOGRAPHY_CSS_PATH, "utf-8"));
  });

  const cases: [keyof typeof scale, string][] = [
    ["display", "--font-size-display"],
    ["h1", "--font-size-h1"],
    ["h2", "--font-size-h2"],
    ["h3", "--font-size-h3"],
    ["h4", "--font-size-h4"],
    ["body", "--font-size-body"],
    ["small", "--font-size-small"]
  ];

  for (const [level, prop] of cases) {
    it(`${prop} equals scale.${level}.fluid`, () => {
      expect(css).toContain(`${prop}: ${scale[level].fluid}`);
    });
  }
});

// ─── 5. CSS custom properties — line-heights, weights, measure gate ───────────

describe("typography.css — line-height tokens match scale.ts lineHeights", () => {
  let css = "";

  beforeAll(() => {
    css = strippedCss(readFileSync(TYPOGRAPHY_CSS_PATH, "utf-8"));
  });

  it("--line-height-display equals lineHeights.display", () => {
    expect(css).toContain(`--line-height-display: ${lineHeights.display}`);
  });

  it("--line-height-heading equals lineHeights.heading", () => {
    expect(css).toContain(`--line-height-heading: ${lineHeights.heading}`);
  });

  it("--line-height-body equals lineHeights.body", () => {
    expect(css).toContain(`--line-height-body: ${lineHeights.body}`);
  });

  it("--line-height-small equals lineHeights.small", () => {
    expect(css).toContain(`--line-height-small: ${lineHeights.small}`);
  });
});

describe("typography.css — font-weight tokens match scale.ts weights", () => {
  let css = "";

  beforeAll(() => {
    css = strippedCss(readFileSync(TYPOGRAPHY_CSS_PATH, "utf-8"));
  });

  it("--font-weight-display equals weights.display (400 — D-40: real Regular, size-led display)", () => {
    expect(css).toContain(`--font-weight-display: ${weights.display}`);
  });

  it("--font-weight-heading equals weights.heading (700 — real Bold)", () => {
    expect(css).toContain(`--font-weight-heading: ${weights.heading}`);
  });

  it("--font-weight-h4 equals weights.h4 (700 — D-40: real Bold, no Semi axis)", () => {
    expect(css).toContain(`--font-weight-h4: ${weights.h4}`);
  });

  it("--font-weight-body equals weights.body (400 — Regular)", () => {
    expect(css).toContain(`--font-weight-body: ${weights.body}`);
  });

  it("--font-weight-small equals weights.small (400 — Regular)", () => {
    expect(css).toContain(`--font-weight-small: ${weights.small}`);
  });
});

// ─── 5b. D-40 weight contract (literal, not just CSS↔TS mirroring) ───────────
//
// WHY literals: the mirror gate above proves CSS and scale.ts agree, but both
// could agree on a value FreeSans cannot render. GNU FreeSans ships exactly
// two weights (Regular 400, Bold 700) — any intermediate token (500, 600)
// would silently re-map to a neighbour face, making the token a lie about what
// renders ("faux" hierarchy). D-40 therefore freezes the token vocabulary to
// the real faces and rebuilds hierarchy through size/tracking instead.

describe("scale.ts — D-40/D-57 real-face weight contract", () => {
  it("display is 400 — Medium (500) does not exist in FreeSans; dominance via size", () => {
    expect(weights.display).toBe(400);
  });

  it("h4 is 700 — Semi-bold (600) does not exist; h3/h4 separate by size (24/20 px)", () => {
    expect(weights.h4).toBe(700);
  });

  it("every weight token is a face the build actually ships (400 or 700)", () => {
    for (const [name, value] of Object.entries(weights)) {
      expect(
        [400, 700],
        `weights.${name} = ${value} has no real face`
      ).toContain(value);
    }
  });
});

describe("typography.css — measure token matches scale.ts measure", () => {
  let css = "";

  beforeAll(() => {
    css = strippedCss(readFileSync(TYPOGRAPHY_CSS_PATH, "utf-8"));
  });

  it("--prose-measure equals measure.prose (68ch)", () => {
    expect(css).toContain(`--prose-measure: ${measure.prose}`);
  });
});

// ─── 6. Element layer and utility classes present ────────────────────────────
//
// WHY: A1 review finding requires bare h1–h4, p, small to receive scale tokens.
// These tests confirm the element rules exist in the CSS (structural presence).

describe("typography.css — base element layer present (A1 review finding)", () => {
  let cssText = "";

  beforeAll(() => {
    cssText = readFileSync(TYPOGRAPHY_CSS_PATH, "utf-8");
  });

  it("h1 rule applies --font-size-h1", () => {
    expect(cssText).toContain("font-size: var(--font-size-h1)");
  });

  it("h2 rule applies --font-size-h2", () => {
    expect(cssText).toContain("font-size: var(--font-size-h2)");
  });

  it("h3 rule applies --font-size-h3", () => {
    expect(cssText).toContain("font-size: var(--font-size-h3)");
  });

  it("h4 rule applies --font-size-h4 and --font-weight-h4 explicitly (A2, A4)", () => {
    expect(cssText).toContain("font-size: var(--font-size-h4)");
    expect(cssText).toContain("font-weight: var(--font-weight-h4)");
  });

  it("p rule applies --font-size-body", () => {
    expect(cssText).toContain("font-size: var(--font-size-body)");
  });

  it("small rule applies --font-size-small", () => {
    expect(cssText).toContain("font-size: var(--font-size-small)");
  });

  it(".text-display utility applies --font-size-display (hero/display usage)", () => {
    expect(cssText).toContain(".text-display");
    expect(cssText).toContain("font-size: var(--font-size-display)");
  });

  it(".prose utility applies --prose-measure (NOT on bare <p>)", () => {
    expect(cssText).toContain(".prose");
    expect(cssText).toContain("max-width: var(--prose-measure)");
  });
});
