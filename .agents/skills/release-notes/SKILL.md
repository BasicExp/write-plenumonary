---
name: release-notes
description: >-
  Maintain RELEASE_NOTES.md with concise, user-facing release notes for the
  current PR or upcoming version. Activate on every change that affects
  user-visible behavior, UI, or bug fixes, and whenever asked to open or update
  a PR (printing the current release notes in the response).
---

# Release Notes Maintenance Skill

This repository uses **`RELEASE_NOTES.md`** at the project root as the single source of truth for release notes published to:
1. The **GitHub Release** page (`### What's New` section, via `.github/workflows/release.yml`).
2. The **Desktop App in-app updater** (`latest.json`'s `notes` field, displayed in `src/components/UpdateBanner.tsx`).

## Core Rule: Describe the Final State, Not Iterations

`RELEASE_NOTES.md` must reflect the **most up-to-date description of changes for the current PR/version**, NOT a chronological log of back-and-forth tweaks or intermediate iterations.

- **Do**: Update, tighten, or replace an existing bullet when a feature in the current PR/version is refined or changed.
- **Do not**: Append a new bullet for every small tweak, follow-up fix to unreleased work, or intermediate design that was later replaced.
- **Do**: Write for end users (writers using *You Are Write*) in plain, clear language.
- **Do not**: Mention internal file paths, component names, function names, test counts, or pure refactors with no user-visible impact.

## When to Update `RELEASE_NOTES.md`

- **Every change**: All user-visible changes (features, UI adjustments, settings, shortcuts, bug fixes, or behavior changes) **must** include an updated `RELEASE_NOTES.md` as part of the change itself — do not leave it for later.
- When starting work on a **new** PR/version after the previous release has already been merged to `main`, replace the previous release's bullets with the new PR/version's changes.
- Skip updating `RELEASE_NOTES.md` only for purely internal changes (e.g., CI-only tweaks, docs-only edits, or invisible code refactors) that have no user-visible impact.

## Opening or Updating a PR

- Whenever the user asks to **open or update a PR**, verify that `RELEASE_NOTES.md` accurately reflects the final state of all user-facing changes in the branch, and **automatically print the full current contents of `RELEASE_NOTES.md`** alongside your response so the user can review it right away.

## Formatting Guidelines

Keep `RELEASE_NOTES.md` clean and compact so it renders well both on GitHub and inside the Desktop app's **What's New** modal:

```markdown
# Release Notes

- **Short feature title**: One or two concise sentences describing what changed for the user.
- **Another change**: Clear, user-facing description of the final behavior.
```

- Start with `# Release Notes` (CI automatically strips this top-level heading when injecting into GitHub Releases and `latest.json`).
- Use simple bullet points (`- ...`), **bold** lead-ins, *italics*, and inline `code` sparingly. Avoid complex Markdown tables or HTML so the desktop app modal renders cleanly.
- Aim for 3–8 concise bullets per release.
