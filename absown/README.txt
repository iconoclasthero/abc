# absown event-driven permissions watcher

## Files

- `absown` — recursive inotify watcher and permission enforcement logic.
- `absown.conf` — host-specific policy, installed as `/etc/absown/absown.conf`.
- `absown.service` — systemd service unit.
- `README.txt` — installation, validation, and maintenance notes.

## What it does

At service startup, the script installs recursive inotify watches on the
configured library roots. It does **not** sweep or alter existing files during
startup.

It responds to `CREATE`, `CLOSE_WRITE`, `MODIFY`, `MOVED_TO`, and
`ATTRIB` events. Events are collected for a configurable interval
(`DELAY=2` seconds by default), then distinct paths are processed once in
sorted order. Event types are merged per path, so a newly created or moved-in
directory is still processed recursively because it may already contain a
populated tree. Other events are handled only for the affected path.

Already-correct ownership and modes are left alone. The script does not read
file contents, does not process unknown extensions, and does not watch
`/library/books` itself or excluded sibling directories.

## Policy

The policy is configured in `absown.conf`; the installed file is
`/etc/absown/absown.conf`. Edit that file to change roots, owners, groups,
modes, protected extensions, or diagnostic verbosity. The config is sourced
as Bash by the root service, so it must be trusted and must not be writable by
untrusted users. Set `DELAY` there to change the event batching interval; it
must be a positive integer number of seconds.

The current default policy is:

Directories in ordinary managed roots: `configured-owner:media`, mode `1775`.

Directories in these setgid roots, including their descendants:
`audiobooks`, `smut`, `collections`, `The Great Courses & The Modern Scholar`,
`podcasts`, `recovery`, and `meditation`: `configured-owner:media`, mode `3775`.

Protected files: `configured-owner:media`, mode `644`, for these case-insensitive
extensions:

`.opus .jpg .epub .pdf .mobi .azw .azw3 .doc .docx .txt .part .cue .nfo`

`metadata.json`: `abs:media`, mode `664`.

Symlinks, special files, unknown extensions, and excluded roots are ignored.

## Diagnostics

Set `DEBUG=true` in `/etc/absown/absown.conf` to log per-path activity.
Debug messages identify inotify events, paths yielded by a recursive tree
walk, file/directory classification, current versus desired ownership and
mode, and whether a correction was made or the existing value was already
correct.

Set `DEBUG=false` after troubleshooting to return to concise logging.

Inspect the journal with:

    journalctl -u absown.service -n 200 --no-pager

## Installation

Install `inotify-tools` first. On Manjaro:

    sudo pacman -S inotify-tools

Install the configuration, script, and unit:

    sudo install -d -o root -g root -m 0755 /etc/absown
    sudo install -o root -g root -m 0644 absown.conf /etc/absown/absown.conf
    sudo install -o root -g root -m 0755 absown /usr/local/sbin/absown
    sudo install -o root -g root -m 0644 absown.service /etc/systemd/system/absown.service

Validate the script and unit:

    sudo bash -n /usr/local/sbin/absown
    sudo systemd-analyze verify /etc/systemd/system/absown.service

Start and enable:

    sudo systemctl daemon-reload
    sudo systemctl enable --now absown.service

Inspect:

    systemctl status absown.service --no-pager
    journalctl -u absown.service -n 100 --no-pager

## Important operational notes

- The script must run as root because it changes ownership as well as modes.
- The configured users/groups (the configured owner, `media`, and `abs`) must exist.
- `WATCH_ROOTS` is the complete inclusion list. Edit it to add/remove a
  managed top-level library.
- Edit `SETGID_ROOTS` if a root should or should not propagate group ownership
  through setgid directories.
- Edit `PROTECTED_EXTENSIONS` to change the protected file types.
- `metadata.json` is the special ownership/mode exception.
- The service does not do a repair sweep after a restart. If events are missed,
  they are not repaired automatically; use a deliberate, separately planned
  audit if a full reconciliation is ever wanted.
- The watcher requires one inotify watch per directory. If the kernel watch
  limit is too low, `inotifywait` will fail and the service will repeatedly
  restart. Check the journal before changing `fs.inotify.max_user_watches`.
- `MODIFY` can be frequent. The batching interval coalesces repeated events
  for the same path before checking it. Idempotent checks prevent repeated
  chmod/chown calls when an object is already correct.
- Newly moved-in directory trees are explicitly processed; subsequent changes
  are handled by the recursive watcher.

## Rollback

    sudo systemctl disable --now absown.service
    sudo rm /etc/systemd/system/absown.service /usr/local/sbin/absown
    sudo rm /etc/absown/absown.conf
    sudo rmdir /etc/absown
    sudo systemctl daemon-reload

This removes the watcher only; it does not undo ownership or permission
changes already made.
