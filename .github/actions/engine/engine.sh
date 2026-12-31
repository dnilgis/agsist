#!/bin/bash
# The engine: the collection code (paths in .github/engine-paths) lives on a
# branch of the private repo and is copied into the checkout before it runs.
#
# In Actions (the "Engine checkout" step, .github/actions/engine/action.yml):
#   engine.sh plan              decide in-repo or private (MODE, HAVE_TOKEN), write step outputs,
#                               and install the commit guard (engine.sh hook)
#   engine.sh hook              install the job's commit guard: a new file under data/ whose name date
#                               is more than 2 days ahead (UTC) is left out of the commit with a warning
#                               and a COMMIT-GUARD line in the message (cron_health.py commit-guard row),
#                               unless .github/future-dated-data.txt lists it (Nov 4, 2026: a test's
#                               made-up day, data/daily-sent/2099-01-01.json, reached main in a commit)
#   engine.sh overlay <dir>     copy the engine paths from <dir> (the private checkout) into place;
#                               a same-named engine branch checked out at .engine-pair wins over <dir>,
#                               and the files it changes against <dir> (the default branch) are listed
#                               in the git directory (agsist-engine-changed) for the test pick
# In a local session (from anywhere inside the checkout):
#   engine.sh pull              clone or update the engine next to this checkout
#                               (ENGINE_DIR, default ../<repo>-engine) and copy it in; the engine
#                               branch is ENGINE_BRANCH, else the one named like this checkout's
#                               branch when the engine has it, else the default branch; on a branch
#                               other than the default it lists the files that branch changes (as overlay)
#   engine.sh pair [branch]     print the engine branch a run of <branch> uses (default: this
#                               checkout's branch): the same-named engine branch when it exists
#                               on ENGINE_REMOTE, else the default
#   engine.sh save [message]    copy this checkout's engine paths back into ENGINE_DIR and
#                               commit there (it does not push; it prints the push line)
#   engine.sh changed           print the engine files this checkout changes: the list pull wrote
#                               (the branch against the default one) and every edit or new file
#                               against ENGINE_DIR's HEAD (quick.sh, wip-push.sh, verify-gate.mjs)
# (Nov 11, 2026: "mode private" in .github/engine-paths. This repository tracks none of the engine
# paths; the engine branch is the only copy. The main-to-engine sync (engine-sync.yml and its
# only-engine refusal) is retired: code changes land on a paired fx/x branch of the engine and the
# lead merges it into the default branch.)
#
# Rules:
# - While this repository still tracks a path, the copy never overwrites a
#   tracked file: the checkout stays clean, so a job's `git pull --rebase`
#   cannot stop on a code file. Once the code is gone from this repository the
#   engine copy is the only copy: no sparse set-aside, nothing in the index, a
#   job's own sparse checkout untouched (.gitignore and info/exclude keep it out
#   of every commit).
# - In Actions, every engine path (and the scratch checkout) goes into
#   .git/info/exclude, so a job's bare `git add -A` can never put private code
#   in this repository. A local `pull` does not touch info/exclude (it is shared
#   by every worktree of a clone and would hide new files from git status);
#   locally .gitignore covers the paths once the code has left this repository.
# - The key is never printed: it reaches only actions/checkout (with
#   persist-credentials false, so it is not left in .git/config either).
set -uo pipefail

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "engine: not inside a git checkout" >&2; exit 1; }
CONF="$ROOT/.github/engine-paths"
[ -f "$CONF" ] || { echo "engine: $CONF is missing" >&2; exit 1; }
REPO=$(awk '$1=="repo"{print $2}' "$CONF")
BRANCH=$(awk '$1=="branch"{print $2}' "$CONF")
FIXED_MODE=$(awk '$1=="mode"{print $2}' "$CONF")
mapfile -t PATHS < <(awk '$1=="path"{print $2}' "$CONF")
# BUILD-RULES 74a (Nov 19, 2026): the engine clone is never a worktree of the shared engine-agsist branch.
# guard_dir/guard_switch are inline so the very first pull (before scripts/dev/engine_guard.sh is copied in)
# is guarded too; CI is exempt. guard_commit comes from the engine file when it is there.
guard_dir() { # ENGINE_DIR (set) on a worktree on engine-agsist, or on the shared clone
  local d="${ENGINE_DIR:-}" gd cd why=""
  [ -n "$d" ] && [ "${GITHUB_ACTIONS:-}" != true ] && git -C "$d" rev-parse --git-dir >/dev/null 2>&1 || return 0
  gd=$(git -C "$d" rev-parse --absolute-git-dir 2>/dev/null); cd=$(git -C "$d" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
  if [ "$(git -C "$d" symbolic-ref --short -q HEAD)" = engine-agsist ]; then why="it is a worktree on the engine-agsist branch"
  elif [ "$gd" = "$cd" ] && [ "$(git -C "$d" worktree list --porcelain 2>/dev/null | grep -c '^worktree ')" -gt 1 ]; then why="it is the shared clone"; fi
  [ -z "$why" ] && return 0
  echo "REFUSED (BUILD-RULES 74a): ENGINE_DIR=$d, and $why. Unset ENGINE_DIR: pull would switch that worktree onto the shared local engine-agsist." >&2
  return 1
}
guard_switch() { # pull is about to check out $2 in $1: not in a linked worktree whose branch changes, nor onto a branch checked out elsewhere
  local d="$1" t="$2" cur here other
  [ "${GITHUB_ACTIONS:-}" != true ] && git -C "$d" rev-parse --git-dir >/dev/null 2>&1 || return 0
  cur=$(git -C "$d" symbolic-ref --short -q HEAD); [ "$cur" = "$t" ] && return 0
  here=$(cd "$(git -C "$d" rev-parse --show-toplevel)" && pwd -P)
  other=$(git -C "$d" worktree list --porcelain | awk -v t="refs/heads/$t" -v h="$here" '/^worktree /{w=substr($0,10)} $0=="branch " t && w!=h {print w}' | head -1)
  if [ "$(git -C "$d" rev-parse --absolute-git-dir)" != "$(git -C "$d" rev-parse --path-format=absolute --git-common-dir)" ] || [ -n "$other" ]; then
    echo "REFUSED (BUILD-RULES 74a): engine.sh pull would switch $d from ${cur:-a detached HEAD} to $t, but it is a linked worktree${other:+ and $t is checked out in $other}. Unset ENGINE_DIR (a pull never switches a worktree it did not clone)." >&2
    return 1
  fi
}
guard() { local gs="$ROOT/scripts/dev/engine_guard.sh"; [ -f "$gs" ] || return 0; bash "$gs" "$@"; }
SCRATCH=.engine-src
PAIR=.engine-pair
MAIN_BRANCH=main
# the files a run's own engine branch changes against the default one, one per line ("*": unknown), in the git
# directory (never the checkout); the test pick and the generated-set prebuild in the engine read it
CHANGED_NOTE=agsist-engine-changed
# beside it: the default engine branch's copy of each listed file that it has (a test comparing a file with the
# default branch's version reads it there; the checkout holds the run's own branch)
BASE_COPY=agsist-engine-base

say_fail() {
  # one loud line in the log and in the job summary, then stop
  echo "::error title=engine checkout failing::$1"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '### Engine checkout failing\n\n%s\n\nNothing was run or published by this job.\n' "$1" >> "$GITHUB_STEP_SUMMARY"
  exit 1
}

exclude_paths() {
  local ex; ex="$(git -C "$ROOT" rev-parse --git-path info/exclude)"
  case "$ex" in /*) ;; *) ex="$ROOT/$ex" ;; esac
  mkdir -p "$(dirname "$ex")"; touch "$ex"
  local p line
  for line in "/$SCRATCH/" "/$PAIR/" $(for p in "${PATHS[@]}"; do echo "/$p"; done); do
    grep -qxF -- "$line" "$ex" || echo "$line" >> "$ex"
  done
}

# The commit guard (Nov 4, 2026). A self-test once wrote the sent copy of its made-up
# day, data/daily-sent/2099-01-01.json, into the real checkout, and a later commit carried it to main.
# Every job that runs code passes through this script first, so every job's `git commit` gets a
# pre-commit hook: a NEW file under data/ whose earliest date in its path (YYYY-MM-DD) is more than
# 2 days after today (UTC) is taken out of the commit with a warning. The data commit itself goes on
# (rule 15: fail soft); a commit left with nothing in it is refused, never made empty. Real future
# files (forecasts, schedules) are listed with a reason in .github/future-dated-data.txt (a line
# "<path> <reason>"; a path ending in / covers its folder). An engine test runs it.
GUARD_MARK="agsist commit guard (engine.sh hook)"
# A drop must reach a red row (Nov 4, 2026): a ::warning on a green data job is read by nobody, so a
# real future file with no allow-list line would be left out of every commit unseen. The pre-commit
# hook prints one fixed line, COMMIT-GUARD dropped=N path=<first path>, and leaves a note in the git
# directory; the commit-msg hook adds that same line to the commit's message. The cron-health
# commit-guard row reads the messages of the last 24 h of commits on main (a few API calls) and goes
# red on any. A commit left with nothing in it is still refused: that job's commit step fails, a red
# run of its own, and the line is in its log.
# Speed: only new (A) or renamed (R) paths under data/ are looked at, and the date is read with bash's own
# regex, so a first add of thousands of files takes no subprocess each. A rename onto a made-up day puts the
# old path back, so the commit carries neither half of the move. The note the commit-msg hook reads holds
# the tree being committed; a note from a commit that stopped after the hook is never used by a later one.
install_hook() {
  local hooks hook
  hooks="$(git -C "$ROOT" rev-parse --git-path hooks)"
  case "$hooks" in /*) ;; *) hooks="$ROOT/$hooks" ;; esac
  for hook in "$hooks/pre-commit" "$hooks/commit-msg"; do
    if [ -e "$hook" ] && ! grep -qF "$GUARD_MARK" "$hook"; then
      echo "::notice title=commit guard not installed::a ${hook##*/} hook is already there"; return 0
    fi
  done
  mkdir -p "$hooks"
  hook="$hooks/pre-commit"
  cat > "$hook" <<'HOOK'
#!/bin/bash
# agsist commit guard (engine.sh hook). Written by .github/actions/engine/engine.sh; see install_hook there.
root="$(git rev-parse --show-toplevel)" || exit 0
note="$(git rev-parse --git-path agsist-commit-guard)" || exit 0
rm -f "$note"
lim="$(date -u -d '+2 days' +%F)" || exit 0
allow="$root/.github/future-dated-data.txt"
re='(19|20)[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])'
dropped=0 first=""
while IFS= read -r -d '' st; do
  old=""
  case "$st" in R*) IFS= read -r -d '' old ;; esac
  IFS= read -r -d '' f || break
  case "$f" in data/*) ;; *) continue ;; esac
  d="" s="$f"
  while [[ "$s" =~ $re ]]; do
    m="${BASH_REMATCH[0]}"
    { [ -z "$d" ] || [[ "$m" < "$d" ]]; } && d="$m"
    s="${s#*"$m"}"
  done
  [ -n "$d" ] && [[ "$d" > "$lim" ]] || continue
  ok=0
  if [ -f "$allow" ]; then
    while read -r p _; do
      case "$p" in ''|'#'*) continue ;; */) [[ "$f" == "$p"* ]] && ok=1 ;; *) [ "$f" = "$p" ] && ok=1 ;; esac
    done < "$allow"
  fi
  [ "$ok" = 1 ] && continue
  git rm --cached -q -- "$f" || continue
  # a rename onto a made-up day: the old path goes back as it was, so the commit carries no half of the move
  [ -n "$old" ] && git reset -q HEAD -- "$old" 2>/dev/null
  dropped=$((dropped + 1)); [ -z "$first" ] && first="$f"
  echo "::warning title=test-shaped file left out of the commit::$f is dated $d, more than 2 days ahead; a test or a self-test wrote it into the checkout. Real future files go in .github/future-dated-data.txt with a reason."
done < <(git diff --cached --name-status -M --diff-filter=AR -z -- data/)
if [ "$dropped" -gt 0 ]; then
  line="COMMIT-GUARD dropped=$dropped path=$first"
  echo "$line"
  if git diff --cached --quiet; then
    echo "commit guard: nothing left to commit after $dropped test-shaped file(s) were left out"
    exit 1
  fi
  # keyed to the tree being committed: a note left by a commit that stopped after this hook (an empty
  # message, GIT_EDITOR=false) never reaches a later commit or merge, whose tree differs
  printf '%s\t%s\n' "$(git write-tree)" "$line" > "$note"
fi
exit 0
HOOK
  chmod +x "$hook"
  hook="$hooks/commit-msg"
  cat > "$hook" <<'HOOK'
#!/bin/bash
# agsist commit guard (engine.sh hook). Written by .github/actions/engine/engine.sh; see install_hook there.
# Carries the pre-commit hook's COMMIT-GUARD line into the message, so cron_health.py can see it on main.
note="$(git rev-parse --git-path agsist-commit-guard)" || exit 0
[ -s "$note" ] || exit 0
IFS=$'\t' read -r tree line < "$note"
rm -f "$note"
[ -n "$line" ] && [ "$tree" = "$(git write-tree)" ] && printf '\n%s\n' "$line" >> "$1"
exit 0
HOOK
  chmod +x "$hook"
}

# copy <src> into the checkout, path by path
# Tests come from the commit being tested (Nov 4, 2026, PR #319). A pull request's checks ran on a commit
# from before #318 while the engine was already synced with #318: the overlay added a new test
# (missing here, so "add what is missing"), but kept this commit's older dev tool and pr-checks.yml,
# and two tests failed on code they never had. On a
# pull request run (GITHUB_EVENT_NAME pull_request or pull_request_target) the overlay adds nothing under
# TESTS_FROM_COMMIT that this commit lacks: the tests and the dev tools they test are this commit's own.
# What stays overlaid there: the rest of scripts/ and build/ (collection code a job runs; a file this
# commit lacks is code it does not call, and once the public copy is retired the engine is the only copy),
# and every path this repository no longer tracks at all (then the engine is the only copy, tests too).
# Main's runs (push, schedule, workflow_run, a dispatch, main-checks.yml's call of pr-checks) are not
# pull request runs and get the whole engine as before.
TESTS_FROM_COMMIT=("test/" "scripts/dev/")
from_commit() {
  local t
  for t in "${TESTS_FROM_COMMIT[@]}"; do [[ "$1" == "$t"* ]] && return 0; done
  return 1
}

overlay_from() {
  local src="$1" excl="${2:-exclude}" p kept=0 n pr=0 held
  case "${GITHUB_EVENT_NAME:-}" in pull_request|pull_request_target) pr=1 ;; esac
  [ "$excl" = "local" ] && pr=0
  held="$(mktemp)"
  for p in "${PATHS[@]}"; do
    [ -e "$src/$p" ] || say_fail "the engine branch $BRANCH has no $p"
  done
  [ "$excl" = "exclude" ] && exclude_paths
  for p in "${PATHS[@]}"; do
    if [ -n "$(git -C "$ROOT" ls-files -- "$p" | head -1)" ]; then
      # still tracked here: add what is missing, never overwrite
      n=$(git -C "$ROOT" ls-files -z -- "$p" | (cd "$ROOT" && while IFS= read -r -d '' f; do
            [ -f "$src/$f" ] && [ -f "$f" ] && ! cmp -s "$src/$f" "$f" && echo x; done) | wc -l)
      kept=$((kept + n))
      (cd "$src" && find "$p" \( -type f -o -type l \) -print0) | while IFS= read -r -d '' f; do
        [ -e "$ROOT/$f" ] || [ -L "$ROOT/$f" ] && continue
        if [ "$pr" = 1 ] && from_commit "$f"; then echo "$f" >> "$held"; continue; fi
        mkdir -p "$ROOT/$(dirname "$f")" && cp -a "$src/$f" "$ROOT/$f" || exit 1
      done || say_fail "could not copy $p from the engine"
    else
      rm -rf "${ROOT:?}/$p"
      cp -a "$src/$p" "$ROOT/$p" || say_fail "could not copy $p from the engine"
    fi
  done
  n=$(wc -l < "$held"); rm -f "$held"
  if [ "$n" -gt 0 ]; then
    echo "::notice title=tests from this commit::$n engine file(s) under ${TESTS_FROM_COMMIT[*]} that this commit does not have were left out (a pull request run tests its own commit)"
  fi
  if [ "$kept" -gt 0 ]; then
    echo "::notice title=engine older than this repository::$kept file(s) differ from this repository's copy; this repository's copy was used (it still tracks the code). Bring the engine up to date: bash .github/actions/engine/engine.sh save"
  fi
}

base_dir() {
  local p; p="$(git -C "$ROOT" rev-parse --git-path "$BASE_COPY")"
  case "$p" in /*) ;; *) p="$ROOT/$p" ;; esac
  echo "$p"
}

# keep the default branch's copy of each listed file: base_keep <list file> <command printing one file's content>
base_keep() {
  local b f; b="$(base_dir)"; rm -rf "$b"; mkdir -p "$b" || return 1
  while IFS= read -r f; do
    [ -n "$f" ] && [ "$f" != "*" ] || continue
    mkdir -p "$b/$(dirname "$f")" || return 1
    "${@:2}" "$f" > "$b/$f" 2>/dev/null || rm -f "$b/$f"
  done < "$1"
}
from_dir() { [ -f "$BASE_SRC/$1" ] && cat "$BASE_SRC/$1"; }
from_ref() { git -C "$BASE_SRC" show "FETCH_HEAD:$1"; }

changed_note() {
  local p; p="$(git -C "$ROOT" rev-parse --git-path "$CHANGED_NOTE")"
  case "$p" in /*) ;; *) p="$ROOT/$p" ;; esac
  echo "$p"
}

# the engine paths whose blob or mode differs between two checkouts' HEAD trees (either side may lack a file)
tree_diff() {
  { git -C "$1" ls-tree -r HEAD -- "${PATHS[@]}" | sed 's/^/A /'
    git -C "$2" ls-tree -r HEAD -- "${PATHS[@]}" | sed 's/^/B /'; } |
    awk -F'\t' '{ split($1, h, " "); v = h[2] " " h[4]; if (h[1] == "A") a[$2] = v; else b[$2] = v }
      END { for (k in a) if (a[k] != b[k]) print k; for (k in b) if (!(k in a)) print k }' | LC_ALL=C sort
}

# Mode private (the code left this repository, Nov 11, 2026): a commit that still tracks any file under the
# engine paths is refused before anything is copied. A pull request branched before the removal, or one that
# adds a test file back, would otherwise be treated as "still tracked" and run only its own few files.
refuse_tracked() {
  [ "$FIXED_MODE" = "private" ] || return 0
  local n
  n=$(git -C "$ROOT" ls-files -- "${PATHS[@]}" | wc -l)
  [ "$n" -eq 0 ] && return 0
  say_fail "$n file(s) under ${PATHS[*]} are tracked in this commit, but .github/engine-paths says mode private (the code lives only on the engine branch). Bring main in (it removed them) or git rm --cached them; code changes go on the engine branch of the same name."
}

# A branch name a run may pair with: plain characters only, never the default or main.
pair_name() {
  local b="${1:-}"
  [ -n "$b" ] && [ "$b" != "$BRANCH" ] && [ "$b" != "$MAIN_BRANCH" ] || return 1
  [[ "$b" =~ ^[A-Za-z0-9._/-]+$ ]] && [[ "$b" != *..* ]] && git check-ref-format --branch "$b" >/dev/null 2>&1
}

# The engine wins (Nov 5, 2026, curtain step P1). In private mode a run on main, or a run whose
# same-named engine branch was checked out (a pull request fx/x with fx/x on the engine), uses the
# engine's copy of every engine path, even while this repository still tracks the code. The tracked
# copy is set aside with a sparse checkout (patterns kept, the engine paths left out) and
# sparse.expectFilesOutsideOfPatterns, so the engine's files sit where the code was, git sees them as
# outside the checkout: `git status` stays clean, a bare `git add -A` never stages them, and a
# `git pull --rebase` over a code change on main goes through (it updates the index only). A file this
# commit tracks that the engine lacks (the engine a few minutes behind a merge) is taken from this
# commit, with a notice counting them.
set_aside() {
  local sp was
  sp="$(git -C "$ROOT" rev-parse --git-path info/sparse-checkout)"
  case "$sp" in /*) ;; *) sp="$ROOT/$sp" ;; esac
  was="$(git -C "$ROOT" config --bool core.sparseCheckout 2>/dev/null || echo false)"
  {
    if [ "$was" = "true" ] && [ -s "$sp" ]; then
      grep -v '^[[:space:]]*$' "$sp"     # the patterns as written (cone mode writes them out in full too)
    else
      echo '/*'
      git -C "$ROOT" config agsist.engineSparse full   # a full checkout: check_site_budget.py still walks it
    fi
    for p in "${PATHS[@]}"; do printf '!/%s/\n!/%s/**\n' "$p" "$p"; done
  } > "$sp.engine" || return 1
  git -C "$ROOT" config sparse.expectFilesOutsideOfPatterns true || return 1
  git -C "$ROOT" sparse-checkout set --no-cone --stdin < "$sp.engine" 2>&1 | grep -v 'leading slash' >&2
  local rc=${PIPESTATUS[0]}
  rm -f "$sp.engine"
  return "$rc"
}

engine_take() {
  local src="$1" p n=0 diff=0 mode hash f tracked
  for p in "${PATHS[@]}"; do
    [ -e "$src/$p" ] || say_fail "the engine branch has no $p"
  done
  exclude_paths
  tracked="$(git -C "$ROOT" ls-files -- "${PATHS[@]}" | head -1)"
  if [ -n "$tracked" ]; then
    set_aside || say_fail "could not set this repository's copy of the code aside"
    diff=$(git -C "$ROOT" ls-files -s -- "${PATHS[@]}" | while read -r mode hash _ f; do
             [ -f "$src/$f" ] && [ "$(git hash-object --no-filters -- "$src/$f")" != "$hash" ] && echo x; done | wc -l)
  fi
  for p in "${PATHS[@]}"; do
    rm -rf "${ROOT:?}/$p"
    cp -a "$src/$p" "$ROOT/$p" || say_fail "could not copy $p from the engine"
  done
  if [ -n "$tracked" ]; then
    n=$(git -C "$ROOT" ls-files -s -z -- "${PATHS[@]}" | (cd "$ROOT" && while IFS= read -r -d '' rec; do
          f="${rec#*$'\t'}"; read -r mode hash _ <<< "${rec%%$'\t'*}"
          [ -e "$f" ] || [ -L "$f" ] && continue
          mkdir -p "$(dirname "$f")" || exit 1
          case "$mode" in
            120000) ln -s "$(git cat-file blob "$hash")" "$f" ;;
            100755) git cat-file blob "$hash" > "$f" && chmod +x "$f" ;;
            100644) git cat-file blob "$hash" > "$f" ;;
            *) continue ;;
          esac || { echo FAIL; exit 1; }
          echo x; done) | sort | uniq -c | awk '$2=="x"{n=$1} $2=="FAIL"{f=1} END{print f ? "fail" : n+0}')
    [ "$n" = "fail" ] && say_fail "could not take a file the engine lacks from this commit"
    # anything git still counts as a change under the engine paths would reach a job's commit
    git -C "$ROOT" ls-files -t -z -- "${PATHS[@]}" | tr '\0' '\n' | awk '$1!="S"{sub(/^[^ ]+ /,""); print}' |
      (cd "$ROOT" && xargs -r -d '\n' git update-index --skip-worktree --) || say_fail "could not set this repository's copy of the code aside"
    [ -z "$(git -C "$ROOT" status --porcelain -- "${PATHS[@]}" | head -1)" ] ||
      say_fail "the engine copy shows as a change to this repository; nothing was run"
  fi
  if [ "$n" -gt 0 ]; then
    echo "::notice title=engine behind this commit::$n file(s) this commit has and the engine lacks were taken from this commit"
  fi
  if [ "$diff" -gt 0 ]; then
    echo "::notice title=engine differs from this commit::$diff file(s) differ from this repository's copy; the engine copy was used"
  fi
}

# The pair as it would merge (Dec 31, 2026). A paired branch's copy of every file is the one it had when it last
# took the default branch in. At 17:23:54 four open fx/* engine branches took engine-agsist in; 27 seconds later the
# merge bot moved the service worker pin in test/home-today-card.test.mjs to main's new number (646), and every one
# of those pull requests ran the branch's old pin (645) against main's sw.js and failed two tests it never touched.
# So a paired run takes the default branch's copy with only the files the pair itself changes since the two parted
# laid on top: what the merge would hold (where both changed a file, the branch's copy, with a notice). Both
# checkouts carry some history (action.yml: fetch-depth, trees and commits only); the newest commit the pair has that
# the default branch also has is where they parted. When none is in reach the pair's whole copy runs, as before.
# pair_base <default dir> <pair dir>: print that commit, or fail
pair_base() {
  local seen all rc
  seen="$(mktemp)"; all="$(mktemp)"
  # each list goes to a file first, and awk reads to the end: a reader that stops at its first match while
  # git rev-list is still writing kills git with SIGPIPE, pipefail turns that into a failure, and the overlay
  # fell back to the branch's whole copy on every run (Dec 31, the first CI runs of this change, gawk)
  if git -C "$1" rev-list HEAD > "$seen" 2>/dev/null && git -C "$2" rev-list --topo-order HEAD > "$all" 2>/dev/null; then
    # topological order: a commit never comes before one of its descendants, so the first shared one has no
    # shared descendant (a merge base)
    awk 'NR == FNR { s[$0] = 1; next } !found && ($0 in s) { print; found = 1 } END { exit !found }' "$seen" "$all"
    rc=$?
  else
    rc=1
  fi
  rm -f "$seen" "$all"
  return "$rc"
}
# names_z <dir> <base>: the engine paths that differ between <base> and HEAD in <dir>, one per line, as git stores
# them (-z: no quoting, so a name with a space or a non-ASCII letter is never dropped); fails on a name with a newline
names_z() {
  local f z rc
  z="$(mktemp)"
  git -C "$1" diff -z --name-only --no-renames "$2" HEAD -- "${PATHS[@]}" 2>/dev/null > "$z" || { rm -f "$z"; return 1; }
  while IFS= read -r -d '' f; do
    case "$f" in *$'\n'*) exit 1 ;; esac
    printf '%s\n' "$f"
  done < "$z" | LC_ALL=C sort -u
  rc=${PIPESTATUS[0]}
  rm -f "$z"
  return "$rc"
}
# pair_onto <default dir> <pair dir> <note>: lay the pair's own changes onto the default copy; 0 when done, 1 when
# nothing was changed (the caller falls back); a failure after the first change stops the job
pair_onto() {
  local src="$1" pair="$2" note="$3" base f both=0
  base="$(pair_base "$src" "$pair")" && [ -n "$base" ] || return 1
  names_z "$pair" "$base" > "$note.tmp" || { rm -f "$note.tmp"; return 1; }
  mv "$note.tmp" "$note"
  BASE_SRC="$src" base_keep "$note" from_dir
  both=$(names_z "$src" "$base" | LC_ALL=C comm -12 - "$note" | wc -l)
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    rm -rf "${src:?}/$f" || say_fail "could not lay $PAIRED's changes onto $BRANCH's copy"
    if [ -e "$pair/$f" ] || [ -L "$pair/$f" ]; then
      mkdir -p "$src/$(dirname "$f")" && cp -a "$pair/$f" "$src/$f" || say_fail "could not lay $PAIRED's changes onto $BRANCH's copy"
    fi
  done < "$note"
  [ "$both" -gt 0 ] && echo "::notice title=engine branch behind $BRANCH::$both file(s) changed on both $PAIRED and $BRANCH since they parted; the branch's copy of those runs. Merge origin/$BRANCH into $PAIRED"
  return 0
}

cmd="${1:-}"; shift || true
case "$cmd" in
  hook)
    install_hook
    echo "engine: commit guard installed" ;;
  behind)
    # A push to main that changed engine paths started its jobs at once, while the main-to-engine sync was still
    # copying that change to the engine branch (Nov 6: sponsor-report on #372 read its checks 2 s before the sync landed and
    # failed on the old copy). With the engine checked out in <dir>, this says whether that copy predates such a
    # push; if it does it waits until WAIT_SECONDS after the push and writes retry=true, and the action checks the
    # engine out once more. It holds no key and never fails the job. Under mode private no push to main changes an
    # engine path (the code is not tracked here), so it never waits.
    src="${1:?behind needs the engine checkout directory}"
    case "$src" in /*) ;; *) src="$ROOT/$src" ;; esac
    out="${GITHUB_OUTPUT:-/dev/null}"; ev="${GITHUB_EVENT_PATH:-}"
    [ "${GITHUB_EVENT_NAME:-}" = "push" ] && [ -f "$ev" ] && [ -e "$src/.git" ] || { echo "retry=false" >> "$out"; exit 0; }
    # which files the push changed: the event's own lists, and git's view of the commit itself (Nov 6: the first live
    # run, the push of #381, found no engine path in the event and did not wait though the engine was 5 minutes behind)
    changed="$(mktemp)"
    pushed_git=""
    if [ "${ENGINE_BEHIND_GIT:-1}" = "1" ]; then
      # a CI checkout is one commit deep: fetch the parent so the commit's own change list can be read (a full local
      # clone is never made shallow)
      [ "$(git -C "$ROOT" rev-parse --is-shallow-repository 2>/dev/null)" = "true" ] &&
        timeout 60 git -C "$ROOT" fetch -q --depth=2 origin "${GITHUB_SHA:-HEAD}" 2>/dev/null
      # the push's own commit, not HEAD: a job that checks out ref: main can be on a newer bot commit
      c="${GITHUB_SHA:-HEAD}"
      git -C "$ROOT" diff --no-renames --name-only "$c~1" "$c" >> "$changed" 2>/dev/null || true
      pushed_git="$(git -C "$ROOT" log -1 --format=%cI "$c" 2>/dev/null || true)"
    fi
    verdict=$(python3 - "$ev" "$(git -C "$src" log -1 --format=%cI)" "${WAIT_SECONDS:-120}" "$changed" "$pushed_git" "${PATHS[@]}" <<'PY'
import json, sys
from datetime import datetime, timezone
ev = json.load(open(sys.argv[1])); engine, limit, changed, pushed_git = sys.argv[2], int(sys.argv[3]), sys.argv[4], sys.argv[5]
paths = sys.argv[6:]
hc = ev.get("head_commit") or {}
files = [f for c in (ev.get("commits") or [hc]) for k in ("added", "modified", "removed") for f in (c.get(k) or [])]
files += [l.strip() for l in open(changed) if l.strip()]
hit = [f for f in files if any(f == p or f.startswith(p.rstrip("/") + "/") for p in paths)]
if not hit:
    print("fresh this push changes no engine path (%d file(s) listed)" % len(files)); sys.exit()
stamp = hc.get("timestamp") or pushed_git
if not stamp:
    print("fresh no time for this push"); sys.exit()
t = lambda x: datetime.fromisoformat(x.replace("Z", "+00:00"))
pushed = t(stamp)
if t(engine) >= pushed:
    print("fresh the engine copy (%s) is not older than this push (%s)" % (engine, stamp)); sys.exit()
print("behind %d" % max(0, int(limit - (datetime.now(timezone.utc) - pushed).total_seconds())))
PY
)
    rm -f "$changed"
    case "$verdict" in
      behind*) s=${verdict#behind }; echo "engine: the engine copy predates this push; waiting ${s}s, then checking out again"
               [ "$s" -gt 0 ] && sleep "$s"; echo "retry=true" >> "$out" ;;
      *) echo "engine: no second checkout (${verdict:-no verdict})"; echo "retry=false" >> "$out" ;;
    esac ;;
  plan)
    install_hook
    mode="${FIXED_MODE:-${MODE:-}}"
    out="${GITHUB_OUTPUT:-/dev/null}"
    if [ "$mode" = "private" ]; then
      [ "${HAVE_TOKEN:-false}" = "true" ] || say_fail "PRIVATE_REPO_TOKEN is not set in this repository's Actions secrets (needed to read $REPO $BRANCH)"
      exclude_paths
      # a run on fx/x (a pull request's head, a dispatch or push on that branch) tries the engine
      # branch fx/x first, so it runs its own branch's code (build rule 62, 66); main and the rest
      # use the default engine branch
      # never on pull_request_target: it runs with a write token, and a head branch name is the PR's to pick
      paired=""
      [ "${GITHUB_EVENT_NAME:-}" != "pull_request_target" ] && pair_name "${RUN_BRANCH:-}" && paired="$RUN_BRANCH"
      { echo "private=true"; echo "repo=$REPO"; echo "ref=$BRANCH"; echo "paired=$paired"; } >> "$out"
      echo "engine: private, $REPO $BRANCH${paired:+ (the same-named engine branch $paired first, when it exists)}"
    elif [ -z "$mode" ] || [ "$mode" = "in-repo" ]; then
      have=0; for p in "${PATHS[@]}"; do [ -e "$ROOT/$p" ] && have=1; done
      [ "$have" = 1 ] || say_fail "the code is not in this repository (${PATHS[*]}); set the repository variable ENGINE_MODE=private"
      echo "private=false" >> "$out"
      echo "engine: in-repo (this repository's own ${PATHS[*]})"
    else
      say_fail "ENGINE_MODE is '$mode'; use private or leave it empty"
    fi ;;
  overlay)
    src="${1:?overlay needs the engine checkout directory}"
    case "$src" in /*) ;; *) src="$ROOT/$src" ;; esac
    pair="$ROOT/$PAIR"
    pr=0; case "${GITHUB_EVENT_NAME:-}" in pull_request|pull_request_target) pr=1 ;; esac
    refuse_tracked
    if [ "${GITHUB_EVENT_NAME:-}" != "pull_request_target" ] && [ "${PAIRED_OUTCOME:-}" = "success" ] && [ -n "${PAIRED:-}" ] && [ -d "$pair/.git" -o -f "$pair/.git" ]; then
      # the run's own engine branch: its code wins, tests included
      from="$PAIRED"; sha=$(git -C "$pair" rev-parse HEAD)
      # what it changes against the default branch, for the test pick and the generated-set prebuild (the code
      # is not in this repository, so this commit's own diff cannot show it). Counts only in the log.
      note="$(changed_note)"
      if [ "${CHECKOUT_OUTCOME:-}" = "success" ] && [ -d "$src/.git" -o -f "$src/.git" ] && pair_onto "$src" "$pair" "$note"; then
        echo "engine: the branch $PAIRED changes $(grep -c . "$note") file(s) since it left $BRANCH, and runs $BRANCH's copy of the rest (the test pick reads them)"
        pair="$src"
      elif [ "${CHECKOUT_OUTCOME:-}" = "success" ] && [ -d "$src/.git" -o -f "$src/.git" ] && tree_diff "$pair" "$src" > "$note.tmp"; then
        echo "::notice title=engine branch as checked out::no commit shared by $PAIRED and $BRANCH within reach; the branch's whole copy runs (merge origin/$BRANCH into it if its pins are old)"
        mv "$note.tmp" "$note"
        BASE_SRC="$src" base_keep "$note" from_dir
        echo "engine: the branch $PAIRED changes $(grep -c . "$note") file(s) against $BRANCH (the test pick reads them)"
      else
        rm -f "$note.tmp"; echo '*' > "$note"; rm -rf "$(base_dir)"
        echo "::notice title=engine change list unknown::the default engine branch could not be compared with $PAIRED; every test runs"
      fi
      engine_take "$pair"
      pair="$ROOT/$PAIR"
      how="the engine copy"
    else
      rm -f "$(changed_note)"; rm -rf "$(base_dir)"
      [ "${CHECKOUT_OUTCOME:-success}" = "success" ] && [ -d "$src/.git" -o -f "$src/.git" ] ||
        say_fail "could not check out $REPO $BRANCH (key expired, revoked, not granted on $REPO, or the branch is gone)"
      from="$BRANCH"; sha=$(git -C "$src" rev-parse HEAD)
      if [ "$pr" = 0 ] && [ "${RUN_BRANCH:-}" = "$MAIN_BRANCH" ]; then
        engine_take "$src"
        how="the engine copy"
      else
        # a pull request or a branch run with no same-named engine branch: this commit's own code
        # (while it still has it) is what is being tested; under mode private it has none, so the
        # default engine branch is the whole copy
        overlay_from "$src"
        if [ "$FIXED_MODE" = "private" ]; then how="the engine copy (default branch)"; else how="this commit's copy where it has one"; fi
      fi
    fi
    rm -rf "$src" "$pair"
    echo "engine: $sha from $from ($REPO), paths ${PATHS[*]}, $how"
    [ -n "${GITHUB_OUTPUT:-}" ] && echo "sha=$sha" >> "$GITHUB_OUTPUT"
    true ;;
  pair)
    b="${1:-$(git -C "$ROOT" symbolic-ref --short -q HEAD || true)}"
    remote="${ENGINE_REMOTE:-https://github.com/$REPO.git}"
    if pair_name "$b" && git ls-remote --exit-code --heads "$remote" "refs/heads/$b" >/dev/null 2>&1; then
      echo "$b"
    else
      echo "$BRANCH"
    fi ;;
  pull)
    guard_dir || exit 1
    refuse_tracked
    ED="${ENGINE_DIR:-$(dirname "$ROOT")/$(basename "$ROOT")-engine}"
    EB="${ENGINE_BRANCH:-$(bash "$0" pair)}"
    [ -e "$ED/.git" ] && { guard_switch "$ED" "$EB" || exit 1; }
    if [ -e "$ED/.git" ]; then
      git -C "$ED" fetch -q origin "$EB" || { echo "engine: could not fetch $EB into $ED" >&2; exit 1; }
      if [ "$(git -C "$ED" symbolic-ref --short -q HEAD)" != "$EB" ]; then
        git -C "$ED" checkout -q "$EB" 2>/dev/null || git -C "$ED" checkout -q -b "$EB" FETCH_HEAD ||
          { echo "engine: could not switch $ED to $EB" >&2; exit 1; }
      fi
      git -C "$ED" merge -q --ff-only FETCH_HEAD || { echo "engine: could not update $ED" >&2; exit 1; }
    else
      git clone -q -b "$EB" "${ENGINE_REMOTE:-https://github.com/$REPO.git}" "$ED" || { echo "engine: could not clone $REPO $EB into $ED" >&2; exit 1; }
    fi
    overlay_from "$ED" local
    note="$(changed_note)"
    if [ "$EB" = "$BRANCH" ]; then
      rm -f "$note"; rm -rf "$(base_dir)"
    elif git -C "$ED" fetch -q origin "$BRANCH" && git -C "$ED" diff --name-only --no-renames FETCH_HEAD...HEAD -- "${PATHS[@]}" > "$note.tmp"; then
      mv "$note.tmp" "$note"
      BASE_SRC="$ED" base_keep "$note" from_ref
      echo "engine: $EB changes $(grep -c . "$note") file(s) against $BRANCH (the test pick reads them)"
    else
      rm -f "$note.tmp"; echo '*' > "$note"; rm -rf "$(base_dir)"
      echo "engine: could not compare $EB with $BRANCH; the test pick runs every test" >&2
    fi
    echo "engine: $(git -C "$ED" rev-parse --short HEAD) ($EB) from $ED copied into $ROOT (${PATHS[*]})" ;;
  save)
    ED="${ENGINE_DIR:-$(dirname "$ROOT")/$(basename "$ROOT")-engine}"
    guard_dir || exit 1
    guard commit "$ED" --shared-only || exit 1
    [ -e "$ED/.git" ] || { echo "engine: no engine clone at $ED (run engine.sh pull first)" >&2; exit 1; }
    for p in "${PATHS[@]}"; do
      [ -e "$ROOT/$p" ] || { echo "engine: $ROOT/$p is missing; nothing saved" >&2; exit 1; }
    done
    for p in "${PATHS[@]}"; do rm -rf "${ED:?}/$p"; cp -a "$ROOT/$p" "$ED/$p"; done
    # cp -a keeps each file's mtime, so a changed file of the same size can match the old index entry's
    # stat data (an inode reused by rm then cp); drop the paths from the index and add them again so
    # every file is hashed (Nov 4, 2026: a same-size edit was saved as "nothing to save" under load)
    git -C "$ED" rm -r -q --cached --ignore-unmatch -- "${PATHS[@]}" >/dev/null
    git -C "$ED" add -A -- "${PATHS[@]}"
    if git -C "$ED" diff --cached --quiet; then echo "engine: nothing to save"; exit 0; fi
    git -C "$ED" -c user.name="${GIT_AUTHOR_NAME:-dnilgis}" -c user.email="${GIT_AUTHOR_EMAIL:-dnilgis@users.noreply.github.com}" \
      commit -q -m "${1:-engine: from $(basename "$ROOT") $(git -C "$ROOT" rev-parse --short HEAD)}" || exit 1
    git -C "$ED" show --stat --format='engine: committed %h %s' HEAD | tail -n +1 | head -20
    echo "push it: git -C $ED push origin $BRANCH" ;;
  changed)
    ED="${ENGINE_DIR:-$(dirname "$ROOT")/$(basename "$ROOT")-engine}"
    guard_dir || exit 1
    note="$(changed_note)"
    { [ -f "$note" ] && grep -vx '[*]' "$note"
      if [ -e "$ED/.git" ]; then
        # the engine clone's commit against this checkout's copy, read only (no index refresh written)
        git --no-optional-locks -C "$ED" --work-tree="$ROOT" diff --name-only --no-renames HEAD -- "${PATHS[@]}"
        git --no-optional-locks -C "$ED" --work-tree="$ROOT" ls-files --others --exclude-standard -- "${PATHS[@]}"
      fi; } 2>/dev/null | sed '/^$/d' | LC_ALL=C sort -u
    true ;;
  *)
    sed -n '2,34p' "$0"; exit 2 ;;
esac
