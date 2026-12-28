# Sonn UI

The interface of [sonn core](https://github.com/sonn-audio/core): the music in every room, and the
server itself, from its first run to its sources, rooms and updates. It runs in a browser, on a phone
or on a wall panel, and the tab can play as a room of its own.

Every sonn core serves it at `/ui/`, and opening the server's address takes you there. For now the
admin UI stays available at `/admin/` as a fallback.

## Development

```
npm ci
npm run dev        # http://localhost:5175/ui/
```

The dev server proxies `/api`, `/admin/api` and `/sendspin` to `AUDIOSERVER_URL`
(default `http://localhost:7090`).

## Release

Publishing a GitHub release builds the bundle and attaches `sonnui-dist.tgz` and `version.json` to it.
Core fetches the bundle from there, both when core is built and when someone updates Sonn UI from
inside it.

`sonn.minCore` in `package.json` is the oldest core that can serve the build. Name the beta the
requirement landed in (`4.0.0-beta.27`), never the stable release it is heading for.
