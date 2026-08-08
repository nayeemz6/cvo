import re


_whitespace_re = re.compile(r"\s+")


def clean_text(text: str) -> str:
    if not text:
        return ""
    text = text.replace("\u00a0", " ")
    text = text.replace("\r\n", "\n")
    text = text.replace("\r", "\n")
    lines = []
    for line in text.split("\n"):
        line = _whitespace_re.sub(" ", line).strip()
        if line:
            lines.append(line)
    return "\n".join(lines).strip()


def strip_control_chars(text: str) -> str:
    return "".join(ch for ch in text if ch.isprintable() or ch in "\n\t")
