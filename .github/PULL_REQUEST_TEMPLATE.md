## Summary

<!-- Briefly describe what this PR adds or fixes and why. -->

## Related Issue / Discussion

<!-- Closes #... -->

## Checklist

- [ ] No external npm packages or Node.js builtins (`fs`, `path`, `Buffer`, `process.env`, `setTimeout`) imported inside `tgcloud/`
- [ ] All local imports inside `tgcloud/` are relative and end in `.js`
- [ ] User-facing messages go through `lib/outbound/sender.js` (only `ackCallback` / `ackPreCheckout` bypass) and escape HTML via `escapeHtml()`
- [ ] Callback payloads use `encodeCallback()` (<= 64 bytes) and verify ownership where applicable
- [ ] Added or updated offline tests in `tests/` (`npm run check && npm test` passes)
- [ ] Updated `docs/CHANGELOG.md` (`[Unreleased]`) and `docs/code-map/CODE_MAP.md` (if files/symbols changed)
