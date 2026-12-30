#!/usr/bin/env python3
"""Offline verifier of the infra repo's Rummage wiring.

Usage: python3 -I deploy/check-infra.py [--infra DIR] [--spike-removed]

Checks that compose/rummage.yml parses with the full server stack, that every Rummage
service (web, data and sync) carries the labels, tag variable and volumes Rummage depends
on, that the VPS deploy script (scripts/deploy.sh) resolves each service's tag variable,
that the Makefile, .env.example and deploy.yml agree, and that the production sync volume
is mounted read-only into the restic runner and only its backups directory is backed up
(SYNC-10, SYNC-11). Standard library only.
Prints `infra ok` and exits 0, or prints the first failed assertion and exits 1.
"""

import json
import os
import re
import subprocess
import sys

ENVS = ("staging", "production")
IMGS = ("web", "data", "sync")
REGISTRY = "ghcr.io/cultofthedeadcrow"


class Fail(Exception):
    pass


def check(cond, msg):
    if not cond:
        raise Fail(msg)


def read(infra, rel):
    path = os.path.join(infra, rel)
    check(os.path.isfile(path), f"missing file: {rel}")
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def stack_files_from_deploy(text):
    m = re.search(r'^STACK_FILES="([^"]*)"', text, re.M)
    check(m, "scripts/deploy.sh has no STACK_FILES line")
    return m.group(1).split()


def stack_files_from_makefile(text):
    m = re.search(r"^STACK\s*:=(.*)$", text, re.M)
    check(m, "Makefile has no STACK line")
    return re.findall(r"-f\s+(\S+)", m.group(1))


def compose_config(infra, files):
    cmd = ["docker", "compose", "--project-directory", infra]
    for f in files:
        cmd += ["-f", os.path.join(infra, f)]
    cmd += ["config", "--format", "json"]
    res = subprocess.run(cmd, capture_output=True, text=True, cwd=infra)
    check(res.returncode == 0, f"docker compose config failed: {res.stderr.strip()[-400:]}")
    return json.loads(res.stdout)


def labels_of(svc):
    lab = svc.get("labels") or {}
    if isinstance(lab, list):
        lab = dict(item.split("=", 1) for item in lab)
    return lab


def check_service(cfg, env, img):
    name = f"rummage-{img}-{env}"
    svcs = cfg.get("services", {})
    check(name in svcs, f"service {name} missing from the composed stack")
    svc = svcs[name]
    check(svc.get("image") == f"{REGISTRY}/rummage-{img}:latest", f"{name}: image is {svc.get('image')}")
    check(sorted((svc.get("networks") or {}).keys()) == ["rummage"], f"{name}: must be on the rummage network only")
    lab = labels_of(svc)
    domain = "rummage-staging.infinite-sidequests.dev" if env == "staging" else "rummage.infinite-sidequests.dev"
    if img == "web":
        rule = f"Host(`{domain}`)"
    elif img == "data":
        rule = f"Host(`{domain}`) && PathPrefix(`/data/`)"
    else:
        rule = f"Host(`{domain}`) && PathPrefix(`/api/`)"
    prio = "1" if img == "web" else "100"
    port = "8080" if img == "sync" else "80"
    r = f"traefik.http.routers.{name}"
    mw = f"traefik.http.middlewares.{name}-headers.headers"
    expect = {
        "traefik.enable": "true",
        f"traefik.http.services.{name}.loadbalancer.server.port": port,
        f"{r}.rule": rule,
        f"{r}.priority": prio,
        f"{r}.entrypoints": "websecure",
        f"{r}.tls": "true",
        f"{r}.tls.certresolver": "letsencrypt",
        f"{r}.service": name,
        f"{r}.middlewares": f"{name}-headers",
        f"{mw}.customresponseheaders.X-Robots-Tag": "noindex",
        f"{mw}.contenttypenosniff": "true",
    }
    if img != "sync":
        # The JSON API needs no cross-origin isolation headers; the app and its data do.
        expect[f"{mw}.customresponseheaders.Cross-Origin-Opener-Policy"] = "same-origin"
        expect[f"{mw}.customresponseheaders.Cross-Origin-Embedder-Policy"] = "require-corp"
    for key, val in expect.items():
        check(lab.get(key) == val, f"{name}: label {key} is {lab.get(key)!r}, expected {val!r}")
    check(not any("basicauth" in k.lower() for k in lab), f"{name}: basic auth must not be used (D-03)")
    vols = svc.get("volumes") or []
    if img == "web":
        check(
            len(vols) == 1 and vols[0].get("source") == f"rummage_img_cache_{env}" and vols[0].get("target") == "/var/cache/nginx/img",
            f"{name}: the only volume must be rummage_img_cache_{env} at /var/cache/nginx/img",
        )
    elif img == "sync":
        # The database lives on one named volume per environment; nothing else is mounted.
        check(
            len(vols) == 1
            and vols[0].get("type") == "volume"
            and vols[0].get("source") == f"rummage_sync_{env}"
            and vols[0].get("target") == "/data"
            and not vols[0].get("read_only"),
            f"{name}: the only volume must be the named volume rummage_sync_{env} at /data, writable",
        )
        # SYNC-10: reachable only through the proxy, never on a host port.
        check(not svc.get("ports"), f"{name}: must publish no ports (reachable only through Traefik)")
    else:
        check(not vols, f"{name}: data service must have no volumes")


def uncommented(text):
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))


def check_sync_backup(backup_text, restic_text):
    """SYNC-11: restic reads the production sync volume read-only and backs up /backups only."""
    body = uncommented(backup_text)
    mount = re.search(r"^\s+- (rummage_sync_production):/backup-source/rummage-sync(:\S+)?\s*$", body, re.M)
    check(mount, "compose/backup.yml does not mount rummage_sync_production at /backup-source/rummage-sync")
    check(mount.group(2) == ":ro", "compose/backup.yml must mount rummage_sync_production read-only (:ro)")
    top = re.search(r"^volumes:\s*$(.*?)(?=^\S)", body + "\nend", re.M | re.S)
    check(top and re.search(r"^  rummage_sync_production:\s*$", top.group(1), re.M),
          "compose/backup.yml does not declare the volume rummage_sync_production")
    check(not re.search(r"^\s+external:", top.group(1), re.M), "compose/backup.yml: rummage_sync_production must not be external")
    paths = re.findall(r"/backup-source/rummage-sync[^\s\\'\"]*", uncommented(restic_text))
    check("/backup-source/rummage-sync/backups" in paths,
          "scripts/restic-backup.sh does not back up /backup-source/rummage-sync/backups")
    bad = [p for p in paths if p.rstrip("/") == "/backup-source/rummage-sync"]
    check(not bad, "scripts/restic-backup.sh backs up the live sync directory; only /backup-source/rummage-sync/backups may be backed up")


def check_tag_vars(infra, deploy_text):
    stack_line = re.search(r'^STACK_FILES="[^"]*"', deploy_text, re.M).group(0)
    fn = re.search(r"^find_tag_var\(\) \{.*?^\}", deploy_text, re.M | re.S)
    check(fn, "find_tag_var not found in scripts/deploy.sh")
    for env in ENVS:
        for img in IMGS:
            name = f"rummage-{img}-{env}"
            script = f"{stack_line}\n{fn.group(0)}\nfind_tag_var {name}\n"
            res = subprocess.run(["bash", "-c", script], capture_output=True, text=True, cwd=infra)
            want = f"RUMMAGE_{img.upper()}_{env.upper()}_TAG"
            check(res.stdout.strip() == want, f"find_tag_var {name} returned {res.stdout.strip()!r}, expected {want}")


def check_env_example(text):
    expected = [
        "RUMMAGE_DOMAIN=rummage.infinite-sidequests.dev",
        "RUMMAGE_STAGING_DOMAIN=rummage-staging.infinite-sidequests.dev",
    ]
    for img in IMGS:
        for env in ENVS:
            expected.append(f"RUMMAGE_{img.upper()}_{env.upper()}_IMAGE={REGISTRY}/rummage-{img}")
            expected.append(f"RUMMAGE_{img.upper()}_{env.upper()}_TAG=latest")
    lines = text.splitlines()
    for line in expected:
        check(line in lines, f".env.example is missing the line {line}")


def check_deploy_options(text):
    for env in ENVS:
        for img in IMGS:
            name = f"rummage-{img}-{env}"
            check(re.search(rf"^\s+- {re.escape(name)}\s*$", text, re.M), f".github/workflows/deploy.yml options lack {name}")


def main(argv):
    infra = os.path.expanduser("~/Coding/hetzner-deployment")
    spike_removed = False
    args = list(argv)
    while args:
        a = args.pop(0)
        if a == "--infra" and args:
            infra = os.path.expanduser(args.pop(0))
        elif a == "--spike-removed":
            spike_removed = True
        else:
            print(f"usage: check-infra.py [--infra DIR] [--spike-removed] (bad argument {a})")
            return 1
    try:
        deploy_text = read(infra, "scripts/deploy.sh")
        make_text = read(infra, "Makefile")
        files = stack_files_from_deploy(deploy_text)
        check(files == stack_files_from_makefile(make_text), "scripts/deploy.sh STACK_FILES and Makefile STACK differ")
        check("compose/rummage.yml" in files, "compose/rummage.yml is not in STACK_FILES")

        compose_text = read(infra, "compose/rummage.yml")
        check("lego" not in compose_text.lower(), "compose/rummage.yml contains the trademark")

        cfg = compose_config(infra, files)
        for env in ENVS:
            for img in IMGS:
                check_service(cfg, env, img)
        check("rummage" in (cfg.get("networks") or {}), "top-level network rummage missing")
        # Each app has its own network and names it in a traefik.docker.network label. Compose
        # prefixes network names, so the label needs the prefix; when it misses, Traefik falls
        # back to a random network. So every label must name a network that both the service
        # and Traefik are on.
        services = cfg.get("services") or {}
        traefik_nets = set((services.get("traefik", {}).get("networks") or {}).keys())
        for svc_name, svc in services.items():
            lab = labels_of(svc)
            if svc_name == "traefik" or lab.get("traefik.enable") != "true":
                continue
            net = lab.get("traefik.docker.network") or ""
            shared = {f"hetzner-deployment_{n}" for n in traefik_nets & set((svc.get("networks") or {}).keys())}
            check(net in shared, f"{svc_name}: traefik.docker.network is {net!r}, expected one of {sorted(shared)}")
        for env in ENVS:
            check(f"rummage_img_cache_{env}" in (cfg.get("volumes") or {}), f"top-level volume rummage_img_cache_{env} missing")
            check(f"rummage_sync_{env}" in (cfg.get("volumes") or {}), f"top-level volume rummage_sync_{env} missing")

        check_tag_vars(infra, deploy_text)
        env_text = read(infra, ".env.example")
        check_env_example(env_text)
        deploy_yml = read(infra, ".github/workflows/deploy.yml")
        check_deploy_options(deploy_yml)
        check_sync_backup(read(infra, "compose/backup.yml"), read(infra, "scripts/restic-backup.sh"))

        if spike_removed:
            check(not os.path.exists(os.path.join(infra, "compose/rummage-spike.yml")), "compose/rummage-spike.yml still exists")
            for rel, text in (
                ("scripts/deploy.sh", deploy_text),
                ("Makefile", make_text),
                (".env.example", env_text),
                (".github/workflows/deploy.yml", deploy_yml),
            ):
                check("rummage-spike" not in text, f"rummage-spike still appears in {rel}")
    except Fail as exc:
        print(f"check-infra: FAIL: {exc}")
        return 1
    print("infra ok")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
