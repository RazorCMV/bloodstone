# End-to-end tests

They drive the browser build of Bloodstone in `web/dist`. Build it first with `web/build.sh`; the config starts the server.

```sh
cd e2e
npm ci
. ./env.sh                          # keeps the browsers in e2e/.browsers
npx playwright install chromium-headless-shell
npm test                            # Bloodwright
npm run test:playwright             # stock Playwright
npm run test:blood-browser          # Blood Browser, from e2e/.blood-browser/blood-browser
npm run test:broken                 # proof that the tests can fail: every test must fail here
npm run types
```

`PORT` changes the port (4173). `BASE_URL` tests a page that is already served. `node bench.mjs 5` times the three runners.

The app draws on a canvas, so the tests read its drawing calls (`tests/app.ts`). One test compares pixels with
`tests/baseline/first-screen.png`, which was made by Chromium on macOS. Other systems draw letters differently and need their own:
`npx playwright test -g @visual --update-snapshots`. Look at the new picture before committing it.
