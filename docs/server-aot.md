# Native server

Docker and Compose default to the native server built with Bun's experimental [ahead-of-time compiler](https://bun.com/docs/compiler/aot). The image builds it for the target Linux architecture. Set `TASKPATH_START_SCRIPT=start` or `start:smol` in Compose to run from source instead. See [deployment and upgrades](../DEPLOYMENT.md) for managed installations.

For a local build, use Bun 1.5 or later on the target OS and architecture with development dependencies installed.

```sh
bun run build:aot
bun run start:aot
```

The build first creates `dist/public`, then compiles the server with that release and its manifest embedded in `dist/taskpath`. Rebuild after changing either the client or server. The executable verifies the release before opening SQLite. Development tools such as the CSS compiler stay out of the server.

You can also run `./dist/taskpath` directly without Bun. Supply configuration through the process environment. The [standalone runtime](https://bun.com/docs/compiler/compatibility) skips automatic loading of `.env` and `bunfig.toml`. Set an absolute `DATABASE_PATH` when changing the working directory. The default `./data/taskpath-accounts.sqlite` is relative to that directory. The admin CLI still runs from the checkout with Bun and must use the same database.

For a local smoke test, run `bun test tests/server-aot.test.ts` after building the client with Bun 1.5 or later. It compiles a fresh executable in a temporary directory, checks the embedded release and verifies persistence after an authenticated encrypted write.

## Reproduce the comparison

Run `bun run bench:server` on macOS or Linux. It rebuilds the client and both executables, starts one server at a time on loopback and deletes its temporary SQLite databases on exit. The source server, source with `--smol`, bundled JIT (`bun compile --no-aot`) and AOT use the same Bun version. The bundled JIT helps separate packaging effects from the change in compiler.

Each of eight rounds rotates the launch order. Startup runs from process launch through a successful `/healthz` response after one untimed launch per variant. Each measured process gets a copy of the same 32-task QA database and an existing session. Eight concurrent clients each repeat a full sync read, an encrypted update of their own task and eight incremental reads. The driver checks acknowledgements and downloaded changes. It warms up with 4,000 requests and then measures 16,000 per process.

CPU is the server process's user plus system time per measured request. RSS is resident memory sampled immediately after startup and at the end of the measured load. Neither reading represents peak memory. Latency includes loopback transport and parsing the JSON response. The run excludes password hashing, client encryption, file transfers and external notifications.

## Local results, 2026-12-19

Medians across eight rounds per variant on an Apple M4 Pro, macOS arm64, Bun 1.5.0 (`9749a871a`). The AOT executable was 69.3 MB with the client included. These results cover a local sync workload. Recheck on the deployment hardware before changing the service.

| Server | Startup (ms) | RSS at startup (MiB) | RSS after load (MiB) | CPU (µs/request) | Requests/s | p50 (ms) | p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Source | 47.32 | 56.2 | 119.7 | 147.2 | 7,547 | 0.85 | 2.01 |
| Source with `--smol` | 48.69 | 56.1 | 120.1 | 152.8 | 7,275 | 0.85 | 2.06 |
| Bundled JIT | 31.38 | 37.9 | 104.4 | 149.4 | 7,458 | 0.85 | 1.99 |
| AOT | 18.42 | 34.4 | 60.1 | 170.0 | 5,830 | 1.11 | 2.67 |

Compared with source, AOT cut startup time by 61% and RSS after load by 50%. CPU per request rose 15.5%, throughput fell 22.7% and p95 latency rose 33%. The direction of each difference held across all eight rounds. For a long-running server, the main reason to choose AOT here is to save about 60 MiB of resident memory. Bundled JIT kept throughput within 2% of source while saving about 15 MiB.
