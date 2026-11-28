#!/usr/bin/env python3
"""Slice the golden test fixture out of the real Rebrickable dumps (D-14).

Standard library only. Run it from the repository root, with the dumps folder
given as an argument and never from inside it:

    python3 -I server/pipeline/tests/fixtures/slice_fixtures.py \
        --dumps dumps --out server/pipeline/tests/fixtures/csv \
        --facts server/pipeline/tests/fixtures/fixture_facts.json

It writes only inside --out and to the --facts file.

What it writes
--------------
* The slice: sets, inventories, inventory_parts, inventory_minifigs,
  inventory_sets, parts and elements, cut down to the transitive closure of the
  chosen sets, plus DATA_VERSION. Header lines are copied verbatim and rows keep
  dump order, so two runs on the same dumps give identical files.
* colors.csv and part_categories.csv are never written here. They stay full real
  files, owned by the colour-family and category work.
* The facts file: for every set of the slice, the totals of an expansion done
  here in Python, independent of the Rust pipeline. The Rust tests compare the
  pipeline output with these numbers. It also records which inventory rules the
  slice covers (`rulesCovered`); the script exits 1 if any rule is not covered.

Inventory rules (the same ones the pipeline implements)
-------------------------------------------------------
* A set's inventory is its highest version, compared as a number.
* Expansion adds the inventory's own rows, then recurses into minifigs and
  sub-sets, multiplying quantities down the nesting.
* Spare rows are kept apart from non-spare rows. Both are merged by
  (part_num, color_id).
* Spare rows found inside minifigs or sub-sets are folded into the parent's
  spares (multiplied) with --subset-spares fold, or dropped with drop.
* A set is listed when it has at least 1 non-spare part after expansion (D-05).
"""

import argparse
import csv
import json
import os
import sys

DEFAULT_SETS = "4535-1,9788325348397-1,65415-1,022-2,1403-1"
CSV_NAMES = [
    "sets",
    "inventories",
    "inventory_parts",
    "inventory_minifigs",
    "inventory_sets",
    "parts",
    "elements",
]
FINISH_WORDS = [
    "chrome",
    "pearl",
    "metallic",
    "metal",
    "speckle",
    "glitter",
    "glow",
    "flat silver",
    "copper",
]
RULES = [
    "multiple-versions",
    "version-text-trap",
    "minifigs",
    "sub-sets",
    "all-parts-via-subsets",
    "duplicate-merge",
    "spares",
    "spare-and-nonspare-same-key",
    "multi-element-ids",
    "null-element-id",
    "transparent-colour",
    "finish-colour",
    "empty-set",
    "fig-inventory",
    "null-img-url",
]


def read_rows(path):
    """Yield (header, rows-iterator) for a CSV file."""
    f = open(path, encoding="utf-8", newline="")
    reader = csv.reader(f)
    header = next(reader)
    return header, reader, f


def load_all(path):
    header, reader, f = read_rows(path)
    with f:
        return header, list(reader)


def col(header, name, path):
    if name not in header:
        sys.exit("%s: missing column %s (found: %s)" % (path, name, ",".join(header)))
    return header.index(name)


def write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\r\n")
        w.writerow(header)
        w.writerows(rows)


class Dumps:
    def __init__(self, folder):
        self.folder = folder

    def path(self, name):
        return os.path.join(self.folder, name + ".csv")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dumps", required=True, help="folder with the real dumps")
    ap.add_argument("--out", required=True, help="folder to write the slice into")
    ap.add_argument("--facts", required=True, help="JSON file for the expected totals")
    ap.add_argument("--sets", default=DEFAULT_SETS, help="comma-separated set numbers")
    ap.add_argument(
        "--subset-spares",
        choices=["fold", "drop"],
        default="fold",
        help="what to do with spare rows inside minifigs and sub-sets",
    )
    args = ap.parse_args()
    dumps = Dumps(args.dumps)
    chosen = [s.strip() for s in args.sets.split(",") if s.strip()]

    # -- small tables ------------------------------------------------------
    inv_header, inv_rows = load_all(dumps.path("inventories"))
    i_id, i_ver, i_set = (col(inv_header, c, "inventories.csv") for c in ("id", "version", "set_num"))
    fig_header, fig_rows = load_all(dumps.path("inventory_minifigs"))
    f_inv, f_fig, f_qty = (
        col(fig_header, c, "inventory_minifigs.csv") for c in ("inventory_id", "fig_num", "quantity")
    )
    sub_header, sub_rows = load_all(dumps.path("inventory_sets"))
    s_inv, s_set, s_qty = (
        col(sub_header, c, "inventory_sets.csv") for c in ("inventory_id", "set_num", "quantity")
    )

    inventories_of = {}  # set_num -> [(version, id)]
    for r in inv_rows:
        inventories_of.setdefault(r[i_set], []).append((int(r[i_ver]), int(r[i_id])))
    figs_of = {}  # inventory id -> [(fig_num, qty)]
    for r in fig_rows:
        figs_of.setdefault(int(r[f_inv]), []).append((r[f_fig], int(r[f_qty])))
    subs_of = {}  # inventory id -> [(set_num, qty)]
    for r in sub_rows:
        subs_of.setdefault(int(r[s_inv]), []).append((r[s_set], int(r[s_qty])))

    for s in chosen:
        if s not in inventories_of:
            sys.exit("chosen set %s has no inventory in inventories.csv" % s)

    # -- closure -----------------------------------------------------------
    closure = set(chosen)
    changed = True
    while changed:
        changed = False
        for set_num in sorted(closure):
            for _, inv_id in inventories_of.get(set_num, []):
                targets = [f for f, _ in figs_of.get(inv_id, [])] + [
                    s for s, _ in subs_of.get(inv_id, [])
                ]
                for t in targets:
                    if t not in closure:
                        closure.add(t)
                        changed = True
    included_inv = {inv_id for s in closure for _, inv_id in inventories_of.get(s, [])}

    # -- the big file, one pass ---------------------------------------------
    ip_path = dumps.path("inventory_parts")
    ip_header, ip_reader, ip_file = read_rows(ip_path)
    p_inv, p_part, p_color, p_qty, p_spare, p_img = (
        col(ip_header, c, "inventory_parts.csv")
        for c in ("inventory_id", "part_num", "color_id", "quantity", "is_spare", "img_url")
    )
    kept_parts = []
    keys_with_image = set()
    with ip_file:
        for r in ip_reader:
            if r[p_img]:
                keys_with_image.add((r[p_part], int(r[p_color])))
            if int(r[p_inv]) in included_inv:
                kept_parts.append(r)

    used_keys = {(r[p_part], int(r[p_color])) for r in kept_parts}
    used_parts = {k[0] for k in used_keys}

    # -- elements and parts --------------------------------------------------
    el_header, el_rows = load_all(dumps.path("elements"))
    e_id, e_part, e_color = (
        col(el_header, c, "elements.csv") for c in ("element_id", "part_num", "color_id")
    )
    kept_elements = [r for r in el_rows if (r[e_part], int(r[e_color])) in used_keys]
    elements_per_key = {}
    for r in kept_elements:
        if r[e_id]:
            elements_per_key.setdefault((r[e_part], int(r[e_color])), set()).add(r[e_id])

    pt_header, pt_rows = load_all(dumps.path("parts"))
    pt_num = col(pt_header, "part_num", "parts.csv")
    kept_part_rows = [r for r in pt_rows if r[pt_num] in used_parts]

    set_header, set_rows = load_all(dumps.path("sets"))
    se_num = col(set_header, "set_num", "sets.csv")
    kept_set_rows = [r for r in set_rows if r[se_num] in closure]
    sets_in_csv = {r[se_num] for r in kept_set_rows}

    colors_header, colors_rows = load_all(dumps.path("colors"))
    c_id, c_name, c_trans = (col(colors_header, c, "colors.csv") for c in ("id", "name", "is_trans"))
    color_name = {int(r[c_id]): r[c_name] for r in colors_rows}
    color_trans = {int(r[c_id]): r[c_trans].lower() == "true" for r in colors_rows}

    # -- independent expansion ----------------------------------------------
    def latest(set_num):
        versions = inventories_of.get(set_num)
        if not versions:
            sys.exit("%s has no inventory" % set_num)
        return max(versions)  # (version, id), version compared as a number

    rows_of = {}  # inventory id -> kept inventory_parts rows
    for r in kept_parts:
        rows_of.setdefault(int(r[p_inv]), []).append(r)

    def expand(inv_id, mult, parts, spares, feeders, path, nested):
        if inv_id in path:
            sys.exit("inventory cycle through %d" % inv_id)
        path = path + [inv_id]
        for r in rows_of.get(inv_id, []):
            key = (r[p_part], int(r[p_color]))
            qty = int(r[p_qty]) * mult
            if r[p_spare].lower() == "true":
                if nested and args.subset_spares == "drop":
                    continue
                spares[key] = spares.get(key, 0) + qty
            else:
                parts[key] = parts.get(key, 0) + qty
                feeders[key] = feeders.get(key, 0) + 1
        for fig, q in figs_of.get(inv_id, []):
            expand(latest(fig)[1], mult * q, parts, spares, feeders, path, True)
        for sub, q in subs_of.get(inv_id, []):
            expand(latest(sub)[1], mult * q, parts, spares, feeders, path, True)

    facts_sets = {}
    all_expansions = {}
    for set_num in sorted(sets_in_csv):
        version, inv_id = latest(set_num)
        parts, spares, feeders = {}, {}, {}
        expand(inv_id, 1, parts, spares, feeders, [], False)
        own = sum(
            int(r[p_qty]) for r in rows_of.get(inv_id, []) if r[p_spare].lower() != "true"
        )
        facts_sets[set_num] = {
            "latestVersion": version,
            "latestInventoryId": inv_id,
            "versions": sorted(v for v, _ in inventories_of[set_num]),
            "ownNonSpareTotal": own,
            "nonSpareTotal": sum(parts.values()),
            "spareTotal": sum(spares.values()),
            "distinctParts": len(parts),
            "distinctSpares": len(spares),
            "listed": sum(parts.values()) >= 1,
        }
        all_expansions[set_num] = (parts, spares, feeders)

    # -- rules ---------------------------------------------------------------
    rules = {name: False for name in RULES}
    for s in chosen:
        versions = inventories_of[s]
        if len(versions) >= 2:
            top_version = max(versions)
            top_id = max(i for _, i in versions)
            if top_version[1] != top_id:
                rules["multiple-versions"] = True
        numbers = {v for v, _ in versions}
        if 9 in numbers and any(v >= 10 for v in numbers):
            rules["version-text-trap"] = True
    rules["minifigs"] = any(figs_of.get(i) for i in included_inv)
    rules["sub-sets"] = any(subs_of.get(i) for i in included_inv)
    rules["fig-inventory"] = any(s.startswith("fig-") for s in closure)
    for set_num, facts in facts_sets.items():
        parts, spares, feeders = all_expansions[set_num]
        if facts["ownNonSpareTotal"] == 0 and facts["nonSpareTotal"] > 0:
            rules["all-parts-via-subsets"] = True
        if any(n >= 2 for n in feeders.values()):
            rules["duplicate-merge"] = True
        if spares:
            rules["spares"] = True
        if set(parts) & set(spares):
            rules["spare-and-nonspare-same-key"] = True
        if facts["nonSpareTotal"] == 0:
            rules["empty-set"] = True
    rules["multi-element-ids"] = any(len(v) >= 2 for v in elements_per_key.values())
    rules["null-element-id"] = any(k not in elements_per_key for k in used_keys)
    rules["transparent-colour"] = any(color_trans.get(c, False) for _, c in used_keys)
    rules["finish-colour"] = any(
        not color_trans.get(c, False)
        and any(w in color_name.get(c, "").lower() for w in FINISH_WORDS)
        for _, c in used_keys
    )
    rules["null-img-url"] = any(k not in keys_with_image for k in used_keys)

    uncovered = [name for name, ok in rules.items() if not ok]

    # -- write ---------------------------------------------------------------
    os.makedirs(args.out, exist_ok=True)
    write_csv(os.path.join(args.out, "sets.csv"), set_header, kept_set_rows)
    write_csv(
        os.path.join(args.out, "inventories.csv"),
        inv_header,
        [r for r in inv_rows if int(r[i_id]) in included_inv],
    )
    write_csv(os.path.join(args.out, "inventory_parts.csv"), ip_header, kept_parts)
    write_csv(
        os.path.join(args.out, "inventory_minifigs.csv"),
        fig_header,
        [r for r in fig_rows if int(r[f_inv]) in included_inv],
    )
    write_csv(
        os.path.join(args.out, "inventory_sets.csv"),
        sub_header,
        [r for r in sub_rows if int(r[s_inv]) in included_inv],
    )
    write_csv(os.path.join(args.out, "parts.csv"), pt_header, kept_part_rows)
    write_csv(os.path.join(args.out, "elements.csv"), el_header, kept_elements)
    with open(os.path.join(args.dumps, "DATA_VERSION"), encoding="utf-8") as f:
        version_text = f.read().strip()
    with open(os.path.join(args.out, "DATA_VERSION"), "w", encoding="utf-8", newline="") as f:
        f.write(version_text + "\n")

    facts = {
        "chosenSets": chosen,
        "closure": sorted(closure),
        "dataVersion": version_text,
        "rulesCovered": rules,
        "sets": facts_sets,
        "subsetSpares": args.subset_spares,
    }
    with open(args.facts, "w", encoding="utf-8", newline="") as f:
        json.dump(facts, f, indent=2, sort_keys=True)
        f.write("\n")

    print(
        "slice: %d closure sets, %d inventories, %d inventory_parts rows, %d parts, %d elements"
        % (len(closure), len(included_inv), len(kept_parts), len(kept_part_rows), len(kept_elements))
    )
    if uncovered:
        print("rules not covered: " + ", ".join(uncovered), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
