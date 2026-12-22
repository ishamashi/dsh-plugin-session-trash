## What this changes

<!-- One paragraph. What behaviour changes, and why. -->

## Which half

- [ ] Host (`index.js`, `lib/`)
- [ ] Client (`client.js`)
- [ ] Bundle metadata (`package.json`, `cordis.patch.yml`)
- [ ] Docs only

## Checklist

- [ ] `npm test` passes
- [ ] `node --check index.js && node --check client.js` passes
- [ ] I did **not** bump the version (maintainer does that at release)
- [ ] If this touches the HTTP route, the handler still does no admission of
      its own — DSH 0.3 runs the Host/Origin fence in WebServer's `authorize`
      waterfall and the route stays `auth: 'required'`
- [ ] If this touches the recycle-bin format, `$DSH_HOME/session-trash/` entries
      written by 1.1.0 still read

## How I verified it

<!-- Manual steps, screenshots, or a test name. "It compiles" is not enough. -->
