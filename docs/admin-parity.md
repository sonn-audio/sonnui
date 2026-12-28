# Admin parity: adminui against the player

What adminui (`data/module_code/adminui`) lets an admin see or do, line by line, with what the player has of it
today and where it goes in the player. Nothing of adminui is lost unless it is struck out here on purpose.

Player: ✓ has it · ½ part of it · — not at all.
Where: **sheet** = the room's sheet · **Music** = the source's own page under Music · **Server** = the Server place.

## Rooms

| What | Player | Where |
| --- | --- | --- |
| How rooms are set up: none / here / Loxone; switching back from Loxone | ½ first run only | Server |
| Loxone: connect, disconnect, pairing state, serial and the four steps | ½ first run only | Server |
| Loxone: extensions, add (≤10) and remove | — | Server |
| Add a room (name, ≤24), delete a room | — | Home (add), sheet (delete) |
| Rooms per device, with serial | — | Server |
| New speaker on the network notice | — | Home / Server needs |
| Room live: now, speaker connected, clock sync and lead, stream format, engine restarts | ½ now playing only | sheet |
| Room verdict: not connected, not answering (ping), last play failed, muted, volume 0 | — | sheet |
| Room problems, last 24 h, link to the log | — | sheet |
| Ring the bell | — | sheet |
| Speaker: Sonn Client, choose / move here / claim / remove, install command | — | sheet |
| Sonn Client speaker: sound card, volume way, volume scale, volume script | — | sheet |
| Speakers on the network: search, per-protocol choice, "plays through", change | — | sheet |
| By hand: AirPlay (buffer, by address), Cast, Sonos (quality, host, port, household, scan fallback) | — | sheet |
| By hand: BluOS (address, commands live/dry/follow, max volume, port), DLNA (quality, hi-res) | — | sheet |
| By hand: Sendspin group (leader, delay, satellites with own delay), Squeezelite, Snapcast, Music Assistant | — | sheet |
| Inputs: AirPlay, DLNA renderer, Spotify Connect (with Soloist lock) | — | sheet |
| Bluetooth: on, device, pair a phone, findable for, passkey, phone controls, phones list, forget | — | sheet |
| Sound: equalizer way (off / ffmpeg / Squeezelite-MR + callback), reset volume on pause | — | sheet |
| Loxone volumes, read only (max, start, step, bell, buzzer, speech, alarm, fire) | — | sheet |
| State controller: Internal / BeoLink / Sonos / Music Assistant / BluOS, with its rules | — | sheet |
| Power: method (GPIO / URL / UDP / CRelay) and fields, wake delay, standby, while paused | — | sheet |
| Power groups: new, edit, remove | — | Server |
| BeoRemote: models, which remote, pair, forget, One menu and the eight buttons | — | sheet |
| Groups shown on the room | ✓ | sheet |
| Mixed groups (rooms on different outputs in one group) | — | Server |

## Music: sources

| What | Player | Where |
| --- | --- | --- |
| Per source: in use / not connected, problems (sign in again, cannot be reached), polled | — | Music |
| Add another account of a service | — | Music |
| Display name per service, shown in the Loxone app; remove a service | — | Music |
| Spotify: Client ID setup with the values to copy | — | Music |
| Spotify: Soloist key, program (status, upload, auto-update, versions, use this version) | — | Music |
| Spotify: lossless, take over playing elsewhere | — | Music |
| Spotify: accounts with their play state, sign in to play, stop waiting, remove, add | ½ add only | Music |
| Apple Music: sign in, paste a token, Widevine status and upload | ½ sign in | Music |
| Tidal: device code, sign out, own client, stream quality (low … hi-res) | ½ device code, lossless fixed | Music |
| Amazon Music: country, sign in, paste address, account kind, Widevine | ½ sign in | Music |
| YouTube Music: cookie, PO token helper, check, plugin install | — | Music |
| YouTube: API key; yt-dlp version and update | — | Music |
| Deezer (ARL), SoundCloud (OAuth token) | — | Music |
| Subsonic / Navidrome, Jellyfin as a source: add, edit, remove | ½ add | Music |
| Music Assistant: host, port, key, source or sink | — | Music |
| Radio: TuneIn user and stations, Radio Paradise, SomaFM on/off | ½ shown as on | Music |
| Radio: custom streams, add / remove, find a station, listen first | — | Music |
| Library: scan state, rescan | — | Music |
| Library: shares add / edit / remove, guest, CIFS options | ½ add | Music |
| Library: upload into the local library | — | Music |
| Library: browse albums / artists / tracks, delete from disk | — | Music |
| Line-in: name, icon, method (manual / Sendspin / DLNA), fingerprinting, controllable | — | Music |
| Line-in: Sendspin client, autoplay room, silence threshold and hold; DLNA name; ingest addresses | — | Music |
| Sonn Client inputs: sound card, control script, make it a line-in | — | Music |

## Server

| What | Player | Where |
| --- | --- | --- |
| Needs a hand: pair, room without speaker, speaker offline, errors, update, conditions, each with its way there | ½ count and first | Server head |
| Facts: address, serial, uptime, started, rooms, extensions | ½ host, uptime | Server |
| Build: core, built as, runtime, admin UI, player, Sonn Client | ½ core | Server |
| Host: hostname, system, kernel, Node, CPU and load, memory | — | Server |
| Loxone: Miniserver, serial, last sync / connected since, last config (taken / unchanged / refused), CRC, firmware, API | ½ paired, address | Server |
| Fixed by the host (environment) | — | Server |
| Packages | — | Server |
| Copy diagnostics | — | Server |
| Updates: check, core install (auto / manual restart), other versions, go back, dev builds | ½ check | Server |
| Updates: admin UI, player, speakers (Sonn Client), components | — | Server |
| Restart | — | Server |
| Backup, restore, clear | ✓ | Server |
| Log: live lines, filter, levels, copy, download, clear, jump to bottom, log level | ½ count | Server |
| Engine: crossfade, gapless, streams running now | — | Server |
| Alerts: bell, alarms, announcements; alert sounds replace / revert; own sounds | — | Server |
| Voice (TTS): internal / LoxBerry (MQTT) / OpenAI-compatible with its fields, voice per language | — | Server |
| Sonn Clients: list, name, state, forget, about, log, version | — | Server |
| Accounts: list, add, password, admin, remove | ✓ | Server |
| Accounts: the Loxone note when setting a password | — | Server |
| Ways in: DLNA, Subsonic, Jellyfin, WebDAV | ✓ | Server |
| Ways in: Subsonic refused without an account | — | Server |
| MQTT: broker, port, user, password, topic, playing time, status | — | Server |

## Home (adminui's path)

| What | Player | Where |
| --- | --- | --- |
| Rooms with state, power, output, volume | ✓ | Home |
| Who plays into a room (devices, apps), controllers (Loxone, API, MQTT) | — | Home or sheet |
| Live stats per stage: streams, bit-perfect, throughput, listeners, buffer, restarts | — | Server (engine) |
