#!/usr/bin/env python3
"""Convert KMahjongg's assets (extracted into kde-assets/) into web/data/.

- layouts/*.layout + .desktop  -> data/layouts.json  (tile coordinates)
- tilesets/backgrounds *.svgz  -> data/{tilesets,backgrounds}/*.svg + index entries
"""
import gzip, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "kde-assets")
OUT = os.path.join(ROOT, "web", "data")


def read_desktop(path):
    vals = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"^([A-Za-z]+)=(.*)$", line.strip())
            if m:
                vals[m.group(1)] = m.group(2)
    return vals


def parse_layout(path):
    lines = open(path, encoding="utf-8").read().splitlines()
    assert lines[0].startswith("kmahjongg-layout-v1"), path
    w, h, d = 32, 16, 5
    rows = []
    for line in lines[1:]:
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^([whd])(\d+)$", line)
        if m:
            v = int(m.group(2))
            w, h, d = (v, h, d) if m.group(1) == "w" else (w, v, d) if m.group(1) == "h" else (w, h, v)
            continue
        rows.append(line)
    if len(rows) != h * d:
        raise ValueError(f"{path}: {len(rows)} rows, expected {h}*{d}")
    tiles = []
    for z in range(d):
        for y in range(h):
            for x, ch in enumerate(rows[z * h + y]):
                if ch == "1":
                    tiles.append([x, y, z])
    return {"w": w, "h": h, "d": d, "tiles": tiles}


def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)

    layouts = []
    ldir = os.path.join(SRC, "kmahjongg", "layouts")
    for name in sorted(os.listdir(ldir)):
        if not name.endswith(".desktop"):
            continue
        meta = read_desktop(os.path.join(ldir, name))
        lay = parse_layout(os.path.join(ldir, meta["FileName"]))
        if len(lay["tiles"]) % 2:
            print("skip odd layout", name, file=sys.stderr)
            continue
        lay["id"] = name[:-8]
        lay["name"] = meta.get("Name", lay["id"])
        layouts.append(lay)
    layouts.sort(key=lambda l: (l["id"] != "default", l["name"].lower()))

    index = {"tilesets": [], "backgrounds": []}
    for kind in ("tilesets", "backgrounds"):
        sdir = os.path.join(SRC, "kmahjongglib", kind)
        os.makedirs(os.path.join(OUT, kind))
        for name in sorted(os.listdir(sdir)):
            if not name.endswith(".desktop"):
                continue
            meta = read_desktop(os.path.join(sdir, name))
            entry = {"id": name[:-8], "name": meta.get("Name", name[:-8])}
            fn = meta.get("FileName")
            if fn:
                with gzip.open(os.path.join(sdir, fn)) as f:
                    data = f.read()
                with open(os.path.join(OUT, kind, entry["id"] + ".svg"), "wb") as f:
                    f.write(data)
                entry["file"] = f"data/{kind}/{entry['id']}.svg"
            if kind == "tilesets":
                off = int(meta.get("LevelOffset", 0) or 0)
                entry.update(
                    w=int(meta["TileWidth"]), h=int(meta["TileHeight"]),
                    fw=int(meta["TileFaceWidth"]), fh=int(meta["TileFaceHeight"]),
                    lvx=int(meta.get("LevelOffsetX", off)), lvy=int(meta.get("LevelOffsetY", off)),
                )
            else:
                entry["tiled"] = meta.get("Tiled", "0") == "1"
                if "Width" in meta:
                    entry["tw"], entry["th"] = int(meta["Width"]), int(meta["Height"])
                if not fn:
                    entry["color"] = "#2e5a3a"
            index[kind].append(entry)
        index[kind].sort(key=lambda e: (e["id"] != "default", e["name"].lower()))

    index["layouts"] = [{"id": l["id"], "name": l["name"], "count": len(l["tiles"])} for l in layouts]
    with open(os.path.join(OUT, "layouts.json"), "w") as f:
        json.dump({l["id"]: l for l in layouts}, f, separators=(",", ":"))
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(index, f, indent=1)

    # app icon
    with gzip.open(os.path.join(SRC, "kmahjongg.svgz")) as f:
        open(os.path.join(ROOT, "web", "icon.svg"), "wb").write(f.read())
    print(f"{len(layouts)} layouts, {len(index['tilesets'])} tilesets, {len(index['backgrounds'])} backgrounds")


if __name__ == "__main__":
    main()
