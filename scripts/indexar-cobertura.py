"""Construye los índices de texto del buscador a partir de las cartillas publicadas."""
import hashlib
import json
import os
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import openpyxl
import pypdfium2 as pdfium
from PIL import Image, ImageOps
from tesserocr import PyTessBaseAPI


ROOT = Path(__file__).resolve().parent.parent
MATERIAL = ROOT / "materiales"
VERSION = 1
OCR = None
OCR_CACHE = {}


def recognize(image):
    global OCR
    if OCR is None:
        OCR = PyTessBaseAPI(path=os.environ["TESSDATA_PREFIX"], lang="spa")
    image = ImageOps.grayscale(image)
    image.thumbnail((2200, 2600))
    key = hashlib.sha256(image.tobytes()).digest()
    if key not in OCR_CACHE:
        OCR.SetImage(image)
        OCR_CACHE[key] = OCR.GetUTF8Text()
    return OCR_CACHE[key]


def clean(text):
    return "\n".join(line for part in text.splitlines()
                     if (line := " ".join(part.split())))


def extract(task):
    key, filename = task
    pages = []
    if filename.suffix == ".pdf":
        with pdfium.PdfDocument(filename) as pdf:
            for number, page in enumerate(pdf, 1):
                text = page.get_textpage().get_text_bounded()
                if not re.search(r"[^\W\d_]{3}", text) or (
                        len(text.strip()) < 60 and any(page.get_objects(filter=[pdfium.raw.FPDF_PAGEOBJ_IMAGE]))):
                    scale = min(2.2, 2200 / max(page.get_size()))
                    bitmap = page.render(scale=scale)
                    text = text + "\n" + recognize(bitmap.to_pil())
                    bitmap.close()
                pages.append([number, clean(text)])
                page.close()
    elif filename.suffix == ".xlsx":
        workbook = openpyxl.load_workbook(filename, read_only=True, data_only=True)
        try:
            for sheet in workbook.worksheets:
                lines = [" ".join(str(cell) for cell in row if cell is not None)
                         for row in sheet.values]
                pages.append([sheet.title, clean("\n".join(lines))])
        finally:
            workbook.close()
    elif filename.suffix.lower() in {".jpg", ".jpeg", ".png"}:
        with Image.open(filename) as image:
            pages.append([1, clean(recognize(ImageOps.exif_transpose(image)))])
    else:
        raise ValueError(f"Formato de cartilla no reconocido: {filename}")
    return key, [page for page in pages if page[1]]


def build(archive_root, pool, provider):
    rows = json.loads((MATERIAL / f"{provider}.json").read_text("utf8"))
    docs = [row for row in rows if row["type"] == "Cartilla" and row.get("asset")]
    output = MATERIAL / "buscador" / f"{provider}.zip"
    old = {}
    if output.exists():
        with zipfile.ZipFile(output) as archive:
            cached = json.loads(archive.read("indice.json"))
        if cached["version"] == VERSION:
            old = cached["text"]
    text, pending, entries = {}, {}, []
    for doc in docs:
        filename = (MATERIAL / "cartillas-omint" if doc.get("bundled") else archive_root / "archivos") / doc["asset"]
        key = hashlib.sha256(filename.read_bytes()).hexdigest() if doc.get("bundled") else filename.stem
        if key in old:
            text[key] = old[key]
        else:
            pending[key] = filename
        entries.append({**doc, "key": key})
    text.update(pool.map(extract, pending.items(), chunksize=2))
    if provider == "Sancor":
        numeric_plans = sorted({plan for row in rows for plan in row["plans"]
                                if plan.isdigit() and int(plan) >= 1000}, key=int)
        for doc in entries:
            if doc["plans"] == ["Desde 1000"] and numeric_plans:
                doc["plans"] = numeric_plans
    if provider == "DoctoRed":
        for doc in entries:
            pages = text[doc["key"]]
            if doc["plans"] == ["Sin plan indicado"] and pages and pages[0][0] == 1:
                codes = set(re.findall(r"\bDOCTORED\s+(500|1000|2000|3000)\b", pages[0][1], re.I))
                if len(codes) == 1:
                    doc["plans"] = list(codes)
    payload = {"version": VERSION, "docs": entries, "text": dict(sorted(text.items()))}
    output.parent.mkdir(exist_ok=True)
    temp = output.with_suffix(".tmp")
    with zipfile.ZipFile(temp, "w") as archive:
        archive.writestr(zipfile.ZipInfo("indice.json"),
                         json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
                         compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    temp.replace(output)
    print(f"{provider}: {len(docs)} cartillas, {sum(len(p) for p in text.values())} páginas u hojas.", flush=True)


if __name__ == "__main__":
    archive_root = Path(sys.argv[1])
    with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        for provider in ["Omint", "Sancor", "Premedic", "DoctoRed", "Avalian"]:
            build(archive_root, pool, provider)
