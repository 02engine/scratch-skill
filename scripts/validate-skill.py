from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
skill = root / "SKILL.md"
if not skill.exists():
    print("SKILL.md is missing", file=sys.stderr)
    raise SystemExit(1)
text = skill.read_text(encoding="utf-8")
match = re.match(r"^---\s*\n(.*?)\n---\s*\n", text, re.S)
if not match:
    print("SKILL.md frontmatter is invalid", file=sys.stderr)
    raise SystemExit(1)
frontmatter = match.group(1)
for field in ("name", "description"):
    if not re.search(rf"^{field}:\s*\S", frontmatter, re.M):
        print(f"SKILL.md frontmatter is missing {field}", file=sys.stderr)
        raise SystemExit(1)
if not re.search(r"^name:\s*scratch-skill\s*$", frontmatter, re.M):
    print("Skill name must be scratch-skill", file=sys.stderr)
    raise SystemExit(1)
print("scratch-skill structure is valid")
