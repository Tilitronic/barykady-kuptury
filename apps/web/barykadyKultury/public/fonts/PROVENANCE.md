# FreeSans provenance & license (D-57)

Acquired 2026-10-27 by `scripts/build-fonts.sh`
(`scripts/fonts/build_freefont.py`). Rebuild: `pnpm fonts:build`.

D-57 (owner directive 2026-10-28) changed only the font family: FreeSans
replaces FreeSerif. D-40's self-hosting, subsetting, licensing and hard-gate
rationale is retained unchanged.

## Upstream

- Project: GNU FreeFont (FreeSans family), https://www.gnu.org/software/freefont/
- Artifact: `freefont-ttf-20120503.zip`
- URL: https://ftp.gnu.org/gnu/freefont/freefont-ttf-20120503.zip
- SHA-256: `7c85baf1bf82a1a1845d1322112bc6ca982221b484e3b3925022e25b5cae89af`
  (pinned in the build script and re-verified on every build. The upstream
  directory also carries `.sig` detached signatures; GPG verification was not
  performed in this lane — recorded as a gap, hash + TLS fetch are the
  integrity control here.)
- Faces used:
  - FreeSans.ttf (weight 400, declared as font-style: normal)
  - FreeSansBold.ttf (weight 700, declared as font-style: normal)
  - FreeSansOblique.ttf (weight 400, declared as font-style: italic)
- FreeSans ships no intermediate weights — type tokens are therefore
  restricted to 400/700 (no faux-bold, D-40). The oblique is a designed
  outline declared under `font-style: italic`, never a synthesized slant.
  `FreeSansBoldOblique.ttf` exists upstream but is not part of the shipped
  3-style shape; bold italic resolves to the real 400 oblique without
  synthesis.

## License

GPL-3.0-or-later **with the GNU font-embedding exception** (not OFL):

- `GPL-3.0.txt` — full license text, verbatim from the upstream archive
- `GNU-FONT-EMBEDDING-EXCEPTION.txt` — the exception notice, verbatim excerpt
- `AUTHORS.txt` — upstream author list, verbatim

The license texts are family-independent and come from the same pinned
archive; they are rewritten byte-identically, never re-downloaded from a
different source.

The distributed binaries are **subsets** (unaltered glyph outlines restricted
to the unicode ranges below) produced for web use — covered by the exception
for embedding; the subsetted sources remain under GPL.

## Build

Toolchain: fonttools==4.67.0 brotli==1.2.0 (uv ephemeral env); `pyftsubset`-equivalent API with `--flavor=woff2`
(brotli), layout features `kern, liga, ccmp, locl, mark, mkmk, calt`.

## Distributed artifacts

| file                               | size     | sha256                                                           |
| ---------------------------------- | -------- | ---------------------------------------------------------------- |
| `freesans-cyrillic-bold.woff2`     | 21,300 B | 9f79e80b65848c463e8a4cbe7dbe84c1f785bdf8bc355e5c5b990aa2c587f105 |
| `freesans-cyrillic-normal.woff2`   | 21,576 B | f5d5e31306f023b3b851d1854a5c81254ab51b7c5c28e7cbe2c25dc2240b5f27 |
| `freesans-cyrillic-oblique.woff2`  | 27,948 B | 626c413f88295275df3023c6a5a9de1ae049495e49ec6e296b96715088fd87e2 |
| `freesans-latin-bold.woff2`        | 41,144 B | 6eac7b0dd3f21ae5bb618d3b7327b699aeed396609d6fd90c9818e033e9e8131 |
| `freesans-latin-ext-bold.woff2`    | 75,208 B | 88b539e6535c78c8df8410eb9d29c33f860d611a00d9fd8a7a7d0575083fd9f1 |
| `freesans-latin-ext-normal.woff2`  | 88,052 B | f69b15694f7a009e4ad2c444758c8b1f33cdd7d2da990ff134176221387ac254 |
| `freesans-latin-ext-oblique.woff2` | 99,276 B | a8d950933d099a5e3b83ca6de4b130d2cb7e47686a0924d8bd90d666bb3937e3 |
| `freesans-latin-normal.woff2`      | 42,160 B | 887190751f923de82077c3fe7525781f0e48a66d477832ab5346f5e033b389c3 |
| `freesans-latin-oblique.woff2`     | 50,828 B | dc822395bb6d76c337ea4e40b64bf27b543798610c395cc6513e83d1a4a3e09a |

Unicode ranges (mirrored by `src/css/typography.css`, gated by
`src/shared/typography/__tests__/scale.test.ts`):

- latin: `U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD`
- latin-ext: `U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF`
- cyrillic: `U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116`

Hard gate: Ukrainian Ґґ Єє Іі Її and the full Polish set ąćęłńóśźż (+caps) are
asserted native in every source face AND present in every generated subset
that claims their range (see script header — a miss exits non-zero; no silent
substitution is allowed).
