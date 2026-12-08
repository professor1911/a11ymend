# Test fixtures

Small HTML pages, each with one known accessibility issue, used by the test suite.

| File                    | Expected axe-core rule                                                                                                                              | Tags needed                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `clean.html`            | none                                                                                                                                                | default                                            |
| `missing-alt.html`      | `image-alt` (2 elements)                                                                                                                            | default                                            |
| `unlabelled-input.html` | `label`                                                                                                                                             | default                                            |
| `low-contrast.html`     | `color-contrast`                                                                                                                                    | default                                            |
| `empty-link.html`       | `link-name`                                                                                                                                         | default                                            |
| `heading-order.html`    | `heading-order`                                                                                                                                     | `best-practice` (not a WCAG rule in axe)           |
| `repeated.html`         | `label-content-name-mismatch` (4 rows in one group + 1 link in another), `link-name` inside `.leaflet-control-container`                            | default; use `ignoreThirdParty` to drop the widget |
| `images.html`           | `image-alt` ×6: 4 decorative (1×1 file, 1×1 attributes, 600×2 border, `blank_5x5.gif`), 2 content (photo, tiny image that is a link's only content) | default                                            |

## `site/`: a mini-site for multi-page tests

Served by a local HTTP server in the tests (`serveSite()` in `packages/core/test/helpers.ts`), which replaces `{{ORIGIN}}` in `.xml` files and serves `x.gz` as `x` gzipped.

- Every page shares a header with two known issues: a logo image without alt text (inside a link, so the link has no name either) and a search icon link with no name. These must come out as site-level groups on every page.
- `contact.html` adds an unlabelled input (on one page only).
- `index.html` links to pages a crawler must skip: `private/` (disallowed in `robots.txt`), `logout`, `cart/add`, `newsletter/unsubscribe`, a PDF, `mailto:`, a fragment and another origin. It also links to `missing.html` (404) and to `products.html?id=1` and `?id=2` (one page per path, unless `keepQuery`).
- `blog/` is a chain of links four levels deep, for `maxDepth`.
- `sitemap.xml` lists pages, including a disallowed one, a missing one and one on another origin. `sitemap-index.xml` points to `sitemap.xml.gz`.

