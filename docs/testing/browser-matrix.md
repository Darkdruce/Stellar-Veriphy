# Browser and Assistive Technology Compatibility Matrix

This document defines the supported browser and assistive technology combinations for critical workflows, lists known exceptions, and maps each combination to the Playwright projects that exercise it in CI.

It is the reference for compatibility decisions and for triaging platform-specific test failures.

## Supported Browsers

| Browser | Minimum supported version | Playwright project | Coverage notes |
| --- | --- | --- | --- |
| Chromium (desktop) | Last 2 stable releases | `chromium` | Primary development target; full critical-workflow suite. |
| Firefox (desktop) | Last 2 stable releases | `firefox` | Full critical-workflow suite. |
| WebKit / Safari (desktop) | Safari 16+ (macOS 13+) | `webkit` | Full critical-workflow suite; WebKit build approximates Safari. |
| Chrome (Android) | Last 2 stable releases | `mobile-chrome` | Mobile viewport + touch emulation; critical workflows only. |
| Safari (iOS) | iOS 16+ | `mobile-safari` | Mobile viewport + touch emulation; critical workflows only. |
| Real devices (BrowserStack) | Current OS + browser pairs | `browserstack-*` | Smoke + critical workflows on physical devices; runs on the nightly schedule. |

### Version policy

- **Desktop:** the last two stable releases of Chromium, Firefox, and Safari are supported. Older versions are best-effort.
- **Mobile:** the last two stable releases of Chrome on Android and Safari on iOS are supported.
- **Real devices:** BrowserStack coverage tracks the current OS/browser pairs configured in `frontend/playwright.config.ts`; the device list is reviewed each quarter.
- **Unsupported:** Internet Explorer, legacy Edge (EdgeHTML), and any browser without ES2020 support are explicitly out of scope.

## Supported Assistive Technology Combinations

| Assistive technology | Combination | Playwright project / mechanism | Critical workflows covered |
| --- | --- | --- | --- |
| Screen readers | NVDA + Firefox (Windows) | `firefox` + `@axe-core/playwright` assertions | Sign-in, primary navigation, form submission, error announcements |
| Screen readers | JAWS + Chrome (Windows) | `chromium` + `@axe-core/playwright` assertions | Sign-in, primary navigation, form submission |
| Screen readers | VoiceOver + Safari (macOS/iOS) | `webkit`, `mobile-safari` + `@axe-core/playwright` assertions | Sign-in, primary navigation, form submission |
| Keyboard-only | Tab/Shift+Tab, Enter, Space, Escape, arrow keys | `chromium`, `firefox`, `webkit` keyboard-navigation specs | All critical workflows; focus order and visible focus indicators |
| Zoom / reflow | 200% browser zoom, 400% reflow (320 CSS px) | `chromium` viewport + zoom specs | Layout integrity, no horizontal scrolling, no clipped controls |
| Reduced motion | `prefers-reduced-motion: reduce` | `chromium` emulation | Animations and transitions disabled where required |

Automated checks cover structural accessibility (roles, names, contrast, landmarks) and keyboard operability. Manual screen-reader passes are still required before release for the workflows listed above; see the accessibility testing checklist in `docs/testing/`.

## Known Exceptions

| ID | Platform / combination | Affected workflow | Description | Status / workaround |
| --- | --- | --- | --- | --- |
| EX-01 | WebKit (desktop) | File upload | Drag-and-drop file upload is not exercised in WebKit; the picker path is used instead. | Accepted; picker path covered in `webkit`. |
| EX-02 | `mobile-safari` | Data tables | Sticky table headers are disabled below 768px to avoid iOS scroll jank. | Accepted; documented in component notes. |
| EX-03 | Firefox | Date inputs | Native date picker styling differs; visual snapshots are skipped for date fields. | Accepted; functional assertions still run. |
| EX-04 | BrowserStack real devices | Visual regression | Pixel-diff snapshots are not run on real devices due to device rendering variance. | Accepted; smoke + functional assertions only. |
| EX-05 | Chromium | 400% reflow | A known horizontal overflow in the legacy settings panel is tracked separately. | Open; excluded from the reflow spec until fixed. |

New exceptions must be added here with an ID, the affected platform, the workflow, and a status. Exceptions without an owner or review date should be raised in the compatibility review.

## Automated Platform-Specific Failure Summary

The Playwright configuration in `frontend/playwright.config.ts` enables a custom reporter that emits a **platform-specific failure summary** after each run. The summary groups failures by Playwright project (browser/device) so that regressions isolated to a single platform are immediately visible.

- **Output location:** `frontend/test-results/platform-failures.json` (and a human-readable summary in the CI job log).
- **Contents:** per-project failure counts, failing spec files, and the first error message for each failure.
- **Usage:** CI surfaces the summary as a job annotation; a failure that appears in only one project is flagged as platform-specific and linked to this matrix for triage.

When a platform-specific failure is confirmed as an environment limitation rather than a product bug, record it in the **Known Exceptions** table above and reference the exception ID in the test's skip reason.

## Playwright Projects Reference

The projects below are defined in `frontend/playwright.config.ts`:

- `chromium` — desktop Chromium, full critical-workflow suite.
- `firefox` — desktop Firefox, full critical-workflow suite.
- `webkit` — desktop WebKit/Safari, full critical-workflow suite.
- `mobile-chrome` — Chrome on Android emulation, critical workflows.
- `mobile-safari` — Safari on iOS emulation, critical workflows.
- `browserstack-*` — real-device projects, smoke + critical workflows (nightly).

## Related Documentation

- Contribution guidance: `CONTRIBUTING.md` (links to this matrix under testing requirements).
- Testing overview: `docs/testing/README.md`.
- Accessibility checklist: `docs/testing/accessibility.md`.
- Playwright configuration: `frontend/playwright.config.ts`.