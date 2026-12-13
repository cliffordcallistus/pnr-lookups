# MyPOI v5

## Open RI and import into MyPOI

Extract the branch ZIP. Keep the matching RI.html and MyPOI.html together in any folder.
Open `mypoi-v5/RI.html`, analyse a fictional PNR for testing, select a passenger,
and click **Proceed to POI**. RI opens the matching `MyPOI.html` and confirms
delivery once the populated form is ready. **Show imported PNR** reveals the
original text. Each window can then be edited independently. For direct entry,
open `mypoi-v5/MyPOI.html`.


Use `mypoi-v5/MyPOI.html` for v5. Keep it separate from v4 and the BM edition. The HTML follows `mypoi-v5/mypoi-v5/engine-latest.json` in the GitHub repository. The manifest pins a Git commit and SHA-384 digests for the versioned engine, worker entry point, lookups and templates. All MyPOI release downloads use `mypoi-v5/` within that commit. The HTML keeps one release for each open page and reports missing or invalid downloads. Close and reopen it to pick up a pointer change.

Maintain the form and officer interactions in `MyPOI.html`. Maintain the loader in `release-loader.js`, generic parsing in `engine/`, and existing v5 analysis and factual checks in `worker-entry.js`. The worker runs without network, page DOM or clipboard access. See `RULES.md` for inherited parser behavior and reference-data provenance.

## CMS bookmarklet

Copy the entire line from [CMS-bookmarklet.txt](CMS-bookmarklet.txt) into the URL field of a browser bookmark, including the `javascript:` prefix. The bookmarklet uses the existing MyPOI clipboard protocol. Keep internal form copies, fixtures and locally configured variants private. Use fictional passenger data in repository tests. The existing workplace port and officer services are external to this release and are mocked in Edge.

## AU email distribution

The repository HTML leaves the AU email configuration empty. For a private office copy, populate the `auEmail` object with the approved `to`, `cc`, `subject`, `intro` and `purpose` values. Keep that configured HTML and the generated workplace bookmarklet in the approved private workspace. Use the same conflicts from the HTML when regenerating the private bookmarklet. The AU copy controls require a compatible v5 worker from the release manifest.

## Build and test

Run these commands from `mypoi-v5/` with Node.js 22 or newer and desktop Edge. Set `MYPOI_EDGE` for a non-default Edge installation.

```text
node tests/regression.cjs
node build.cjs 1.0.7 --check
node sync-loader.cjs --check
```

Use `node build.cjs VERSION` when changing the parser, then test the candidate with `node tests/regression.cjs pnr-engine-VERSION.js`. Use `node sync-loader.cjs` to regenerate the embedded loader after loader edits. The browser regression uses the actual HTML, preserves full release paths through a loopback fixture, and checks the clipboard against fictional results captured from the starting version.

## Advance or roll back the release

1. Build and test the candidate. Commit the v5 engine, worker, or reference changes first. A reference-only or worker-only change can retain the engine version. The Git commit identifies the complete asset revision.
2. Generate the next manifest with `node make-latest.cjs COMMIT VERSION engine-latest-next.json`. Review the pinned commit and hashes, then replace `engine-latest.json` with the generated file. Keep the previous approved manifest for rollback. The checked-in `engine-rollback.json` starts with the same initial v5 release as the live pointer.
3. With separate release authorization, make the pinned asset commit reachable and advance only the v5 release branch pointer file. For rollback, restore the desired prior v5 manifest as `engine-latest.json` on that branch. Keep its pinned asset commit reachable. Reopen the same HTML to pick up either change.

The release branch controls which trusted code runs. Digests detect inconsistent downloads. Protect that branch and review changes to its manifest.
