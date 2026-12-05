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
