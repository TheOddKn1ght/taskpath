# Routing boundaries

Keep URL shapes in named route tables. The shared router matches literal path segments, named parameters, and a final wildcard without decoding or normalizing paths. Callers validate captured IDs; matching a route is not authorization. Exact paths take precedence over parameter and wildcard routes.

The HTTP server keeps its existing security order: origin and content-type checks, public endpoints and assets, account identity, then authenticated operations. Route lookup must not move private handlers before these guards or silently change GET/HEAD behavior. Assets still require the current release and explicit asset allowlist.

Keep that order visible in the request handler. Isolate public asset selection and caching from private file transfers. Both JSON and binary writes must go through the same bounded body reader so a session revoked during a transfer cannot complete a write.

Offline task operations use their own named table because they run in the unlocked browser, not on the server. Match exact paths rather than loose prefixes. Parse export query parameters with URLSearchParams. Keep task ID validation separate from the path matcher.

Workspace hash navigation has one registry shared by parsing, hash-change handling, and sidebar labels. Preserve category, tag, and Today focus behavior. Unknown hashes fall back when opening the app but are ignored by the live workspace handler, so authentication fragments are not mistaken for navigation.

Follow [server routes](../../router.ts) into the [request handler](../../server.ts). It delegates [public assets](../../http/assets.ts), [private file transfers](../../http/files.ts) and [shared request and response rules](../../http/common.ts).

The [shared router](../../../public/router.ts) also defines routes for [workspace navigation](../../../public/ui/routes.ts) and [offline requests](../../../public/offline.ts).

Workspace navigation must not copy plaintext tag names into browser history. Accept existing links containing a tag or query, then replace that entry with a clean URL after reading it. Keep tag selections in page memory, using an opaque history state reference for Back and Forward. Lock and reload discard the mapping, so the view, category and Today focus can survive while the private tag filter clears. The app cannot erase previously saved links or browser history.

History entries can share a URL after private filters are removed. Restore each entry's filters on traversal, including the category when passing through Files. Keep the Files URL independent of task filters.
