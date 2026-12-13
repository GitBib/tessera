# Tessera

A Firefox start page made of tiles. Tessera replaces the new tab page with a board of your sites and
services, sorted into groups, with a clock, instant search and drag-and-drop editing. The toolbar
button opens the same board in a tab.

![Tessera board, light theme](docs/screenshots/board-light.png)

## Features

- **Board in every new tab**: groups of tiles with an icon, a name and a short description.
  Groups collapse with a click and stay collapsed.
- **Search**: press `/` to focus it, type to filter by name, description or address, `Enter` opens
  the first match, `↓` moves to the tiles, `Esc` clears.
- **Edit mode**: add, edit and delete tiles in a dialog; drag tiles within and between groups;
  add, rename, reorder and delete groups. Deletions can be undone from the notification.
  Dropping a link from a page or the address bar onto the board starts a new tile.
- **Icons**: about 120 bundled icons for common self-hosted apps (suggested automatically from the
  tile's name or address), an image URL, or an uploaded image that is scaled to 128 px and stored
  inside the add-on. Tiles without an icon show their initials on a coloured square.
- **Context menu**: right-click a page, a tab or a link and choose **Add to Tessera**; the tile lands
  in the group “New”.
- **Frequently visited**: an optional row with the sites Firefox shows on its own Home page, filled up
  from your most visited sites, turned on in Settings. Choose how many sites it shows (2 to 16) and
  whether they open in this tab or a new one. Hover a site and press × to hide it; Settings can bring
  hidden sites back. Search covers the row, but `Enter` prefers your own tiles. Private windows never
  show it.
- **Privacy mode**: mark groups with the eye button in edit mode, then press the eye in the header
  before sharing your screen. Marked groups disappear with their names, and so does the frequently
  visited row unless you turn that off in Settings; even then, sites that match a hidden group's tiles
  stay out. The mode is kept across tabs until you press the
  eye again.
- **Settings**: light, dark or system theme; small, medium or large tiles; open links in the same tab
  or a new one; clock and date on or off.
- **Backup**: export everything (settings, groups and tiles) to a JSON file and import it back, either
  merged into the current board or replacing it.

Firefox Home cannot host widgets from add-ons, so Tessera takes over the new tab page instead.

| Dark theme | Edit mode |
| --- | --- |
| ![Dark theme](docs/screenshots/board-dark.png) | ![Edit mode](docs/screenshots/edit-light.png) |
| ![Tile dialog](docs/screenshots/tile-dialog-dark.png) | ![Settings](docs/screenshots/settings-dark.png) |

## Privacy

Tessera stores its data in `browser.storage.local` and sends nothing anywhere. A copy of the board
and settings is also kept in the add-on's own page storage (`localStorage`), so a new tab can draw
the board before Firefox answers; it is updated on every change and checked against
`browser.storage.local` on each load. Boards larger than about 2 MB (many uploaded images) skip the
copy and wait for Firefox instead. It asks only for
`storage`, `menus` and `activeTab`, has no host permissions and declares no data collection.
Frequently visited sites need the optional `topSites` permission: Firefox asks for it when you turn
the row on, and Tessera gives it back when you turn the row off. To open new tabs instantly, the last
list is kept in Firefox's session memory (`browser.storage.session`) until Firefox closes. For
15 minutes new tabs use it as is; after that they show it while asking Firefox for a fresh one. It is
never written to disk or sent, it is dropped when you turn the row off or revoke the permission, and
any change to the row's settings, hidden sites or private groups replaces it. Sites you hide from the row are remembered locally and left out of exports.
The only
network requests are the ones you configure: image URLs used as tile icons, and the links themselves.

## Import format

Export produces this file; import accepts it with or without the `app`, `version` and `settings`
fields:

```json
{
  "app": "tessera",
  "version": 1,
  "settings": { "theme": "auto", "tileSize": "m", "openIn": "same", "clock": true, "topSites": false },
  "groups": [
    {
      "name": "Daily",
      "collapsed": false,
      "private": false,
      "links": [
        {
          "name": "Mozilla",
          "url": "https://www.mozilla.org/",
          "description": "News and downloads",
          "icon": "icons/firefox.png"
        }
      ]
    }
  ]
}
```

Import keeps only `http` and `https` addresses. An icon must be a bundled `icons/<name>.png`, an
`http(s)` image URL or a `data:image/...` URL; anything else falls back to initials. Merging adds
tiles to groups with the same name and skips addresses that are already there.

## Install

- Signed build: open the `.xpi` file in Firefox and confirm the installation.
- Temporary install for development: `about:debugging#/runtime/this-firefox` →
  **Load Temporary Add-on…** → pick `manifest.json` or the zip from `web-ext-artifacts/`.

Requires Firefox 142 or newer.

## Development

```sh
npm ci
npm test          # unit tests (node:test)
npm run e2e       # board scenarios in headless Chromium with a stubbed browser API
npm run shots     # screenshots of every screen into shots/
npm run smoke     # installs the built add-on in headless Firefox (FIREFOX_BIN) and checks the
                  # new tab override, import, persistence and the context menu
npx web-ext lint
npx web-ext build
```

## Releases

Publishing a GitHub release with a version tag (`0.1.0` or `v0.1.0`) runs the release workflow. It
checks that the tagged commit is on `master` with green CI, writes the version into `manifest.json`,
runs the tests, the linter and a leak gate, builds the zip, has it signed by Mozilla as an unlisted
add-on, confirms that the signed `.xpi` holds the same files as the zip apart from the signature in
`META-INF` (Mozilla reformats `manifest.json`, so its data is compared instead of its bytes), and
attaches the zip, the `.xpi` and `SHA256SUMS` to the release. A failed run returns the release to
draft. AMO signs each version once, so a re-published release reuses the package signed by the
earlier run and verifies it against the fresh build. On a public repository the files also get a build provenance attestation:
`gh attestation verify tessera-0.1.0.xpi --repo GitBib/tessera`.

The workflow needs three repository secrets: `AMO_ISSUER` and `AMO_SECRET` (AMO API credentials) and
`LEAK_PATTERN` (an extended regular expression of strings that must never appear in the tree, the
history or a package).

The add-on is plain HTML, CSS and ES modules with no build step: `board.html` is the board,
`background.js` handles the toolbar button and the context menu, and `js/` holds the modules.

Bundled icons come from [homarr-labs/dashboard-icons](https://github.com/homarr-labs/dashboard-icons).
