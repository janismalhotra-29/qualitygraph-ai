"""Shared security, CSV sanitization, PDF pagination, and factory entity lookup utilities."""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import Machine, MaterialLot, ProductionBatch, Supplier

_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
_SAFE_STEM_RE = re.compile(r"[^A-Za-z0-9_-]+")


def sanitize_csv_cell(value: Any) -> Any:
    """Neutralize spreadsheet formula injection (CWE-1236) on string cells."""
    if not isinstance(value, str):
        return value
    if value and value[0] in _CSV_FORMULA_PREFIXES:
        return "'" + value
    return value


def sanitize_file_stem(stem: str | None, prefix: str = "insp") -> str:
    """Return a safe single-segment filename stem with no path traversal characters."""
    if not stem:
        return f"{prefix}_{uuid.uuid4().hex[:10]}"
    base = Path(stem).name
    cleaned = _SAFE_STEM_RE.sub("_", base).strip("_")
    return cleaned[:64] if cleaned else f"{prefix}_{uuid.uuid4().hex[:10]}"


def load_factory_entities(
    db: Session, factory_id: str
) -> tuple[
    dict[str, ProductionBatch],
    dict[str, MaterialLot],
    dict[str, Supplier],
    dict[str, Machine],
]:
    """Load factory batches, material lots, suppliers, and machines keyed by ID."""
    batches = {b.id: b for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()}
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}
    return batches, lots, suppliers, machines


class PdfLineWriter:
    """Paginated PyMuPDF line writer with automatic word-wrapping."""

    def __init__(self, doc: Any, page_width: float = 595.0, page_height: float = 842.0) -> None:
        self.doc = doc
        self.page_width = page_width
        self.page_height = page_height
        self.page = doc.new_page(width=page_width, height=page_height)
        self.y = 48.0

    def add_line(
        self,
        text: str,
        size: float = 10.0,
        bold: bool = False,
        color: tuple[float, float, float] = (0.16, 0.2, 0.23),
        spacing: float = 4.0,
    ) -> None:
        font = "helv" if not bold else "hebo"
        max_chars = max(40, int(92 * (10.0 / max(size, 6.0))))
        words = (text or "").split(" ")
        lines: list[str] = []
        current = ""
        for word in words:
            if len(current) + len(word) + 1 <= max_chars:
                current = f"{current} {word}".strip()
            else:
                if current:
                    lines.append(current)
                current = word
        if current or not lines:
            lines.append(current)

        for line in lines:
            if self.y > self.page_height - 52:
                self.page = self.doc.new_page(width=self.page_width, height=self.page_height)
                self.y = 48.0
            self.page.insert_text((44, self.y), line, fontsize=size, fontname=font, color=color)
            self.y += size + spacing
