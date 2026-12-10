#!/usr/bin/bash
#
# absown.sh - event-driven ownership and permission protection for /library/books
#
# This replaces the old absown.path + oneshot absown.service arrangement.
# It does NOT perform a permissions sweep at startup. It recursively installs
# inotify watches, then corrects only objects affected by filesystem events.
#
# Run as root: the service needs permission to chown/chmod files owned by
# different users. Configuration is kept here deliberately so the policy is
# visible in one place; see the comments below when adjusting it.
#

set -o pipefail
shopt -s nullglob

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

BOOKS_ROOT="/library/books"

# Only these immediate children of BOOKS_ROOT are managed. The parent itself
# is intentionally not watched, and excluded siblings (ebooks, ebook dump,
# 00-incoming, .share, etc.) are not traversed.
WATCH_ROOTS=(
    "$BOOKS_ROOT/audiobooks"
    "$BOOKS_ROOT/collections"
    "$BOOKS_ROOT/comedy"
    "$BOOKS_ROOT/clips"
    "$BOOKS_ROOT/duplicate blinks(?)"
    "$BOOKS_ROOT/literotica"
    "$BOOKS_ROOT/meditation"
    "$BOOKS_ROOT/periodicals"
    "$BOOKS_ROOT/podcasts"
    "$BOOKS_ROOT/recovery"
    "$BOOKS_ROOT/smut"
    "$BOOKS_ROOT/The Great Courses & The Modern Scholar"
)

# These roots, and all directories beneath them, carry setgid as well as the
# sticky bit. Setgid makes newly-created children inherit group "media".
# The sticky bit prevents one group member from removing/renaming another
# member's entries in a group-writable directory.
SETGID_ROOTS=(
    "$BOOKS_ROOT/audiobooks"
    "$BOOKS_ROOT/smut"
    "$BOOKS_ROOT/collections"
    "$BOOKS_ROOT/The Great Courses & The Modern Scholar"
    "$BOOKS_ROOT/podcasts"
    "$BOOKS_ROOT/recovery"
    "$BOOKS_ROOT/meditation"
)

GENERAL_OWNER="bvargo"
GENERAL_GROUP="media"
ABS_OWNER="abs"

# Directory modes:
#   1775 = sticky + rwxrwxr-x
#   3775 = sticky + setgid + rwxrwxr-x
#
# Protected ordinary files are deliberately NOT group-writable. In particular,
# .opus files must not be modifiable by members of group media.
GENERAL_FILE_MODE="644"

# All extensions below are matched case-insensitively. Add or remove extensions
# here to change which ordinary files this service protects. Unknown extensions
# are deliberately left alone.
PROTECTED_EXTENSIONS=(
    opus jpg epub pdf mobi azw azw3 doc docx txt part cue nfo
)

# Audiobookshelf owns/writes metadata.json. This is the sole special-file rule.
METADATA_NAME="metadata.json"
METADATA_MODE="664"

# inotifywait is provided by the inotify-tools package.
INOTIFYWAIT="/usr/bin/inotifywait"

# ---------------------------------------------------------------------------
# Logging and small helpers
# ---------------------------------------------------------------------------

log() {
    printf '%s absown: %s\n' "$(date '+%F %T')" "$*"
}

die() {
    log "ERROR: $*"
    exit 1
}

# Resolve IDs once. Comparing numeric IDs avoids ambiguity from name service
# formatting and makes the repeated per-event checks inexpensive.
[[ $EUID -eq 0 ]] || die "must run as root"
[[ -x "$INOTIFYWAIT" ]] || die "$INOTIFYWAIT not found; install inotify-tools"

GENERAL_UID="$(id -u "$GENERAL_OWNER" 2>/dev/null)" ||
    die "user '$GENERAL_OWNER' does not exist"
MEDIA_GID="$(getent group "$GENERAL_GROUP" | cut -d: -f3)"
[[ -n "$MEDIA_GID" ]] || die "group '$GENERAL_GROUP' does not exist"
ABS_UID="$(id -u "$ABS_OWNER" 2>/dev/null)" ||
    die "user '$ABS_OWNER' does not exist"

# Return success when path is exactly one of the setgid roots or is below one.
# The trailing slash boundary prevents similarly-prefixed sibling names from
# accidentally matching.
is_under_setgid_root() {
    local path="$1"
    local root
    for root in "${SETGID_ROOTS[@]}"; do
        [[ "$path" == "$root" || "$path" == "$root/"* ]] && return 0
    done
    return 1
}

# Set ownership only when needed. chown is done before chmod because changing
# ownership can clear setgid bits on some systems.
set_owner_if_needed() {
    local path="$1" wanted_uid="$2" wanted_gid="$3" current
    current="$(stat -c '%u:%g' -- "$path" 2>/dev/null)" || return 1
    [[ "$current" == "$wanted_uid:$wanted_gid" ]] && return 0
    chown "$wanted_uid:$wanted_gid" -- "$path" ||
        log "WARNING: chown failed: $path"
}

# Set exact permission/special bits only when needed. stat's %a includes
# sticky and setgid bits, so 1775 and 3775 are distinguished correctly.
set_mode_if_needed() {
    local path="$1" wanted_mode="$2" current
    current="$(stat -c '%a' -- "$path" 2>/dev/null)" || return 1
    [[ "$current" == "$wanted_mode" ]] && return 0
    chmod "$wanted_mode" -- "$path" ||
        log "WARNING: chmod failed: $path (wanted $wanted_mode)"
}

# ---------------------------------------------------------------------------
# Policy enforcement for one directory or file
# ---------------------------------------------------------------------------

protect_directory() {
    local path="$1" mode="1775"

    [[ -d "$path" && ! -L "$path" ]] || return 0

    if is_under_setgid_root "$path"; then
        mode="3775"
    fi

    set_owner_if_needed "$path" "$GENERAL_UID" "$MEDIA_GID"
    set_mode_if_needed "$path" "$mode"
}

extension_is_protected() {
    local filename="${1##*/}"
    local extension="${filename##*.}"
    local wanted

    # A filename without a dot, or ending in a dot, has no useful extension.
    [[ "$filename" == *.* && "$filename" != *. ]] || return 1
    extension="${extension,,}"

    for wanted in "${PROTECTED_EXTENSIONS[@]}"; do
        [[ "$extension" == "$wanted" ]] && return 0
    done
    return 1
}

protect_file() {
    local path="$1" filename="${1##*/}"

    # Do not follow symlinks: ownership/mode changes on a symlink target would
    # escape the managed tree and could affect an unrelated file.
    [[ -f "$path" && ! -L "$path" ]] || return 0

    if [[ "${filename,,}" == "$METADATA_NAME" ]]; then
        set_owner_if_needed "$path" "$ABS_UID" "$MEDIA_GID"
        set_mode_if_needed "$path" "$METADATA_MODE"
        return 0
    fi

    extension_is_protected "$path" || return 0
    set_owner_if_needed "$path" "$GENERAL_UID" "$MEDIA_GID"
    set_mode_if_needed "$path" "$GENERAL_FILE_MODE"
}

# Process one path. Directories are handled separately from regular files;
# special files and symlinks are intentionally ignored.
protect_path() {
    local path="$1"

    [[ -e "$path" || -L "$path" ]] || return 0

    if [[ -d "$path" && ! -L "$path" ]]; then
        protect_directory "$path"
    else
        protect_file "$path"
    fi
}

# A directory arriving via rename/move may already contain a deep tree. That
# tree is the one intentional recursive processing operation: it is bounded
# to the newly arrived directory, never the whole library. find does not read
# file contents. NUL delimiters preserve spaces and unusual characters.
protect_tree() {
    local root="$1" path

    [[ -d "$root" && ! -L "$root" ]] || return 0

    while IFS= read -r -d '' path; do
        protect_path "$path"
    done < <(find "$root" -print0 2>/dev/null)

    log "processed newly arrived directory tree: $root"
}

# ---------------------------------------------------------------------------
# Event loop
# ---------------------------------------------------------------------------

# Watch only events that can affect the policy:
#   CREATE       new entry; apply protection promptly
#   CLOSE_WRITE  final check after a writer closes a file
#   MODIFY       catch changes to existing files, as requested
#   MOVED_TO     moved-in files/directories; scan an arriving directory tree
#   ATTRIB       ownership/mode changes made by other processes
#
# Our own chown/chmod operations can generate ATTRIB events. This is safe:
# the next check sees the desired state and performs no further change.
#
# MOVED_FROM and DELETE are ignored. A file moved out of the tree needs no
# correction here; a file moved into it is handled by MOVED_TO.
#
# %0 is inotifywait's NUL separator. Using NUL-delimited records means spaces,
# tabs, and even newlines in pathnames do not break the event parser.
EVENTS="create,close_write,modify,moved_to,attrib"

# Validate configured roots before starting. Missing roots are logged and
# skipped; this lets one absent optional library root coexist with the others.
VALID_ROOTS=()
for root in "${WATCH_ROOTS[@]}"; do
    if [[ -d "$root" ]]; then
        VALID_ROOTS+=("$root")
    else
        log "WARNING: configured library root is absent; not watching: $root"
    fi
done
((${#VALID_ROOTS[@]} > 0)) || die "none of the configured library roots exists"

log "starting recursive watches; no startup permissions sweep will be run"
log "watching ${#VALID_ROOTS[@]} library roots"

# -r recursively installs watches on existing subdirectories. inotifywait
# also adds watches for directories created beneath watched directories.
# If it exits (including a watch-limit or queue-overflow failure), the service
# exits nonzero and systemd restarts it. There is intentionally no whole-library
# reconciliation sweep on restart.
while IFS= read -r -d '' path && IFS= read -r -d '' event_names; do
    # Queue overflow means events may have been lost. Do not pretend the state
    # is fully protected: exit so systemd restarts the watcher and logs the
    # failure. No expensive full-tree repair is attempted.
    if [[ ",$event_names," == *",Q_OVERFLOW,"* ]]; then
        die "inotify event queue overflow; restarting watcher (no full sweep)"
    fi

    [[ -n "$path" ]] || continue

    # A directory CREATE or MOVED_TO can represent a pre-populated tree.
    # Scan that new subtree once. Other directory events only check that
    # directory itself, avoiding recursive scans on every ATTRIB/MODIFY.
    if [[ -d "$path" && ! -L "$path" ]]; then
        if [[ ",$event_names," == *",CREATE,"* ||
              ",$event_names," == *",MOVED_TO,"* ]]; then
            protect_tree "$path"
        else
            protect_directory "$path"
        fi
    else
        protect_file "$path"
    fi
done < <(
    "$INOTIFYWAIT" \
        --monitor \
        --recursive \
        --quiet \
        --no-newline \
        --event "$EVENTS" \
        --format '%w%f%0%e%0' \
        "${VALID_ROOTS[@]}"
)

die "inotifywait exited; systemd should restart the service"
