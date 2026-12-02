import io
import os
import re

from docx import Document as DocxDocument
from pypdf import PdfReader

SUPPORTED = (".pdf", ".docx", ".txt", ".md", ".markdown")


def extract_pages(filename: str, data: bytes) -> list[tuple[int | None, str]]:
    """Return [(page_number_or_None, text)]. Raises ValueError with a user-facing message."""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in SUPPORTED:
        raise ValueError(f"Unsupported file type '{ext or filename}'. Use PDF, DOCX, TXT or MD.")
    if ext == ".pdf":
        if not data.startswith(b"%PDF"):
            raise ValueError("File does not look like a valid PDF")
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ValueError("Password-protected PDFs are not supported")
        pages = [(i + 1, (p.extract_text() or "").strip()) for i, p in enumerate(reader.pages)]
    elif ext == ".docx":
        if not data.startswith(b"PK"):
            raise ValueError("File does not look like a valid DOCX")
        doc = DocxDocument(io.BytesIO(data))
        parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        pages = [(None, "\n\n".join(parts))]
    else:
        pages = [(None, data.decode("utf-8", errors="replace").strip())]
    pages = [(n, t) for n, t in pages if t.strip()]
    if not pages:
        raise ValueError(
            "No extractable text found (scanned PDFs need OCR, which is not supported)"
        )
    return pages


def _tail(buf: str, overlap: int) -> str:
    t = buf[-overlap:]
    i = t.find(" ")
    return t[i + 1 :] if i != -1 else t


def chunk_pages(
    pages: list[tuple[int | None, str]], size: int = 900, overlap: int = 120
) -> list[dict]:
    """Paragraph-aware chunking with a small overlap so answers spanning a boundary stay retrievable."""
    out: list[tuple[int | None, str]] = []
    for page, text in pages:
        buf = ""
        for para in (p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()):
            while len(para) > int(size * 1.5):
                cut = para.rfind(". ", 0, size)
                cut = cut + 1 if cut > 200 else size
                piece, para = para[:cut].strip(), para[cut:].strip()
                if buf.strip():
                    out.append((page, buf.strip()))
                    buf = ""
                out.append((page, piece))
            if buf and len(buf) + len(para) + 2 > size:
                out.append((page, buf.strip()))
                buf = _tail(buf, overlap) + "\n\n"
            buf += para + "\n\n"
        if buf.strip():
            out.append((page, buf.strip()))
    return [{"page": p, "text": t} for p, t in out if t.strip()]
