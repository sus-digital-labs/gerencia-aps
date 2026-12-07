"""Extend the bundled SIGTAP procedure/CBO series from monthly DATASUS archives.

Run in Docker with the repository and archives mounted from ADATA-02. Archives
are inputs only; the public repository keeps the projected relations and hashes.
"""

import hashlib
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile


DATA = Path(__file__).resolve().parents[2] / "apps/backend/local/analytics/data/sigtap.json"
ARCHIVE = re.compile(r"^TabelaUnificada_(\d{6})_v\d+\.zip$")


def next_month(month: str) -> str:
    year, number = int(month[:4]), int(month[4:])
    return f"{year + (number == 12):04d}{1 if number == 12 else number + 1:02d}"


def projected_pairs(archive: Path, month: str, codes: set[str]) -> set[tuple[str, str]]:
    with ZipFile(archive) as package:
        rows = package.read("rl_procedimento_ocupacao.txt").splitlines()
    pairs = set()
    for row in rows:
        if (len(row) != 22 or not row[:10].isdigit() or not row[10:16].isalnum()
                or row[16:22].decode("ascii") != month):
            raise ValueError(f"Invalid SIGTAP relation in {archive.name}")
        code = row[:10].decode("ascii")
        if code in codes:
            pairs.add((code, row[10:16].decode("ascii")))
    if not pairs:
        raise ValueError(f"No tracked procedures in {archive.name}")
    return pairs


def main(archives: list[str]) -> None:
    if not archives:
        raise ValueError("Pass consecutive monthly TabelaUnificada_*.zip archives")
    data = json.loads(DATA.read_text(encoding="utf-8"))
    ranges = data["procedureRanges"]
    codes = {row[0] for row in ranges}
    last = data["lastCompetence"]
    for filename in archives:
        archive = Path(filename)
        match = ARCHIVE.fullmatch(archive.name)
        month = match.group(1) if match else None
        if month != next_month(last):
            raise ValueError(f"Expected {next_month(last)} after {last}; got {archive.name}")
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        pairs = projected_pairs(archive, month, codes)
        previous = {(code, cbo): index for index, (code, cbo, _, end) in enumerate(ranges) if end == last}
        for code, cbo in sorted(pairs):
            index = previous.get((code, cbo))
            if index is None:
                ranges.append([code, cbo, month, month])
            else:
                ranges[index][3] = month
        data["archiveDigests"].append([month, archive.name, digest])
        last = month
    data["lastCompetence"] = last
    ranges.sort()
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"SIGTAP through {last}: {len(ranges)} intervals, {len(data['archiveDigests'])} source digests")


if __name__ == "__main__":
    main(sys.argv[1:])
