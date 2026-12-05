# Friend-link discovery

Each website may set `linkDiscovery` in its existing `sites/<slug>.json` entry:

```json
{
  "linkDiscovery": {
    "pageUrl": "https://your-domain.com/friends",
    "selector": "main .friend-links a[href]"
  }
}
```

`pageUrl` is a public homepage or friend-link page belonging to the submitted website, without credentials, a custom port, or a fragment. `selector` is a standard CSS selector, at most 500 characters, matching only `a[href]` elements in an identified friend-link region. The URL and selector above are illustrative, not a verified configuration. Regular expressions, JavaScript, XPath and Playwright-specific selectors are not supported.

## Configuration and verification

An agent inspects the website and its linked friend pages, chooses a scoped selector, and verifies the extracted links with `npm run scan:links -- --site <slug>`. Own social profiles, product navigation, advertisements and theme credits are not evidence of friend links. If no region can be verified, omit the configuration. A website may have a valid region without linking to any directory member.

The initial inspection facts for submitted websites are in `data/link-discovery.json`. `resolvedUrl` records an observed homepage redirect and is used as a matching alias only while `siteUrl` still matches the directory entry. Maintainers recheck aliases when website addresses change; unrelated subdomains and shared-host paths are not merged. These inspection records are not refreshed by the deterministic scanner.

Removing `linkDiscovery` disables outgoing discovery and excludes its stored outgoing links on the next build. Those links stop counting as votes for their destinations. The website can still qualify through incoming links. Removing the website entry excludes all of its connections.

## Scanner

Run with Node.js 24 and installed dependencies:

```sh
npx playwright install chromium
npm run scan:links
```

The scanner fetches HTML and applies the CSS selector. If it finds no usable links, it renders the page in Chromium and applies the same selector again. Local installations may use `CHROME_CHANNEL=chrome` to use installed Chrome. Networks that synthesize private proxy DNS addresses may use `SCAN_DNS_SERVERS=1.1.1.1`; resolved addresses are still validated and pinned to each connection.

All requests use `Web20NextBot`, respect robots.txt, serialize requests per origin, and enforce time, response-size and redirect limits. Private/reserved IP addresses, credentials, nonstandard ports and non-HTTP(S) URLs are rejected. Chromium requests use the same guarded transport; forms, WebSockets, downloads and service workers are not used. A dynamic page whose data endpoint disallows crawling remains unverified even when an ordinary browser can display it.

Results are stored separately in `data/link-snapshot.json`. Each link records its source configuration, first observation and last confirmation. A failed scan, an empty region or a first missed link leaves previously confirmed evidence pending. It can still count for seven days after the last confirmation. An individual link is removed after it is missing from two successful nonempty scans; a region that stays empty needs configuration review. Evidence older than seven days no longer counts for admission. Config changes reset the affected history. A run in which every configured site fails or returns empty exits unsuccessfully after saving diagnostic state.

## Publication

The deployment workflow defines a daily scan at 02:17 UTC (10:17 Asia/Shanghai), also run on main-branch deployment and manual dispatch. GitHub may delay scheduled runs. Scan history and the public roster are restored from the most recent successful deployment's artifact, retained for 90 days. Without saved scan history, the workflow uses the checked-in snapshot. Without a saved roster, it reads the deployed graph endpoint. On the first release of the graph, when that endpoint does not exist, the checked-in snapshot establishes the baseline roster as of its scan.

Before deploying, the workflow verifies that the directory and graph contain the same websites. It blocks an empty directory and stops if more than 20% of the previous public roster is missing. New entries do not offset missing ones. Builds and PR checks do not crawl external websites.

`/connections` and `/zh/connections` show member-to-member outgoing and incoming links, mutual links only when both directions are currently confirmed, source pages and pending states. `/connections.json` exports the same graph. The overview is an interactive graph with equally sized website nodes. Selecting a website highlights its neighbours and opens its introduction and directional link lists. Mutual pairs share a two-way edge; pending evidence uses dashed lines. The graph supports zoom, panning, keyboard selection and a website picker. Without JavaScript, profile links remain available. Each publicly admitted entry has a profile at `/websites/<slug>` and `/zh/websites/<slug>`, generated from its existing JSON, with absent optional fields omitted. Profiles show mutual neighbours separately from remaining incoming and outgoing links, with expandable sources and confirmation dates. Unlisted destinations are not automatically admitted. Build and PR validation do not access external sites; only `scan:links` does.

Graph nodes and the selected website panel use the site’s own declared favicon or an explicitly identified author avatar. Verified images are stored as 96-pixel PNGs in `public/site-icons/`; `data/site-icons.json` retains the source URL, associated website URL, image type and verification date. A changed website URL invalidates the association. Missing or failed images fall back to the website’s initial. Image retrieval is separate from the link scanner; builds use local assets and do not fetch icons.

## Public network membership

The scanner and build use the same rule: one verified incoming link from another submitted website qualifies an entry for public listing, even if the linking website is pending. Self-links and expired evidence do not count. A website without a valid incoming link is temporarily hidden; its source JSON stays in `sites/`.

The public graph shows qualifying websites and links between them. A website can appear without a visible edge when its only vote comes from a pending website. A link to a website without a reviewed submission cannot add it to the directory. Raw scan results and pending entries remain in the source repository.
