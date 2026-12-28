import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


workspace = Path(__file__).resolve().parents[1]
extension = workspace / "output" / "chrome-mv3"
release = workspace / "output" / "release"


def package_extension(tag):
    version = json.loads((workspace / "package.json").read_text(encoding="utf-8"))["version"]
    manifest = json.loads((extension / "manifest.json").read_text(encoding="utf-8"))
    if tag != f"v{version}" or manifest["version"] != version:
        raise SystemExit(f"发布标签 {tag}、项目版本 {version} 和扩展版本 {manifest['version']} 必须一致")

    notes = (workspace / "docs" / "releases" / f"{version}.md").read_text(encoding="utf-8")
    release.mkdir(exist_ok=True)
    archive = release / f"all-api-hub-{version}-chrome-mv3.zip"
    with ZipFile(archive, "w", compression=ZIP_DEFLATED) as package:
        for source in sorted(extension.rglob("*")):
            if source.is_file():
                package.write(source, source.relative_to(extension).as_posix())

    checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_bytes(f"{checksum}  {archive.name}\n".encode())
    (release / "notes.md").write_text(
        f"{notes.rstrip()}\n\n## 安装包校验\n\n`{archive.name}` 的 SHA-256 为 `{checksum}`。\n",
        encoding="utf-8",
    )
    print(archive)


if __name__ == "__main__":
    package_extension(sys.argv[1])
