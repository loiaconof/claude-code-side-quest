## What this changes



## How it was checked

- [ ] `claude plugin validate . --profile directory` passes
- [ ] `claude plugin test .` passes
- [ ] Tried in a session started with `claude --plugin-dir .` (say which terminal or surface)

## Checklist

- [ ] The title follows Conventional Commits (`feat: …`, `fix: …`, `docs: …`)
- [ ] Everything is written in English
- [ ] Versions and `CHANGELOG.md` are untouched: release-please updates them
- [ ] New `$.state` values are declared in `types/index.d.ts`
