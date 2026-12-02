# Real-machine labs (option 4)

The guided labs run on a simulated desktop by default and cost nothing to host.
When labs become paid, the same guide can put a **real Linux machine** beside
it: an isolated container per learner, served by the terminal service in
`terminal-sandbox/`, with the service verifying each lab check by reading the
learner's files. This document describes what exists, how to switch it on, what
it costs, and what is still to do before charging.

## What is built

- **Browser side (this repository, public).**
  `src/lab-remote.js` registers the `remote-terminal` environment provider.
  It renders a Start machine / Check my work / Stop bar, a terminal pane and
  the lab's checks; loads xterm.js from the service; and falls back to a plain
  text terminal if xterm cannot load. `src/lab-remote-client.js` speaks the
  service's WebSocket protocol (`auth` → `session:start` → `terminal:*`,
  `milestone:verify`, `milestone:status`). Session messages, lab IDs, keyboard
  and pointer input, display sizes, the time zone, clipboard text and verify
  requests leave the browser.
  The machine processes files and commands remotely; checks read selected
  lab files and recent command history. `src/lab-environment-config.js`
  chooses the environment and lists which labs the service hosts; labs that
  are not listed fall back to the simulated desktop.
- **Guide integration.** In a real-machine lab, Section 1's steps are the
  service's milestones, checked off when the service verifies them; the
  original-task check, the notebook and Finish lab use the service's verified
  result instead of the simulated workspace (`workbenchProgress` accepts a
  `remote` result). The Lab Log records when the machine starts, when a check
  is requested and when every check passes.
- **Service side (`terminal-sandbox/`, move to a private repository when labs
  are paid).** Labs hosted today: NET-201 (DNS repair), SEC-402 (log
  correlation and port containment) and CODE-501 (real Python: fix
  `program.py`, run `./check` until `ALL_FIXTURES_PASS`). The sandbox image now
  includes `python3`, `nano` and the seeded `~/lab/code` folder.

## Switching it on

1. Deploy the terminal service (see `terminal-sandbox/README.md`): build the
   sandbox image, run the controller with `SANDBOX_ENABLED=true`, and set
   `ALLOWED_ORIGINS` to the site origin (for example
   `https://colelearninglabs.com`).
2. Reach it **same-origin** so the site's Content-Security-Policy stays as it
   is: route `https://<site>/terminal/*` to the service (Cloudflare route or
   tunnel; the private repository's `deploy/` folder has the configurations and
   `terminal-sandbox/cloudflare/` has placeholder templates), so the
   WebSocket is `wss://<site>/terminal/ws` and xterm loads from
   `/terminal/vendor/xterm/`. A separate origin also works, but then that
   origin must be added to `script-src`, `style-src` and `connect-src` in
   `_headers`, and `tests/repository-security.test.js` updated to allow it.
3. In `src/lab-environment-config.js` set `environment: 'remote-terminal'`,
   `remote.base` to the path or origin, and `remote.labs` to the labs the
   service hosts. Redeploy the site.

## Cost at your schedule

At 20 to 30 students, two classes a day, four days a week, one week every two
months (about 160 to 240 student-hours per active week, six weeks a year):

| Compute | Per active week | Per year | $250 Docker credit lasts |
|---|---|---|---|
| Micro (about $0.07/h) | $11 to $17 | $67 to $101 | 2.5 to 3.7 years (credit expires May 2027) |
| Small (about $0.14/h) | $22 to $34 | $134 to $202 | 1.2 to 1.9 years |

Idle weeks cost nothing on per-second sandboxes. A 16 GB always-on VPS for 30
concurrent learners would be $30 to $50 a month; renting it hourly only for
active weeks is $8 to $10 a week.

## Docker Cloud Sandboxes backend

The controller has two learner-machine backends, chosen with
`SANDBOX_BACKEND`:

- `docker` (default): containers on the controller's own host through the
  Docker socket, as before.
- `cloud`: one **Docker Cloud Sandbox** per learner through Docker's Sandboxes
  API (`terminal-sandbox/cloud-sandboxes.js`). The controller needs no Docker
  daemon, only outbound HTTPS to `hub.docker.com` and `connect.docker.com`, so
  it can run on any small host or even a laptop during a pilot.

How a cloud session works: the personal access token (`DOCKER_ID`,
`DOCKER_PAT`, with "Allow Cloud Sandboxes access") is exchanged for a
short-lived access token and cached; the sandbox is created from
`SANDBOX_IMAGE_REF` (default: the public `python:3.13-alpine` image, so nothing
has to be pushed to a registry) at `SANDBOX_SIZE` (micro by default) with every
network denied and labels naming the lab and session; the controller waits for
`running`, requests a five-minute endpoint credential limited to running
processes and reading files, runs a root setup step that creates the `learner`
user and writes the lab seed files from `SANDBOX_SEED_DIRS` (the public sample
seed by default, plus the private repository's seed for paid labs), then starts
the learner's `/bin/sh -i` as uid 1000 with a PTY and relays keystrokes, output
and resizes over the endpoint's WebSocket. Lab checks read only the files the
lab definitions name, at most 16 KiB each. Ending the session deletes the
sandbox (`DELETE` with the observed version in `If-Match`, retried once if the
version moved), and a start that fails part-way deletes whatever it created.
Tokens are never logged or sent to the browser.

Verified live (2026-11-09): learner shell as uid 1000 with a real PTY about
8.5 seconds after the create call, Python available, seed files in place,
`./check` output read and the CODE-501 milestones verified by the controller,
`/root` not writable, and no HTTP, DNS or direct-IP egress from the machine. One
finding shaped the code: Docker composes an inline `denyAll` policy with the
account's default "allow everything" layer, so only an explicit
`denyNetworks: ["**"]` isolates the machine; the adapter always sends it.

Setting it up:

1. Create a Docker personal access token with "Allow Cloud Sandboxes access"
   and store it in the deployment's secret store, never in a file or URL.
2. Set `SANDBOX_BACKEND=cloud`, `DOCKER_ID` and `DOCKER_PAT`; the controller
   refuses to start with either missing. Optional: `SANDBOX_SIZE`,
   `SANDBOX_IMAGE_REF` (any public Docker Hub image with a POSIX shell,
   `adduser` or `useradd`, and the tools the labs need; Docker Cloud refuses
   images from other registries), `SANDBOX_SEED_DIRS`
   (colon-separated; add the private repository's seed for paid labs) and
   `SANDBOX_START_COMMAND` (JSON array) for an image that needs its entrypoint.
   The controller needs no Docker socket in this mode; the private repository's
   `deploy/docker-compose.cloud.override.yml` drops it.
3. Smoke-test once on your own computer:
   `RUN_CLOUD_TESTS=1 npm test --prefix terminal-sandbox` with the same
   settings in the environment starts one micro sandbox, checks the learner
   user, the PTY, a lab file and the absence of network, and deletes it (a cent
   or so of compute).
4. Ask Docker to raise the default quota of 10 concurrent sandboxes before a
   class of 20 to 30; measured cold start was about 8.5 seconds including
   seeding.
5. Host the controller where the site can reach it same-origin (see
   "Hosting the controller" below); the site switches to it on its own once
   the health check answers `enabled`.

## Desktop machines and the full lab catalog

Real machines now open as a **graphical Linux desktop** in the lab's screen
area, and every networking, security and coding lab (28 in all) has a
real-machine version.

- **What the learner sees.** A Lubuntu-style desktop (Ubuntu 20.04, LXDE) with
  the lab folder open in the file manager and a terminal ready, a text editor
  for the lab files, and the lab checks beside or folded above the screen.
  The machine has no internet access unless online labs are turned on (see
  "Online labs" below). Stop, disconnect and
  timeout request deletion; failed cleanup is retried and blocks new starts.
  Provider logs/recovery copies and orphan cleanup after controller restart
  need separate verification.
- **How the screen travels.** Browser to `wss://<site>/terminal/desktop`
  (the Pages gateway) to the controller to the machine's screen bridge. The
  browser never learns the machine's address; a session-scoped ticket admits the
  socket and a per-session password protects the screen.
- **Small screens.** The desktop is created at the size of the learner's lab
  area, so on an 11-inch Chromebook the text is shown at full size instead of
  being scaled down, and the checks panel folds into a button.
- **Lab content.** `terminal-sandbox/scripts/generate-labs.mjs` builds each
  lab's machine from the simulated lab: a case brief, a `settings.conf` with
  the same options, device readouts that follow the saved settings, and a test
  for every requirement; coding labs get the Python starter, fixtures and a
  check script. Commands typed in the desktop terminal count for the checks.
- **Verified live** (2026-11-10) on real Docker machines through a browser:
  NET-205 solved to 4 of 4 checks, CODE-502 fixed to 3 of 3, the hand-written
  NET-201 to 4 of 4, and a run at an 11-inch Chromebook's browser size. Start
  time was 8 to 24 seconds depending on whether Docker had the image cached.
- **Cost.** A desktop needs the small size (about $0.14 per learner-hour,
  twice the terminal's micro size): roughly $135 to $200 a year at the planned
  class schedule. `SANDBOX_VIEW=terminal` returns to the cheaper shell-only
  view.
- **Not included yet.** Windows desktops need a different cloud provider and
  are planned separately; learning paths, games and the studios are not labs
  and keep their current form.

## Linux basics course

Five beginner labs on how to use a Linux computer, at `#linux` on the site
(linked from the home page and the lab library). They are free, like the other
beginner courses, and run only on a real machine: there is no simulated
version, so the page says "not available right now" when the lab server is not
answering.

| Lab | Title | The learner practises |
| --- | --- | --- |
| `LNX-101` | Find Your Way Around | `pwd`, `ls`, `cd`, `cat`, the Files window |
| `LNX-102` | Make, Copy, Move and Delete | `mkdir`, `cp`, `mv`, `touch`, `rm` (or the mouse) |
| `LNX-103` | Read and Edit Text Files | `head`, `tail`, `wc`, a text editor, `>` and `>>` |
| `LNX-104` | Who May Read, Write and Run | `whoami`, `ls -l`, `chmod` |
| `LNX-105` | Search, Filter and Get Help | `grep`, pipes, `find`, `--help` |

Four **cyber field labs** for the grades 7–8 course Intro to Cybersecurity and Responsible AI use the same page and checks (`terminal-sandbox/cyber-labs.js`, listed under Cyber field labs at `#linux`). Each follows one lesson, which keeps a browser or paper activity for when no practice computer answers.

| Lab | Lesson | Title | Real tools |
| --- | --- | --- | --- |
| `CYB-101` | 2 | Lock Down the Club Roster | `id`, `ls -l`, `chmod`, `wc -l` |
| `CYB-102` | 4 | Real Ciphers, Real Fingerprints | `tr`, `sha256sum`, `sha256sum -c` |
| `CYB-103` | 7 | Read the Sign-in Log | `grep`, `cut`, `sort`, `uniq -c` |
| `CYB-104` | 15 | Let Python Do the Counting | `python3`, a loop, an `if`, `>` |

- **The page.** One step at a time in a strip above a full-width desktop, with
  a hint and back/forward buttons. The strip follows the learner's progress.
  It fits an 11-inch Chromebook: the reading and display buttons move into the
  top bar so nothing covers the Linux screen.
- **Where the content lives.** `terminal-sandbox/linux-labs.js` holds each
  lab's files, steps and checks; the site keeps only titles and summaries
  (`src/linux-catalog.js`), and a test keeps the two in step. Each lab folder
  also has a `README.txt` with the same steps.
- **Checks without a check button.** A lab may ship a `.lab-check.sh`. The
  seed script moves it out of the lab folder and runs it as the learner every
  two seconds; it prints one `[token]` per finished step into
  `~/.lab-progress`, which the checks read. That is how work done with the
  mouse in the Files window counts. Typing practice (`pwd`, `ls`, `grep`) is
  checked from the terminal's command history.
- **Verified live** (2026-11-10) on real Docker desktops through a browser at
  an 11-inch Chromebook's size: all five labs finished with every step ticked
  by the automatic checks (5/5, 5/5, 5/5, 5/5, 6/6). The progress checker was
  also confirmed on a terminal-only machine. Text files open in the desktop's
  text editor (Mousepad) on a double-click.
- **To add a lab**, add it to `linux-labs.js` and `src/linux-catalog.js`, and
  its id to `src/lab-environment-config.js`.

## A Live VM that works like a real computer (2026-11-12)

The desktop machine is now meant to be used the way a learner would use a Linux
computer in front of them, not only for the lab steps.

- **A maintained, realistic desktop.** `terminal-sandbox/desktop/` builds Ubuntu
  24.04 LTS with XFCE (Xubuntu's desktop), replacing the unmaintained Ubuntu
  20.04 LXDE image the security review asked to retire. Menu in the bottom-left
  corner and a taskbar along the bottom (the Linux basics instructions still
  read correctly), file manager, terminal, text editor, task manager,
  screenshots and the everyday command-line tools with their manual pages
  (`man`, tab completion, `nano`, `vim`, `git`, `htop`, `ping`, `python3`,
  `gcc` and more). The learner is never an administrator; `sudo` behaves as on a
  school computer. It is smaller than the image it replaces (about 390 MB
  compressed against 507 MB) and keeps the same start contract.
- **Copy and paste between the computer and the machine.** Ctrl+V on the
  machine's screen brings the learner's clipboard over first; anything copied
  on the machine lands on the learner's clipboard. A Clipboard panel does the
  same by hand and can type text into windows that do not accept a paste.
- **Keys the browser keeps.** A Keys menu sends Windows/Super, Ctrl+Alt+Delete,
  Alt+Tab, Alt+F4, Ctrl+W, Print Screen and others. Full screen hides the page
  and, in Chromium browsers, locks the keyboard so those shortcuts reach the
  machine directly.
- **A screen that fits.** The desktop resizes with the learner's window instead
  of being scaled (down to 800x480; phones and small panes keep that size and
  scale it). The clock shows the learner's own time zone.
- **Accessibility.** A Text terminal button opens a login shell on the same
  machine in an xterm.js terminal with screen-reader support; its commands
  count for the checks. Ctrl+Alt+Shift moves the keyboard out of the screen,
  which otherwise keeps every key (Tab included), so keyboard users are never
  trapped. The Keys menu works with the arrow keys and Escape.
- **Robust typing.** The browser combines fast typing, held keys and long
  pastes and paces them under the controller's limits. Before, more than 60
  key messages in a second closed the connection and deleted the machine, and
  pastes over 4 KiB were cut off.
- **Local testing of the whole thing.** `SANDBOX_BACKEND=docker` with
  `SANDBOX_VIEW=desktop` runs the same desktops on the controller's own Docker
  host with no network at all (the screen travels through `docker exec`), which
  is how this change was tested end to end.

Verified on 2026-11-12 with the site build, the controller and the new image on
one Docker host, driven through Chromium: a machine was ready in about 4
seconds with the image cached; all five Linux basics labs finished with every
check ticked (typing on the desktop and in the text terminal); paste from the
computer into the terminal (instant and held Ctrl+Shift+V) and into the text
editor (Ctrl+V), copy from the machine to the computer, Type it, the Keys menu
(Ctrl+Alt+T opened a terminal), full screen in and out, the focus shortcut, a
guided lab beside its guide at 1366x768 and 1280x800 with the controls on one
row, a phone (390 px) and a tablet (768 px) without sideways scrolling, desktop
resizing with the window, the learner's time zone, and deletion on Stop. The
new seed script was also run against the old desktop image, which still opens
the lab folder and terminal.

**Docker Cloud starts images from Docker Hub only.** Creating a sandbox from
any other registry is refused (checked 2026-11-12):
`image registry not allowed: ghcr.io (allowed registries: docker.io,
registry-1.docker.io, index.docker.io, dhi.io)`. The controller warns at start-up
when `DESKTOP_IMAGE_REF` (or `SANDBOX_IMAGE_REF` in the terminal view) names
another registry, and a refused start is logged with its HTTP status and
Docker's error code, for example
`Machine start failed for LNX-101: container_start_failed (HTTP 400 invalidArgument)`.

The repository default for `DESKTOP_IMAGE_REF` is now this image at a versioned tag (`noble-c5cb4ce4d84a`), so a deployment that sets nothing no longer starts the retired Ubuntu 20.04 image. A deployment that sets `DESKTOP_IMAGE_REF` keeps its own value.

**Switching production to the new image** (not done by this change):

1. One-time: at hub.docker.com, Account settings, Personal access tokens,
   create a token with **Read & Write** access (for example "cole-learning-labs
   desktop image"). In the GitHub repository, Settings, Secrets and variables,
   Actions, add it as the repository secret `DOCKERHUB_TOKEN`. The account
   defaults to `al91cole`; set the repository variable `DOCKERHUB_USERNAME` for
   another one.
2. Run the Desktop image workflow on `main` (Actions, Desktop image, Run
   workflow, or merge a change to `terminal-sandbox/desktop/`). It publishes
   `docker.io/al91cole/cole-learning-labs-desktop:noble-<commit>` and names it
   in the run summary, plus a copy in the GitHub Container Registry that Docker
   Cloud cannot start.
3. On Docker Hub, make sure the new `cole-learning-labs-desktop` repository is
   **Public** (a push creates it with the account's default visibility).
4. On the controller, set `DESKTOP_IMAGE_REF` to the Docker Hub tag in
   `deploy/.env.production` (the private repository's compose file passes it
   through; the server's copy of that file needs the same
   `DESKTOP_IMAGE_REF: ${DESKTOP_IMAGE_REF:-...}` line) and run `cll-update`.
   Start one lab to confirm, then a class. To go back, delete the line and run
   `cll-update` again.

The GitHub Container Registry copy needs its package connected to this
repository: the workflow builds one image manifest carrying the
`org.opencontainers.image.source` label for that. A package created without
the connection (the first publish attempt did, from an unlabelled build
attestation) refuses the workflow's pushes with `denied` until the repository
is added under its Manage Actions access or the package is deleted.

Until then production keeps the earlier image, and everything in the browser
(clipboard, keys, full screen, text terminal, time zone, paced typing) already
works with it; only resizing the desktop needs the new image.

## Lab steps, screen height, a web browser and online labs (2026-11-12)

- **The step banner stays where the learner put it.** The Linux basics step
  strip opens at the first unfinished step and from then on moves only with its
  ‹ and › buttons. A finished step gets a green check ("✓ Step 4 of 5 done")
  and the › button turns into "Next step ›"; a finished lab shows "✓ Lab
  complete" in the header and highlights Next lab, without replacing the step
  on screen. A new machine starts again at its first unfinished step.
- **A step is done only when every part of it is.** Steps that ask for several
  commands list them as ordered stages (`typed` on a milestone, checked by
  `typedInOrder` in `server.js`): for example "cd into storage, then ls and read
  key-card.txt" stays unchecked after the `cd` alone, and "chmod, then ls -l"
  needs both, in that order. Any check type can add stages, so a file check and
  the commands that go with it must both be true. Lab content (including private
  content) can use the same field; the server validates it (1-6 stages of 1-4
  patterns, no `g`/`y` flags).
- **More height for the machine.** The page's own bars above the screen went
  from 155-176 px to 126 px: the machine bar keeps to one row on the lab page
  (the page already names the lab) and, with a mouse, the step strip and machine
  buttons are compact (touch screens keep the larger sizes). The strip keeps
  its width when a step is finished (the check takes the place of an open
  circle), so finishing a step never shrinks the screen. A short lab area on a
  high-density or zoomed display (a 1080p laptop at 125%) now gets a desktop up
  to 640 px tall, using the display's extra pixels, scaled to fit and still
  following the window; the largest desktop is now 1920x1200. The first
  terminal and file manager windows, and new terminals, are sized to fit above
  the taskbar of the screen they open on.
- **A web browser.** The desktop image has Firefox ESR from Mozilla's own APT
  repository (Ubuntu 24.04's `firefox` package is a snap, which cannot run in a
  container), managed by enterprise policies: no telemetry, studies, sponsored
  content or extension installs; DNS over HTTPS locked off so lookups use the
  machine's resolver; safe-search DuckDuckGo as the search engine; and a start
  page, written at start from the machine's network settings, that explains
  which sites this machine can reach. HTML files open in it, and it can show
  pages a learner serves on the machine (`python3 -m http.server`).

### Online labs

Every machine is offline by default. `LAB_INTERNET` on the controller turns
online labs on for the **networking and security labs** (all `NET-` and `SEC-`
labs); the Linux basics course and the coding labs always stay offline.

| `LAB_INTERNET` | Networking and security lab machines can reach |
|---|---|
| `off` (default) | nothing |
| `sites` | only the sites the lab lists: `example.com`, the name reserved for teaching (RFC 2606) |
| `filtered` | the listed sites, and the rest of the web through a family-safe DNS filter |

- **What learners do online.** Each online lab adds two steps to its checks,
  only on an online machine (offline, they never appear, so no lab becomes
  impossible). Networking: a DNS lookup (`nslookup example.com`) and a web
  request (`curl -I https://example.com`). Security: reading a real certificate
  (`curl -vI https://example.com`) and a real anti-spoofing record
  (`dig +short TXT example.com`). They can also browse in Firefox.
- **How it is enforced.** The controller sends Docker Cloud a network policy for
  each machine (an inline policy's mode is always `denyAll`): `sites` is "deny
  everything (`**`), allow example.com"; `filtered` denies only well-known
  unfiltered DNS services and DNS over HTTPS endpoints, leaving everything
  else to the account's default "allow" layer, and the machine's resolver is set to the filter
  (`LAB_FILTER_DNS`, default CleanBrowsing Family Filter `185.228.168.168` and
  `185.228.169.168`, which blocks adult, proxy and VPN sites and turns on
  SafeSearch). A filtered machine whose resolver cannot be set does not start.
  Only cloud desktops go online; host-container machines (`SANDBOX_BACKEND=docker`)
  and terminal-only machines stay offline, and the controller warns at start-up
  when `LAB_INTERNET` is set for them.
- **Limits to tell schools.** DNS filtering is not a complete web filter: it
  does not see pages, and every other kind of traffic is allowed, so a
  determined learner can get around it with a DNS service not on the deny
  list, a tunnel, or by connecting to an address directly. The traffic leaves
  from Docker Cloud, not the school network, so the school's own web filter and
  logs do not see it. The filter service receives the names the machine looks
  up (not who the learner is); websites receive what the learner types. The
  setting is for the whole service, not per school: a started machine's status
  line says what it can reach, and `/terminal/api/health` reports it as
  `onlineLabs`. Review online labs with district IT before turning `filtered`
  on; `sites` keeps the machine to the one teaching site.

**Turning it on** (not done by this change; production stays `off`):

1. Deploy this version of the controller and the desktop image (Firefox comes
   with the new image).
2. On the server, test Docker Cloud's enforcement first, with the controller's
   own settings. Each check starts one small machine for about a minute and
   deletes it:

       docker exec $(docker ps -qf name=orchestrator) node scripts/check-online-labs.mjs

   It tests `offline`, `sites` and `filtered` and prints PASS or FAIL for what
   each must reach and block (example.com, another site, DNS straight to
   public resolvers, DNS over HTTPS). Docker Cloud's policy for named sites has
   not been verified live yet, so this step is required.
   It also tries a public resolver that is not on the deny list and reports
   the answer as information: that is how far a DNS-only filter goes.
3. If every check passes, add the `LAB_INTERNET` line to the server's copy of
   the compose file (deploy/VPS-SETUP.md has the command; `cll-update` does not
   update that copy), set `LAB_INTERNET=sites` (or `filtered`) in
   `deploy/.env.production` and run `cll-update`. Confirm the controller has it
   with `docker exec $(docker ps -qf name=orchestrator) printenv LAB_INTERNET`
   and at `/terminal/api/health` (`onlineLabs`). Open a networking lab: the
   status line should say what the machine can reach, `nslookup example.com`
   should print an address and `curl -I https://example.com` an `HTTP/2 200`
   line (not just tick the step). To go back, set `LAB_INTERNET=off`.

## Cost and abuse guards (2026-11-22)

Learner machines are billed by the second, so the controller limits who can
start one and how long it runs. All of these are controller settings
(`terminal-sandbox/.env.example`; production values in the private
repository's `deploy/.env.production`).

| Guard | Setting | Default | What it does |
|---|---|---|---|
| Bot check | `TURNSTILE_SECRET_KEY` | empty (off) | A machine starts only after the browser passes the site's Turnstile check (action `machine`). The controller verifies the token with Cloudflare itself, so reaching the controller's own hostname without the site does not get around it. One pass covers one connection. |
| Idle shutdown | `IDLE_TIMEOUT_MINUTES` | 10 | A machine with no keyboard, mouse, clipboard or terminal input is deleted. An open tab, the screen refreshing and the page's automatic progress checks do not count as use. |
| "Are you still working?" | `IDLE_WARNING_SECONDS` | 120 | That long before the idle shutdown the lab page shows a prompt with a countdown. **I'm still working**, or any input on the machine, keeps it; no answer deletes it. |
| Time limit | `MAX_SESSION_MINUTES` | 60 | Every machine is deleted at this age, in use or not. |
| Machines at once | `MAX_SESSIONS` | 40 | Further starts answer "every lab machine is in use". |
| Daily spending cap | `DAILY_MACHINE_HOURS` | 0 (off); 160 in the production compose file | Once that much machine time has been used in a UTC day, no new machine starts until the next day. Running machines finish under their own limits, so the overshoot is at most `MAX_SESSIONS` × `MAX_SESSION_MINUTES`. With `CONTROLLER_STATE_FILE` (set by the compose file) the count is saved and survives a restart; without it the count is kept in memory and starts again. |

| After a restart | `CONTROLLER_STATE_FILE` | empty (memory only); `/state/controller-state.json` in the compose file | The controller records the name of each machine it creates until deletion is confirmed. At start it deletes any machine an earlier run left behind (a crash, a restart during a class). Until that is confirmed, new starts are refused and health reports `cleanup_blocked`. The file holds a date, a number and machine names: no learner content, credentials or addresses. |

If a leftover machine can never be deleted (for example it was removed by hand
and the provider now answers with an error other than "not found"), delete it in
the Docker dashboard, remove the state file from the volume and restart the
controller.

Worst case per day is `DAILY_MACHINE_HOURS` × the hourly price: 160 hours of
small desktops (about $0.14/h) is about $22. Without the cap and the bot
check, 40 machines kept busy by a script for 24 hours would be about $134 a
day.

The site learns from `/terminal/api/health` (`"humanCheck": true`) that a
check is needed; the gateway adds the public site key to that answer. Turn it
on in this order: merge the site change, then set `TURNSTILE_SECRET_KEY` on
the controller. The Turnstile widget must list `colelearninglabs.com`. A
school network that blocks `challenges.cloudflare.com` cannot start machines
while the check is on; the simulated desktop still works there.

Limits of these guards: Turnstile raises the cost of automation but does not
prove a person is present, and a script that passes it can still answer the
idle prompt. The machine cap, the time limit and the daily cap are what bound
the bill in that case. The controller's standalone page
(`terminal.colelearninglabs.com`) has no Turnstile widget, so learners cannot
start machines from it while the check is on; the teacher view is unaffected.

## Hosting the controller (set up)

The site is wired for the real machines already:

- **Gateway.** `functions/terminal/[[path]].js` is a Cloudflare Pages Function
  that relays `https://<site>/terminal/*` (the WebSocket, the health and lab
  listings, the xterm assets) to the controller named by `TERMINAL_ORIGIN`,
  forwarding only the headers the controller needs and never cookies. The
  browser stays same-origin, so the Content-Security-Policy is unchanged.
  Production sets `TERMINAL_ORIGIN=https://terminal.colelearninglabs.com` in
  `wrangler.jsonc`; previews leave it unset and the gateway answers 503.
- **Automatic switch.** `src/lab-environment-config.js` names
  `remote-terminal`, but the provider only takes a lab when the service's
  health check has answered `status: "enabled"` (`probeRemoteService` in
  `src/lab-remote.js`, run once per page load). Until the controller is
  deployed, or whenever it is down, every lab keeps the simulated desktop. No
  site deploy is needed on the day the server goes live.
- **Server kit.** The private repository's `deploy/VPS-SETUP.md` walks through
  the one-time setup: a $4 to $6 a month VPS, `deploy/docker-compose.cloud.yml`
  (controller plus Cloudflare Tunnel connector on a private network, no Docker
  socket, nothing listening on the server) and `deploy/.env.production`. The
  tunnel publishes the controller as `terminal.colelearninglabs.com`; the
  connector is the controller's only peer and is the trusted proxy that
  forwards `https`. `terminal-sandbox/private-content.example/deploy/` holds
  the same kit with placeholders.

## Before charging (remaining work)

- Author real-machine lab definitions and seed files for the other guided
  labs you want to sell (each is a `SELF_PACED_LABS` entry plus seed files in
  `Dockerfile.sandbox` and a milestone test).
- Decide how paid access is granted (the prepared membership service), and
  gate `environment: 'remote-terminal'` or the service's `ALLOWED_ORIGINS`
  accordingly.
- Pilot one class on the Docker credit with `SANDBOX_BACKEND=cloud`: confirm
  the raised quota lets 30 sandboxes start at the top of a period, and watch
  the output and inactivity limits.
- Finish the repository split described in
  [Repository split](REPOSITORY-SPLIT.md): this repository stays public (site,
  simulated labs, the generic terminal controller with sample labs); paid lab
  content, seed files, deployment configuration and keys live in the private
  repository and load through `LAB_CONTENT_MODULE`.
