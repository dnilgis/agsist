#!/usr/bin/env python3
"""did_work.py: did the workflow run that started this one do its work?

Used by .github/actions/upstream-did-work (see its action.yml). Reads EVENT,
RUN_ID, UPSTREAM, REPO, API and GH_TOKEN from the environment, lists the jobs
of the upstream run (the latest attempt) and writes go=0|1 to $GITHUB_OUTPUT.

  go=1  not a workflow_run event; or the upstream run has no job named "gate" or
        "upstream" (the two filter jobs); or another of its jobs ended success.
  go=0  the upstream's gate skipped every working job (or they failed); or the
        jobs could not be read (fail closed: a missed chained run is caught by
        the next one or the backstop schedule, a false one rebuilds or mails).

A job that ends "success" does not say it changed anything: land-data's commit step ends success
with "No change." For an upstream listed in COMMIT_SUBJECTS the run must also have pushed a commit
with that subject on its branch while its working jobs ran (the commits API, not the run's head_sha,
which is the commit the run started from, and not the [skip ci] mark, which only stops push runs).

Lives beside the action, not in scripts/, so it never comes from the engine copy.

    python3 .github/actions/upstream-did-work/did_work.py --selftest
"""
import datetime
import json
import os
import sys
import urllib.parse
import urllib.request


# A cron_gate.py gate, and this action's own job: a workflow that follows a filtered workflow
# (farmland-atlas-watch after farmland-atlas-pages) must see through both.
FILTER_JOBS = {"gate", "upstream"}

# Upstream workflow file -> subject its commit starts with. A run of one of these goes only when it
# pushed such a commit (Dec 9, 2026: land-data runs committed new sales, the Atlas pages never rebuilt).
COMMIT_SUBJECTS = {"land-data.yml": "Update land data "}
COMMIT_SLACK_SECONDS = 120  # a push lands before the job reports its end; allow for clock and reporting lag


def decide(event, jobs, upstream_file="", commits=None):
    """(go, reason). jobs: [{"name", "conclusion"}] of the upstream run, or None when unreadable.
    upstream_file: basename of the upstream's workflow file; commits: subjects of the commits pushed while
    its working jobs ran, or None when unreadable (only read for a file in COMMIT_SUBJECTS)."""
    go, why = decide_jobs(event, jobs)
    prefix = COMMIT_SUBJECTS.get(upstream_file)
    if not go or not prefix or event != "workflow_run":
        return go, why
    if commits is None:
        return 0, "%s; its commits are unreadable; fail closed" % why
    if not any(c.startswith(prefix) for c in commits):
        return 0, "%s, but it pushed no '%s' commit" % (why, prefix.strip())
    return 1, "%s and pushed a '%s' commit" % (why, prefix.strip())


def decide_jobs(event, jobs):
    if event != "workflow_run":
        return 1, "%s: not a chained run" % (event or "no event")
    if not jobs:
        return 0, "upstream jobs unreadable or empty; fail closed"
    names = [j.get("name") for j in jobs]
    if not FILTER_JOBS & set(names):
        return 1, "upstream has no gate job: %s" % ", ".join(n or "?" for n in names)
    did = [j["name"] for j in jobs if j.get("name") not in FILTER_JOBS and j.get("conclusion") == "success"]
    if did:
        return 1, "upstream did its work (%s)" % ", ".join(did)
    return 0, "upstream's gate skipped its work (%s)" % ", ".join(
        "%s=%s" % (j.get("name"), j.get("conclusion")) for j in jobs)


def _get(url, token):
    req = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json", "Authorization": "Bearer %s" % token,
        "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "agsist-upstream-did-work"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())


def read_jobs(api, repo, run_id, token):
    data = _get("%s/repos/%s/actions/runs/%s/jobs?filter=latest&per_page=100" % (api, repo, int(run_id)), token)
    return [{"name": j.get("name"), "conclusion": j.get("conclusion"),
             "started_at": j.get("started_at"), "completed_at": j.get("completed_at")} for j in data.get("jobs", [])]


def workflow_file(run):
    """'land-data.yml' from a run's path ('.github/workflows/land-data.yml' or '...yml@refs/heads/main')."""
    return ((run or {}).get("path") or "").split("@")[0].rsplit("/", 1)[-1]


def _ts(text):
    return datetime.datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)


def work_window(jobs):
    """(start, end) as ISO strings: from the first working job's start to the last one's end plus the slack, or None."""
    work = [j for j in jobs or [] if j.get("name") not in FILTER_JOBS and j.get("started_at") and j.get("completed_at")]
    if not work:
        return None
    start = min(_ts(j["started_at"]) for j in work)
    end = max(_ts(j["completed_at"]) for j in work) + datetime.timedelta(seconds=COMMIT_SLACK_SECONDS)
    fmt = "%Y-%m-%dT%H:%M:%SZ"
    return start.strftime(fmt), end.strftime(fmt)


def commits_url(api, repo, branch, window):
    return "%s/repos/%s/commits?sha=%s&since=%s&until=%s&per_page=100" % (
        api, repo, urllib.parse.quote(branch, safe=""), window[0], window[1])


def commit_subjects(answer):
    """First line of each commit message in a commits API answer."""
    return [((c.get("commit") or {}).get("message") or "").split("\n")[0] for c in answer or []]


def read_commits(api, repo, run, jobs, token):
    """Subjects of the commits on the run's branch while its working jobs ran; None when unreadable."""
    window = work_window(jobs)
    branch = (run or {}).get("head_branch")
    if not window or not branch:
        return None
    return commit_subjects(_get(commits_url(api, repo, branch, window), token))


def selftest():
    fails = []

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            fails.append(what)
    J = lambda *p: [{"name": n, "conclusion": c} for n, c in p]
    check(decide("schedule", None)[0] == 1, "a scheduled run always goes")
    check(decide("workflow_dispatch", None)[0] == 1, "a run by hand always goes")
    check(decide("workflow_run", J(("gate", "success"), ("build", "skipped")))[0] == 0,
          "the upstream's gate skipped it: no go (the every-15-minutes case)")
    check(decide("workflow_run", J(("gate", "success"), ("build", "success")))[0] == 1,
          "the upstream did its work: go")
    check(decide("workflow_run", J(("gate", "success"), ("probe", "skipped"), ("models", "success")))[0] == 1,
          "one working job of several did its work: go")
    check(decide("workflow_run", J(("gate", "success"), ("build", "failure")))[0] == 0,
          "the upstream's work failed: no go")
    check(decide("workflow_run", J(("fetch", "success")))[0] == 1, "an ungated upstream: go, as before")
    check(decide("workflow_run", J(("upstream", "success"), ("build", "skipped")))[0] == 0,
          "an upstream that was itself filtered out did nothing: no go")
    check(decide("workflow_run", J(("upstream", "success"), ("build", "success")))[0] == 1,
          "an upstream that passed its own filter and built: go")
    check(decide("workflow_run", None)[0] == 0, "jobs unreadable: fail closed")
    check(decide("workflow_run", [])[0] == 0, "no jobs listed: fail closed")
    LD = J(("gate", "success"), ("build", "success"))
    check(decide("workflow_run", LD, "land-data.yml", ["Update grain bids", "Update land data 2026-12-09T22:22:58Z [skip ci]"])[0] == 1,
          "land-data built and pushed its data commit: go")
    check(decide("workflow_run", LD, "land-data.yml", ["Update grain bids"])[0] == 0,
          "land-data built but pushed nothing (No change.): no go")
    check(decide("workflow_run", LD, "land-data.yml", [])[0] == 0, "land-data, no commits in its window: no go")
    check(decide("workflow_run", LD, "land-data.yml", None)[0] == 0, "land-data, commits unreadable: fail closed")
    check(decide("workflow_run", J(("gate", "success"), ("build", "skipped")), "land-data.yml", ["Update land data x"])[0] == 0,
          "land-data skipped by its gate: no go, whatever else was pushed")
    check(decide("workflow_run", J(("build", "success")), "farm-credit.yml", [])[0] == 1, "an upstream with no commit rule: unchanged")
    check(decide("workflow_dispatch", None, "land-data.yml", None)[0] == 1, "a run by hand still goes")
    check(workflow_file({"path": ".github/workflows/land-data.yml@refs/heads/main"}) == "land-data.yml"
          and workflow_file({"path": ".github/workflows/land-data.yml"}) == "land-data.yml" and workflow_file({}) == "", "the workflow file from a run path")
    print("\n%d failed" % len(fails) if fails else "\nall did_work checks passed")
    return 1 if fails else 0


def main(argv):
    if argv[:1] in (["-h"], ["--help"]):
        print(__doc__)
        return 0
    if argv[:1] == ["--selftest"]:
        return selftest()
    if argv:
        print("did_work.py: unknown argument %s" % argv[0], file=sys.stderr)
        return 2
    e = os.environ
    event = e.get("EVENT", "")
    jobs = run = commits = None
    upstream_file = ""
    if event == "workflow_run":
        api, repo, token = e.get("API") or "https://api.github.com", e["REPO"], e.get("GH_TOKEN", "")
        try:
            jobs = read_jobs(api, repo, e["RUN_ID"], token)
        except Exception as x:
            print("::warning::could not list the jobs of %s run %s (%s); not going" % (e.get("UPSTREAM"), e.get("RUN_ID"), x))
        # the event payload names the workflow file and branch (the run's own name is its run-name, not the workflow's)
        run = {"path": e.get("UPSTREAM_PATH", ""), "head_branch": e.get("UPSTREAM_BRANCH", "")}
        upstream_file = workflow_file(run)
        if upstream_file in COMMIT_SUBJECTS and jobs:
            try:
                commits = read_commits(api, repo, run, jobs, token)
            except Exception as x:
                print("::warning::could not read the commits of %s run %s (%s); not going" % (e.get("UPSTREAM"), e.get("RUN_ID"), x))
    go, why = decide(event, jobs, upstream_file, commits)
    print("go=%d (%s: %s)" % (go, e.get("UPSTREAM") or "-", why), file=sys.stderr)
    out = e.get("GITHUB_OUTPUT")
    text = "go=%d\n" % go
    if out:
        with open(out, "a") as f:
            f.write(text)
    else:
        sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
