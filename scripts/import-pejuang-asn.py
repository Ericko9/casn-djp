#!/usr/bin/env python3
"""
Extract verified SKD questions & summary materials from Pejuang ASN ZIP archives
into clean JSON files under data/pejuang_asn/.

Sources (read directly from ZIP, never copied into git):
  1. Paket Materi + Soal + Pembahasan SKD CPNS by PejuangAsn-20261228T232356Z-1-001.zip
  2. Rangkuman Materi Lengkap TIU TWK TKP-20261228T232402Z-1-001.zip
"""

import hashlib
import html
import json
import os
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT_DIR, "data", "pejuang_asn")

ZIP1 = "/home/ericko/Documents/casn/Paket Materi + Soal + Pembahasan SKD CPNS by PejuangAsn-20261228T232356Z-1-001.zip"
ZIP2 = "/home/ericko/Documents/casn/Rangkuman Materi Lengkap TIU TWK TKP-20261228T232402Z-1-001.zip"
PREFIX = "Paket Materi + Soal + Pembahasan SKD CPNS by PejuangAsn/1.- Soal + Pembahasan SKD CPNS/"

MAX_PER_TOPIC = {
    "TWK": {
        "Nasionalisme": 120,
        "Integritas": 120,
        "Bela Negara": 120,
        "Empat Konsensus Kebangsaan": 120,
        "Bahasa Indonesia": 120,
        "Rekap FR Kedinasan 2026": 50,
    },
    "TIU": {
        "Deret Angka (Bentuk Tabel)": 120,
        "Optimasi Biaya": 110,
        "Kecukupan Data": 110,
        "Penalaran Induktif (Argumen)": 110,
        "Silogisme": 110,
        "Perbandingan Kuantitatif": 110,
        "Penalaran Analitis & Tabel": 110,
        "Hitung Cepat — Kesetaraan Bilangan": 80,
    },
    "TKP": {
        "Anti Radikalisme": 110,
        "Jejaring Kerja": 110,
        "Pelayanan Publik": 110,
        "Profesionalisme": 110,
        "Sosial Budaya": 110,
        "Teknologi Informasi & Komunikasi": 110,
    },
}

MAX_FILE_BYTES = 1_900_000  # stay safely under 2.0 MB (Vercel limit 4.5 MB)

PUA_RE = re.compile(r"[\ue000-\uf8ff\u200b\u200c\u200d\ufeff]")
HEADER_LINE_RES = [
    re.compile(r"^\s*BY\s*:\s*Pejuang\s*ASN\s*$", re.I),
    re.compile(r"^\s*PEJUANG\s*ASN\s*$", re.I),
    re.compile(r"^\s*@PejuangAsn\s*$", re.I),
    re.compile(r"^\s*Halaman\s+\d+(?:\s+dari\s+\d+)?\s*$", re.I),
    re.compile(r"^\s*(?:TWK|TIU|TKP)\s*[–—-]\s*(?:SKD\s*CPNS|DERET\s*ANGKA|HITUNG\s*CEPAT|OPTIMASI\s*BIAYA|ANALITIS\s*DAN\s*TABEL|KECUKUPAN\s*DATA|SILOGISME).*$", re.I),
    re.compile(r"^\s*(?:NASIONALISME|INTEGRITAS|BELA\s+NEGARA|PILAR\s+NEGARA|BAHASA\s+INDONESIA|ANALITIS\s+DAN\s+TABEL|SILOGISME|PERBANDINGAN\s+KUANTITATIF|KECUKUPAN\s+DATA|HITUNG\s+CEPAT|KESETARAAN\s+BILANGAN|OPTIMASI\s+BIAYA|ANTI\s+RADIKALISME|JEJARING\s+KERJA|PELAYANAN\s+PUBLIK|PROFESIO?A?NALISME|SOSIAL\s+BUDAYA|TEKNOLOGI\s+INFORMASI\s+DAN\s+KOMUNIKASI)\s*$", re.I),
    re.compile(r"^\s*(?:TWK\s*[-–]\s*[A-Z ]+|TIU\s*[-–]\s*[A-Z ]+|Empat\s+Konsensus\s+Kebangsaan\s*[–-]\s*Paket\s*\d+|Bela\s+Negara|Paket\s*\d+|PAKET\s*(?:LATIHAN\s*)?\d+.*)\s*$", re.I),
    re.compile(r"^\s*Penalaran\s+Argumen\s*[–-]\s*TIU\s*SKD\s*CPNS\s*$", re.I),
    re.compile(r"^\s*LATIHAN\s+TIU\s+SKD\s*[–-].*$", re.I),
    re.compile(r"^\s*SOAL\s+LATIHAN\s+TIU\s+SKD\s*[–-].*$", re.I),
    re.compile(r"^\s*PENALARAN\s+INDUKTIF\s*$", re.I),
    re.compile(r"^\s*Pilihlah\s+satu\s+jawaban\s+yang\s+paling\s+tepat!?\s*$", re.I),
    re.compile(r"^\s*BAGIAN\s+(?:I|II|III|A|B|C)\s*[:–-].*$", re.I),
    re.compile(r"^\s*Kerjakan\s+dengan\s+teliti\..*$", re.I),
    re.compile(r"^\s*TWK\s+Bahasa\s+Indonesia.*$", re.I),
    re.compile(r"^\s*-\s*SELAMAT\s+MENGERJAKAN\s*-\s*$", re.I),
    re.compile(r"^\s*jdih\.menpan\.go\.id\s*$", re.I),
]

INLINE_FOOTER_RE = re.compile(
    r"\s+(?:TIU|TWK|TKP)\s*[–—-]\s*(?:SKD\s*CPNS|DERET\s*ANGKA|HITUNG\s*CEPAT|OPTIMASI\s*BIAYA).*$",
    re.I,
)
INLINE_HALAMAN_RE = re.compile(r"\s+Halaman\s+\d+(?:\s+dari\s+\d+)?\s*$", re.I)
LETTER_REF_RE = re.compile(
    r"(?i)(\bopsi\s+[a-e]\b|\bpilihan\s+[a-e]\b|\ba\s+dan\s+b\b|\bb\s+dan\s+c\b|"
    r"\bsemua\s+jawaban\b|\bkeduanya\s+benar\b|\bdi\s+atas\s+benar\b|"
    r"\btidak\s+ada\s+jawaban\b|\bpernyataan\s*\(1\)\s+saja\s+cukup\b|"
    r"\b[a-e]\s*\(\s*skor|\(\s*[a-e]\s*\)\s+[^\n]{0,160}?\bpoin\s+[1-5]\b|"
    r"(?:^|\n)\s*[a-e]\.\s+|\bo\s+[a-e]\s*\(|\bjawaban(?:\s+(?:tepat|benar|akhir))?\s*[:=]\s*[a-e]\b)",
    re.M,
)


def pdf_text(zf, path, layout=False, first=None, last=None):
    cmd = ["pdftotext"]
    if layout:
        cmd.append("-layout")
    if first is not None:
        cmd += ["-f", str(first)]
    if last is not None:
        cmd += ["-l", str(last)]
    cmd += ["-", "-"]
    p = subprocess.run(cmd, input=zf.read(path), capture_output=True)
    return p.stdout.decode("utf-8", errors="replace")


def pdf_bbox_xml(zf, path, first=None, last=None):
    cmd = ["pdftotext", "-bbox-layout"]
    if first is not None:
        cmd += ["-f", str(first)]
    if last is not None:
        cmd += ["-l", str(last)]
    cmd += ["-", "-"]
    p = subprocess.run(cmd, input=zf.read(path), capture_output=True)
    return p.stdout.decode("utf-8", errors="replace")


def pdf_pages_count(zf, path):
    p = subprocess.run(["pdfinfo", "-"], input=zf.read(path), capture_output=True)
    m = re.search(r"Pages:\s*(\d+)", p.stdout.decode("utf-8", errors="replace"))
    return int(m.group(1)) if m else 0


def clean_pua(s):
    s = s.replace("\xa0", " ").replace("\r\n", "\n").replace("\r", "\n")
    s = PUA_RE.sub("", s)
    return s


def is_header_line(line):
    st = line.strip()
    if not st:
        return False
    for rx in HEADER_LINE_RES:
        if rx.match(st):
            return True
    return False


def strip_boilerplate_lines(text):
    text = clean_pua(text)
    # Remove form feed markers by converting to newline
    text = text.replace("\x0c", "\n")
    out = []
    for raw in text.splitlines():
        line = INLINE_HALAMAN_RE.sub("", raw)
        line = INLINE_FOOTER_RE.sub("", line)
        # Drop pure decorative footer repeated
        if re.match(r"^\s*BY\s*:\s*Pejuang\s*ASN", line, re.I):
            continue
        if is_header_line(line):
            continue
        # Remove trailing "TIU – SKD CPNS" or "Halaman X"
        line = re.sub(r"\s{2,}(?:TWK|TIU|TKP)\s*[–—-]\s*SKD\s*CPNS.*$", "", line, flags=re.I)
        line = re.sub(r"\s{2,}Halaman\s+\d+.*$", "", line, flags=re.I)
        out.append(line.rstrip())
    return "\n".join(out)


def unwrap_paragraph(text):
    """Join soft PDF line wraps while preserving meaningful line breaks."""
    lines = [l.strip() for l in text.splitlines()]
    out = []
    for l in lines:
        if not l:
            if out and out[-1] != "":
                out.append("")
            continue
        is_special = bool(
            re.match(r"^([•·▪◦\-–]|\(\d+\)|\d+[.)]|[A-Ea-e][.)]|o\s+[A-E]\s*\(|[PQR]\s*=|Premis\s*\d|Kesimpulan|Simpulan|Pembahasan|Analisis|Baris\s*\d|Pola\s*:|Cari\s*:|Cek\s*:|Hitung\s*:|Jawaban\s*:|Jenis soal\s*:|Argumen|Keterangan|Bobot Nilai|Catatan\s*:)", l, re.I)
        )
        if not out or out[-1] == "" or is_special:
            out.append(l)
        else:
            prev = out[-1]
            # Keep break if previous line ended with colon or a math equation line
            if prev.endswith(":") or re.match(r"^[PQR]\s*=", prev):
                out.append(l)
            else:
                out[-1] = prev + " " + l
    # Collapse duplicate blank lines
    res = []
    for l in out:
        if l == "" and (not res or res[-1] == ""):
            continue
        res.append(l)
    return "\n".join(res).strip()


def norm_key(s):
    return re.sub(r"[^a-z0-9]+", "", str(s or "").lower())


def is_clean_text(s):
    if not s:
        return False
    if PUA_RE.search(s):
        return False
    if re.search(r"(?i)(BY\s*:\s*Pejuang|Halaman\s+\d+)", s):
        return False
    return True


def has_dangling_math(s):
    return bool(re.search(r"(?i)([×÷]\s*adalah|dari\s+adalah|hasil\s+dari\s*\.{2,}|mendekati\s+dari\s*\.\.\.)", s))


def has_missing_visual_ref(stem, has_svg):
    if has_svg:
        return False
    return bool(re.search(r"(?i)\b(perhatikan\s+gambar|gambar\s+di\s+bawah|gambar\s+di\s+atas|gambar\s+berikut|diagram\s+di\s+bawah|diagram\s+di\s+atas|grafik\s+di\s+bawah|grafik\s+di\s+atas|ilustrasi\s+berikut)\b", stem))


def detect_fixed_options(topic, options, explanation):
    if topic == "Kecukupan Data":
        return True
    combined = " ".join(options) + "\n" + (explanation or "")
    return bool(LETTER_REF_RE.search(combined))


def infer_difficulty(cat, topic, stem):
    if topic in ("Optimasi Biaya", "Kecukupan Data", "Deret Angka (Bentuk Tabel)", "Penalaran Induktif (Argumen)", "Rekap FR Kedinasan 2026"):
        return "hots"
    if cat == "TWK" and len(stem) >= 240:
        return "hots"
    if cat == "TKP" and len(stem) >= 260:
        return "hots"
    if topic in ("Perbandingan Kuantitatif", "Penalaran Analitis & Tabel"):
        return "hots"
    return "menengah"


def render_svg_table(rows, header_rows=0, highlight_cells=None, title=None):
    """Render a clean responsive SVG table matching app theme colors."""
    if not rows or not rows[0]:
        return None
    ncols = max(len(r) for r in rows)
    nrows = len(rows)
    # Normalize row lengths
    norm_rows = [list(r) + [""] * (ncols - len(r)) for r in rows]

    # Estimate column widths from content length
    col_w = []
    for c in range(ncols):
        max_len = max(len(str(norm_rows[r][c])) for r in range(nrows))
        w = max(52 if ncols >= 5 else 58, min(195, max_len * 8.5 + 24))
        col_w.append(w)
    row_h = 36
    pad_x = 8
    pad_y = 26 if title else 8
    total_w = sum(col_w) + pad_x * 2
    total_h = nrows * row_h + pad_y + 8
    max_css_w = min(total_w, 580 if ncols >= 4 else 460)

    parts = [
        f'<svg viewBox="0 0 {total_w:.0f} {total_h:.0f}" xmlns="http://www.w3.org/2000/svg" '
        f'style="max-width:{max_css_w:.0f}px;width:100%;height:auto;font-family:\'Plus Jakarta Sans\',sans-serif;">'
    ]
    if title:
        parts.append(
            f'<text x="{total_w/2:.1f}" y="17" text-anchor="middle" font-size="12" '
            f'font-weight="700" fill="#19446e">{html.escape(title)}</text>'
        )

    hi = highlight_cells or set()
    for r_idx, row in enumerate(norm_rows):
        y = pad_y + r_idx * row_h
        is_hdr = r_idx < header_rows
        x = pad_x
        for c_idx, val in enumerate(row):
            w = col_w[c_idx]
            sval = str(val).strip()
            is_missing = (r_idx, c_idx) in hi or (not is_hdr and sval in ("", "?", "…", "..."))
            if is_hdr:
                fill, stroke, tfill, fw = "#19446e", "#0f2942", "#ffffff", "700"
            elif is_missing:
                fill, stroke, tfill, fw = "#fef3c7", "#d97706", "#b45309", "800"
                if sval == "":
                    sval = "?"
            else:
                fill = "#f8fafc" if r_idx % 2 == 0 else "#f1f5f9"
                stroke, tfill, fw = "#cbd5e1", "#0f2238", "700" if re.match(r"^[−\-+]?\d[\d.,]*$", sval) else "600"
            parts.append(
                f'<rect x="{x}" y="{y}" width="{w}" height="{row_h}" '
                f'fill="{fill}" stroke="{stroke}" stroke-width="1.4" rx="2"/>'
            )
            fs = 12 if len(sval) <= 14 else 11
            parts.append(
                f'<text x="{x + w/2:.1f}" y="{y + row_h/2 + 4.5:.1f}" text-anchor="middle" '
                f'font-size="{fs}" font-weight="{fw}" fill="{tfill}">{html.escape(sval)}</text>'
            )
            x += w
    parts.append("</svg>")
    return "".join(parts)


# =====================================================================
# GENERIC SINGLE-COLUMN QUESTION & OPTION PARSERS
# =====================================================================

def split_numbered_blocks(text, pattern=r"(?m)^\s*(\d{1,3})\.\s+"):
    """Split text into [(num, block_text), ...] using numbered marker at line start."""
    matches = list(re.finditer(pattern, text))
    blocks = []
    for i, m in enumerate(matches):
        num = int(m.group(1))
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        blocks.append((num, text[start:end].strip()))
    return blocks


def parse_stem_and_options(block):
    """Parse stem + exactly 5 options A..E (or a..e) from a single question block."""
    # Find option markers A. .. E. at line starts (or indented)
    opt_matches = list(re.finditer(r"(?m)^[ \t]*([A-Ea-e])[.)][ \t]+", block))
    # Look for a clean ascending sequence a,b,c,d,e (prefer the LAST valid sequence in case stem mentions a.)
    seq = None
    for i in range(len(opt_matches) - 4):
        letters = [opt_matches[i + k].group(1).upper() for k in range(5)]
        if letters == ["A", "B", "C", "D", "E"]:
            seq = opt_matches[i : i + 5]
    if seq is None:
        return None
    stem = block[: seq[0].start()].strip()
    options = []
    for k in range(5):
        s_pos = seq[k].end()
        e_pos = seq[k + 1].start() if k < 4 else len(block)
        opt_raw = block[s_pos:e_pos].strip()
        opt_clean = unwrap_paragraph(opt_raw)
        opt_clean = re.sub(r"\s+", " ", opt_clean).strip()
        if not opt_clean:
            return None
        options.append(opt_clean)
    stem_clean = unwrap_paragraph(stem)
    if len(stem_clean) < 12:
        return None
    return stem_clean, options


def extract_answer_keys_from_table(text):
    """Extract {num: ans_idx} from summary key blocks like '1. D 2. B' or '1\nD'."""
    keys = {}
    # Pattern 1: "1. D", "12. E"
    for m in re.finditer(r"(?<!\d)(\d{1,3})\.\s*([A-E])(?=\s|$|,|;)", text):
        keys[int(m.group(1))] = "ABCDE".index(m.group(2))
    # Pattern 2: vertical/grid pairs (only if line has standalone numbers and next has standalone letters)
    if len(keys) < 5:
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        for i in range(len(lines) - 1):
            nums = re.findall(r"\b(\d{1,3})\b", lines[i])
            lets = re.findall(r"\b([A-E])\b", lines[i + 1])
            if nums and len(nums) == len(lets) and len(lines[i].split()) == len(nums) and len(lines[i + 1].split()) == len(lets):
                for n, lt in zip(nums, lets):
                    keys[int(n)] = "ABCDE".index(lt)
    return keys


def parse_pembahasan_map(pemb_text):
    """Parse {num: (ans_idx_or_None, explanation_text)} from PEMBAHASAN section."""
    pemb_text = strip_boilerplate_lines(pemb_text)
    # Remove leading Ringkasan kunci / Kunci Jawaban section if followed by numbered explanations
    m_detail = re.search(r"(?im)^\s*(?:PEMBAHASAN\s*[:\n]|1\.\s+Jawaban)", pemb_text)
    detail_text = pemb_text
    table_keys = {}
    if m_detail:
        pre = pemb_text[: m_detail.start()]
        if re.search(r"(?i)(kunci|ringkasan)", pre):
            table_keys = extract_answer_keys_from_table(pre)
            detail_text = pemb_text[m_detail.start() :]
    else:
        table_keys = extract_answer_keys_from_table(pemb_text[:1500])

    # Try splitting by "PEMBAHASAN SOAL N" first
    blocks = []
    if re.search(r"(?im)^\s*PEMBAHASAN\s+SOAL\s+\d+", detail_text):
        blocks = split_numbered_blocks(detail_text, r"(?im)^\s*PEMBAHASAN\s+SOAL\s+(\d{1,3})\b[:.\s]*")
    else:
        # Careful: avoid splitting on "1. ... 2. ..." lists inside explanation; match "N. Jawaban" or top-level "N."
        ans_starts = list(re.finditer(r"(?im)^\s*(\d{1,3})\.\s*(?=Jawaban|Indikator|Argumen|Pola|Opsi)", detail_text))
        if len(ans_starts) >= 3:
            for i, m in enumerate(ans_starts):
                num = int(m.group(1))
                start = m.end()
                end = ans_starts[i + 1].start() if i + 1 < len(ans_starts) else len(detail_text)
                blocks.append((num, detail_text[start:end].strip()))
        else:
            blocks = split_numbered_blocks(detail_text)

    out = {}
    for num, blk in blocks:
        ans = None
        m_ans = re.search(r"(?i)(?:Jawaban(?:\s+(?:Tepat|Akhir|Benar))?)\s*[:=]\s*([A-E])(?:\b|\.)", blk)
        if not m_ans:
            m_ans = re.search(r"(?im)^\s*o\s+([A-E])\s*\(\s*SANGAT\s+TEPAT\s*\)", blk)
        if not m_ans:
            m_ans = re.search(r"(?im)^\s*•?\s*Jawaban\s*Akhir\s*[:=]\s*([A-E])\b", blk)
        if m_ans:
            ans = "ABCDE".index(m_ans.group(1).upper())
        elif num in table_keys:
            ans = table_keys[num]
        exp_clean = unwrap_paragraph(blk)
        out[num] = (ans, exp_clean)
    return out, table_keys


def parse_standard_pdf(zf, rel_path, category, topic, ref_label, layout=False):
    full = PREFIX + rel_path
    raw = pdf_text(zf, full, layout=layout)
    cleaned = strip_boilerplate_lines(raw)

    # Split question vs pembahasan section
    # Prefer the first major standalone PEMBAHASAN / KUNCI JAWABAN heading AFTER at least 15% of doc
    min_pos = int(len(cleaned) * 0.15)
    split_m = re.search(
        r"(?im)^\s*(?:PEMBAHASAN(?:\s+PAKET\s+\d+|\s+PERBANDINGAN\s+KUANTITATIF|\s+SOAL\s+\d+|\s*:)?|KUNCI\s+JAWABAN(?:\s*&\s*PEMBAHASAN)?)\s*$",
        cleaned[min_pos:],
    )
    if not split_m:
        # fallback: look anywhere for PEMBAHASAN:
        split_m = re.search(r"(?im)^\s*PEMBAHASAN\s*[:\-]?\s*$", cleaned)
    if not split_m:
        return []

    split_pos = min_pos + split_m.start() if split_m.string == cleaned[min_pos:] else split_m.start()
    q_sec = cleaned[:split_pos]
    p_sec = cleaned[split_pos:]

    # Handle PDFs with "Soal 1" style (Penalaran Induktif 2..7)
    if re.search(r"(?im)^\s*Soal\s+\d+\s*$", q_sec):
        q_blocks = split_numbered_blocks(q_sec, r"(?im)^\s*Soal\s+(\d{1,3})\s*$")
    else:
        q_blocks = split_numbered_blocks(q_sec)

    p_map, table_keys = parse_pembahasan_map(p_sec)
    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        ans_info = p_map.get(num)
        ans = ans_info[0] if ans_info else table_keys.get(num)
        exp = ans_info[1] if ans_info else ""
        if ans is None or not (0 <= ans <= 4):
            continue
        if len(exp) < 15:
            continue
        if has_dangling_math(stem) or has_missing_visual_ref(stem, False):
            continue
        if not is_clean_text(stem) or not is_clean_text(exp):
            continue
        items.append({
            "category": category,
            "topic": topic,
            "difficulty": infer_difficulty(category, topic, stem),
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options(topic, opts, exp),
            "explanation": exp,
            "ref": ref_label,
            "source": "pejuang_asn",
        })
    return items


# =====================================================================
# SPECIALIZED PARSERS
# =====================================================================

def parse_bahasa_indonesia_pdf(zf, rel_path, ref_label):
    """Bahasa Indonesia Paket 01..12: use -layout so inline option letters stay with text."""
    full = PREFIX + rel_path
    raw = pdf_text(zf, full, layout=True)
    # Remove multi-column header/footer noise
    cleaned = strip_boilerplate_lines(raw)
    min_pos = int(len(cleaned) * 0.2)
    m = re.search(r"(?im)^\s*PEMBAHASAN\s*$", cleaned[min_pos:])
    if not m:
        return []
    split_pos = min_pos + m.start()
    q_sec = cleaned[:split_pos]
    p_sec = cleaned[split_pos:]

    # Extract table keys from "Kunci Jawaban" grid in p_sec
    table_keys = {}
    m_det = re.search(r"(?im)^\s*1\.\s+Jawaban", p_sec)
    if m_det:
        pre = p_sec[: m_det.start()]
        lines = [l.strip() for l in pre.splitlines() if l.strip()]
        for i in range(len(lines) - 1):
            nums = re.findall(r"\b(\d{1,3})\b", lines[i])
            lets = re.findall(r"\b([A-E])\b", lines[i + 1])
            if nums and len(nums) == len(lets) and all(re.match(r"^\d+$", x) for x in lines[i].split()) and all(re.match(r"^[A-E]$", x) for x in lines[i + 1].split()):
                for n, lt in zip(nums, lets):
                    table_keys[int(n)] = "ABCDE".index(lt)
        p_sec = p_sec[m_det.start() :]

    # Parse detailed explanations
    p_blocks = split_numbered_blocks(p_sec, r"(?im)^\s*(\d{1,3})\.\s+(?=Jawaban)")
    p_map = {}
    for num, blk in p_blocks:
        ma = re.search(r"(?i)Jawaban(?:\s+Tepat)?\s*:\s*([A-E])(?:\b|\.)", blk)
        ans = "ABCDE".index(ma.group(1).upper()) if ma else table_keys.get(num)
        p_map[num] = (ans, unwrap_paragraph(blk))

    q_blocks = split_numbered_blocks(q_sec)
    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        ans_info = p_map.get(num)
        if not ans_info or ans_info[0] is None:
            continue
        ans, exp = ans_info
        if len(exp) < 15 or not is_clean_text(stem) or not is_clean_text(exp):
            continue
        items.append({
            "category": "TWK",
            "topic": "Bahasa Indonesia",
            "difficulty": infer_difficulty("TWK", "Bahasa Indonesia", stem),
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options("Bahasa Indonesia", opts, exp),
            "explanation": exp,
            "ref": ref_label,
            "source": "pejuang_asn",
        })
    return items


def parse_rekap_fr_pdf(zf):
    """Parse 35 Jawaban Rekap FR.pdf using pdftohtml -xml to detect bold correct answers."""
    rel = "TWK/Rekap FR Kedinasan (Buat Belajar)/35 Jawaban Rekap FR.pdf"
    fr_bytes = zf.read(PREFIX + rel)
    p = subprocess.run(["pdftohtml", "-xml", "-stdout", "-i", "-", "-"], input=fr_bytes, capture_output=True)
    root = ET.fromstring(p.stdout)

    # Reconstruct text elements sorted by (page, top, left)
    items_raw = []
    for page in root.findall("page"):
        pnum = int(page.attrib["number"])
        for t in page.findall("text"):
            raw_xml = ET.tostring(t, encoding="unicode", method="xml")
            is_bold = "<b>" in raw_xml
            txt = clean_pua("".join(t.itertext()))
            if not txt.strip():
                continue
            top = int(t.attrib.get("top", 0))
            left = int(t.attrib.get("left", 0))
            items_raw.append((pnum, top, left, is_bold, txt.strip()))

    # Group elements on same visual line (within 6px top)
    lines = []
    for pnum, top, left, is_bold, txt in items_raw:
        if lines and lines[-1][0] == pnum and abs(lines[-1][1] - top) <= 6:
            lines[-1][2].append((left, is_bold, txt))
        else:
            lines.append((pnum, top, [(left, is_bold, txt)]))

    # Convert to annotated lines: (text, has_bold_opt_letter)
    ann_lines = []
    for pnum, top, parts in lines:
        parts.sort(key=lambda x: x[0])
        line_text = re.sub(r"\s+", " ", " ".join(x[2] for x in parts)).strip()
        if re.match(r"^(PEJUANG\s+ASN|Pejuang\s+Asn|TWK\s+FOCUS)", line_text, re.I):
            continue
        # Detect if option letter marker at start is bold
        opt_bold = None
        first_txt = parts[0][2]
        m = re.match(r"^([A-E])\.\s*$", first_txt)
        if m and parts[0][1]:
            opt_bold = m.group(1)
        elif re.match(r"^([A-E])\.\s+", first_txt) and parts[0][1]:
            opt_bold = first_txt[0]
        ann_lines.append((line_text, opt_bold))

    # Split into questions by "N) " where N is sequential 1..35 (ignore sub-lists inside Pembahasan)
    q_starts = []
    in_pemb = False
    expected_q = 1
    for idx, (lt, _) in enumerate(ann_lines):
        if re.match(r"^Pembahasan\s*:", lt, re.I):
            in_pemb = True
            continue
        m = re.match(r"^(\d{1,2})\)\s+", lt)
        if m:
            n = int(m.group(1))
            if n == expected_q:
                q_starts.append((idx, n))
                expected_q += 1
                in_pemb = False
            elif in_pemb and n == expected_q:
                q_starts.append((idx, n))
                expected_q += 1
                in_pemb = False

    results = []
    for qi, (start_idx, qnum) in enumerate(q_starts):
        end_idx = q_starts[qi + 1][0] if qi + 1 < len(q_starts) else len(ann_lines)
        chunk = ann_lines[start_idx:end_idx]
        # Find Pembahasan split inside chunk
        pemb_idx = None
        for ci, (lt, _) in enumerate(chunk):
            if re.match(r"^Pembahasan\s*:", lt, re.I):
                pemb_idx = ci
                break
        if pemb_idx is None:
            continue
        q_chunk = chunk[:pemb_idx]
        p_chunk = chunk[pemb_idx:]

        # Remove leading "N) "
        first_line = re.sub(r"^\d{1,2}\)\s+", "", q_chunk[0][0])
        q_lines = [(first_line, q_chunk[0][1])] + q_chunk[1:]

        # Find bold answer letter among A..E option lines
        bold_letters = []
        plain_lines = []
        for lt, ob in q_lines:
            plain_lines.append(lt)
            if ob:
                bold_letters.append(ob)
        if len(set(bold_letters)) != 1:
            continue
        ans = "ABCDE".index(bold_letters[0])

        q_text = "\n".join(plain_lines)
        parsed = parse_stem_and_options(q_text)
        if not parsed:
            continue
        stem, opts = parsed
        exp_raw = "\n".join(lt for lt, _ in p_chunk)
        exp_raw = re.sub(r"^Pembahasan\s*:\s*", "", exp_raw, flags=re.I)
        exp = unwrap_paragraph(exp_raw)
        if len(exp) < 20 or not is_clean_text(stem) or not is_clean_text(exp):
            continue
        results.append({
            "category": "TWK",
            "topic": "Rekap FR Kedinasan 2026",
            "difficulty": "hots",
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options("Rekap FR Kedinasan 2026", opts, exp),
            "explanation": exp,
            "ref": f"Pejuang ASN · TWK — Rekap FR Kedinasan 2026 (#{qnum})",
            "source": "pejuang_asn",
        })
    return results


def parse_tkp_pdf(zf, rel_path, topic):
    """Parse TKP PDFs with full 1..5 score mapping across all 4 observed formats."""
    full = PREFIX + rel_path
    use_layout = topic == "Pelayanan Publik"
    raw = pdf_text(zf, full, layout=use_layout)
    cleaned = strip_boilerplate_lines(raw)

    min_pos = int(len(cleaned) * 0.25)
    m = re.search(r"(?im)^\s*PEMBAHASAN\s*[:\-]?\s*$", cleaned[min_pos:])
    if not m:
        return []
    split_pos = min_pos + m.start()
    q_sec = cleaned[:split_pos]
    p_sec = cleaned[split_pos:]

    # In layout mode (Pelayanan Publik), two lone numbers like "1.\n\n2." sometimes sit at top of page before text.
    # Handle cleanly by extracting standalone question blocks.
    q_blocks = split_numbered_blocks(q_sec)
    # Fix case where Pelayanan Publik puts "1." and "2." empty right before text
    if use_layout:
        q_sec_nol = strip_boilerplate_lines(pdf_text(zf, full, layout=False))
        ml = re.search(r"(?im)^\s*PEMBAHASAN\s*[:\-]?\s*$", q_sec_nol[int(len(q_sec_nol) * 0.25) :])
        if ml:
            # Count how many valid blocks layout mode gives vs non-layout
            non_empty_layout = [b for b in q_blocks if parse_stem_and_options(b[1])]
            if len(non_empty_layout) < 25:
                # Re-split using sequential matching from non-layout
                q_blocks = split_numbered_blocks(q_sec_nol[: int(len(q_sec_nol) * 0.25) + ml.start()])

    # Parse explanation blocks
    p_blocks = split_numbered_blocks(p_sec, r"(?im)^\s*(\d{1,3})\.\s+(?=Jawaban|Indikator)")
    if len(p_blocks) < 10:
        p_blocks = split_numbered_blocks(p_sec)

    p_map = {}
    for num, blk in p_blocks:
        scores = {}
        # Format 1: "D (Skor 5):" or "A (Skor 4)"
        for mm in re.finditer(r"(?im)(?:^|[\s(])([A-E])\s*\(\s*Skor\s*[:=]?\s*([1-5])\s*\)", blk):
            scores[mm.group(1).upper()] = int(mm.group(2))
        # Format 2: "a. ... (Skor: 4)" or "a. ... Skor: 4" (TIK, Prof 25+, SosBud 26+)
        if len(scores) < 5:
            # Match from "^a. " to next "^b. " (or end) so scores never bleed across options
            opt_hits = list(re.finditer(r"(?im)^[ \t]*([a-e])[.)][ \t]+", blk))
            for oi, oh in enumerate(opt_hits):
                ltr = oh.group(1).upper()
                seg_end = opt_hits[oi + 1].start() if oi + 1 < len(opt_hits) else len(blk)
                seg = blk[oh.end() : seg_end]
                ms = re.search(r"(?i)\(\s*Skor\s*[:=]?\s*([1-5])\s*\)", seg)
                if not ms:
                    ms = re.search(r"(?i)\bSkor\s*[:=]\s*([1-5])\b", seg)
                if ms:
                    scores[ltr] = int(ms.group(1))
        # Format 3: "(C) ... Poin 5" (Pelayanan Publik, Jejaring Kerja)
        if len(scores) < 5:
            for mm in re.finditer(r"(?ims)\(\s*([A-E])\s*\)\s+[\s\S]{1,360}?\bPoin\s*[:=]?\s*([1-5])\b", blk):
                scores.setdefault(mm.group(1).upper(), int(mm.group(2)))
        # Format 4: "A. ... Skor: 2" (Sosial Budaya)
        if len(scores) < 5:
            for mm in re.finditer(r"(?ims)(?:^|\n)\s*([A-E])\.\s+[\s\S]{1,360}?\bSkor\s*:\s*([1-5])\b", blk):
                scores.setdefault(mm.group(1).upper(), int(mm.group(2)))

        if sorted(scores.values()) == [1, 2, 3, 4, 5] and set(scores.keys()) == set("ABCDE"):
            arr = [scores[k] for k in "ABCDE"]
            p_map[num] = (arr, unwrap_paragraph(blk))

    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        if num not in p_map:
            continue
        scores, exp = p_map[num]
        if len(exp) < 20 or not is_clean_text(stem) or not is_clean_text(exp):
            continue
        items.append({
            "category": "TKP",
            "topic": topic,
            "difficulty": infer_difficulty("TKP", topic, stem),
            "question": stem,
            "options": opts,
            "scores": scores,
            "fixedOptions": detect_fixed_options(topic, opts, exp),
            "explanation": exp,
            "ref": f"Pejuang ASN · TKP — {topic} (#{num})",
            "source": "pejuang_asn",
        })
    return items


def parse_kecukupan_data_pdf(zf, rel_path, ref_label):
    """Parse Kecukupan Data (layout mode, converts ALL inline tables -> SVG)."""
    full = PREFIX + rel_path
    raw = pdf_text(zf, full, layout=True)
    cleaned = strip_boilerplate_lines(raw)

    # Split BAGIAN A / B / C or SOAL / PEMBAHASAN
    m_key = re.search(r"(?im)^\s*BAGIAN\s+B\s*[–-]\s*KUNCI", cleaned)
    m_pemb = re.search(r"(?im)^\s*(?:BAGIAN\s+C\s*[–-]\s*PEMBAHASAN|PEMBAHASAN\s*$)", cleaned)
    if not m_pemb:
        return []
    q_end = m_key.start() if m_key and m_key.start() < m_pemb.start() else m_pemb.start()
    q_sec = cleaned[:q_end]
    k_sec = cleaned[m_key.start() : m_pemb.start()] if m_key and m_key.start() < m_pemb.start() else ""
    p_sec = cleaned[m_pemb.start() :]

    table_keys = extract_answer_keys_from_table(k_sec) if k_sec else {}
    p_map, extra_keys = parse_pembahasan_map(p_sec)
    for k, v in extra_keys.items():
        table_keys.setdefault(k, v)

    q_blocks = split_numbered_blocks(q_sec)
    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        ans_info = p_map.get(num)
        ans = ans_info[0] if ans_info and ans_info[0] is not None else table_keys.get(num)
        exp = ans_info[1] if ans_info else ""
        if ans is None or not (0 <= ans <= 4) or len(exp) < 20:
            continue

        # Detect ANY contiguous multi-column table block inside raw layout stem (before options A./a.)
        opt_m = re.search(r"(?m)^[ \t]*[Aa][.)][ \t]+", blk)
        raw_stem = blk[: opt_m.start()].strip() if opt_m else blk.strip()
        raw_lines = raw_stem.splitlines()
        svg = None
        best_span = None
        cur_rows = []
        cur_start = None
        for li, ln in enumerate(raw_lines):
            st = ln.strip()
            if not st:
                if len(cur_rows) >= 2 and (best_span is None or len(cur_rows) > len(best_span[2])):
                    best_span = (cur_start, li, cur_rows)
                cur_rows, cur_start = [], None
                continue
            is_prose = (
                bool(re.match(r"^(?:\(\d\)|Pernyataan|Pertanyaan|Berapakah|Apakah|Manakah|Tentukan|Jika\b)", st, re.I))
                or st.endswith(("?", "."))
            )
            cols = [c.strip() for c in re.split(r"\s{2,}", st) if c.strip()]
            if not is_prose and 2 <= len(cols) <= 5:
                if cur_start is None:
                    cur_start = li
                cur_rows.append(cols)
            else:
                if len(cur_rows) >= 2 and (best_span is None or len(cur_rows) > len(best_span[2])):
                    best_span = (cur_start, li, cur_rows)
                cur_rows, cur_start = [], None
        if len(cur_rows) >= 2 and (best_span is None or len(cur_rows) > len(best_span[2])):
            best_span = (cur_start, len(raw_lines), cur_rows)

        if best_span:
            s_i, e_i, t_rows = best_span
            # Normalize header/column counts: only build SVG if rows share compatible column counts (2..5)
            max_c = max(len(r) for r in t_rows)
            if 2 <= max_c <= 5 and sum(1 for r in t_rows if len(r) >= 2) >= 2:
                svg = render_svg_table(t_rows, header_rows=1)
                kept = raw_lines[:s_i] + raw_lines[e_i:]
                stem = unwrap_paragraph("\n".join(kept))
        elif "tabel berikut" in stem.lower():
            continue  # skip broken table question with missing rows

        if not is_clean_text(stem) or not is_clean_text(exp):
            continue
        item = {
            "category": "TIU",
            "topic": "Kecukupan Data",
            "difficulty": "hots",
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": True,
            "explanation": exp,
            "ref": ref_label,
            "source": "pejuang_asn",
        }
        if svg:
            item["svg"] = svg
        items.append(item)
    return items


def parse_analisis_tabel_pdf(zf, rel_path, ref_label):
    """Parse TIU/ANALISIS DAN TABEL PDFs in -layout mode, turning multi-column tables into SVG."""
    full = PREFIX + rel_path
    raw = pdf_text(zf, full, layout=True)
    cleaned = strip_boilerplate_lines(raw)

    min_pos = int(len(cleaned) * 0.15)
    split_m = re.search(r"(?im)^\s*(?:PEMBAHASAN(?:\s*:)?|KUNCI\s+JAWABAN(?:\s*&\s*PEMBAHASAN)?)\s*$", cleaned[min_pos:])
    if not split_m:
        return []
    split_pos = min_pos + split_m.start()
    q_sec = cleaned[:split_pos]
    p_sec = cleaned[split_pos:]

    q_blocks = split_numbered_blocks(q_sec)
    p_map, table_keys = parse_pembahasan_map(p_sec)
    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        ans_info = p_map.get(num)
        ans = ans_info[0] if ans_info else table_keys.get(num)
        exp = ans_info[1] if ans_info else ""
        if ans is None or not (0 <= ans <= 4) or len(exp) < 15:
            continue

        # Detect contiguous multi-column table inside raw layout stem
        opt_m = re.search(r"(?m)^[ \t]*[Aa][.)][ \t]+", blk)
        raw_stem = blk[: opt_m.start()].strip() if opt_m else blk.strip()
        raw_lines = raw_stem.splitlines()
        svg = None
        best_span = None
        cur_rows, cur_start = [], None
        for li, ln in enumerate(raw_lines):
            st = ln.strip()
            if not st:
                if len(cur_rows) >= 3 and (best_span is None or len(cur_rows) > len(best_span[2])):
                    best_span = (cur_start, li, cur_rows)
                cur_rows, cur_start = [], None
                continue
            cols = [c.strip() for c in re.split(r"\s{2,}", st) if c.strip()]
            is_prose = bool(re.match(r"^(?:[•·▪◦\-]|Pertanyaannya|Dinas\b|Tabel di atas|Berdasarkan\b|Manakah\b|Jika\b|Pada\b)", st, re.I)) or st.endswith(("?", "!"))
            if not is_prose and 2 <= len(cols) <= 8:
                if cur_start is None:
                    cur_start = li
                cur_rows.append(cols)
            else:
                if len(cur_rows) >= 3 and (best_span is None or len(cur_rows) > len(best_span[2])):
                    best_span = (cur_start, li, cur_rows)
                cur_rows, cur_start = [], None
        if len(cur_rows) >= 3 and (best_span is None or len(cur_rows) > len(best_span[2])):
            best_span = (cur_start, len(raw_lines), cur_rows)

        if best_span:
            s_i, e_i, t_rows = best_span
            col_counts = [len(r) for r in t_rows]
            # Keep only tables where columns are consistent (max-min <= 1)
            if max(col_counts) - min(col_counts) <= 1 and max(col_counts) >= 2:
                svg = render_svg_table(t_rows, header_rows=1)
                kept = raw_lines[:s_i] + raw_lines[e_i:]
                stem = unwrap_paragraph("\n".join(kept))

        if has_dangling_math(stem) or has_missing_visual_ref(stem, bool(svg)):
            continue
        if not is_clean_text(stem) or not is_clean_text(exp):
            continue
        item = {
            "category": "TIU",
            "topic": "Penalaran Analitis & Tabel",
            "difficulty": infer_difficulty("TIU", "Penalaran Analitis & Tabel", stem),
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options("Penalaran Analitis & Tabel", opts, exp),
            "explanation": exp,
            "ref": ref_label,
            "source": "pejuang_asn",
        }
        if svg:
            item["svg"] = svg
        items.append(item)
    return items


# =====================================================================
# BBOX TWO-COLUMN HELPERS (FOR HITUNG CEPAT 2, OPTIMASI BIAYA, DERET TABEL)
# =====================================================================

def extract_page_lines_bbox(xml_str):
    """Return list of (page_w, page_h, lines) where line = (y_min, x_min, x_max, words[(x_min, x_max, text)])."""
    # pdftotext -bbox-layout emits XHTML with default namespace
    xml_clean = re.sub(r'\sxmlns="[^"]+"', "", xml_str, count=1)
    root = ET.fromstring(xml_clean)
    pages_out = []
    for pg in root.iter("page"):
        pw = float(pg.attrib.get("width", 595))
        ph = float(pg.attrib.get("height", 842))
        words = []
        for w in pg.iter("word"):
            txt = clean_pua(w.text or "").strip()
            if not txt:
                continue
            words.append((
                float(w.attrib["yMin"]),
                float(w.attrib["xMin"]),
                float(w.attrib["xMax"]),
                txt,
            ))
        # Group into visual lines (yMin tolerance 3.5pt)
        words.sort(key=lambda t: (t[0], t[1]))
        lines = []
        for y, x0, x1, txt in words:
            if lines and abs(lines[-1][0] - y) <= 3.5:
                lines[-1][1].append((x0, x1, txt))
            else:
                lines.append((y, [(x0, x1, txt)]))
        norm_lines = []
        for y, wlist in lines:
            wlist.sort(key=lambda t: t[0])
            norm_lines.append((y, wlist[0][0], wlist[-1][1], wlist))
        pages_out.append((pw, ph, norm_lines))
    return pages_out


def split_two_columns_text(zf, rel_path, first_pg, last_pg, split_ratio=0.49):
    """Extract clean reading-order text from a 2-column PDF range using bbox midpoint."""
    xml_str = pdf_bbox_xml(zf, PREFIX + rel_path, first=first_pg, last=last_pg)
    pages = extract_page_lines_bbox(xml_str)
    all_lines = []
    for pw, ph, lines in pages:
        mid = pw * split_ratio
        # Filter header/footer lines by y position
        body_words = []
        for y, x0, x1, wlist in lines:
            if y < 28 or y > ph - 32:
                continue
            line_txt = " ".join(w[2] for w in wlist)
            if is_header_line(line_txt):
                continue
            for wx0, wx1, wt in wlist:
                body_words.append((y, wx0, wx1, wt))
        left_w = [w for w in body_words if (w[1] + w[2]) / 2 < mid]
        right_w = [w for w in body_words if (w[1] + w[2]) / 2 >= mid]
        for col in (left_w, right_w):
            col.sort(key=lambda w: (w[0], w[1]))
            col_lines = []
            for y, x0, x1, wt in col:
                if col_lines and abs(col_lines[-1][0] - y) <= 3.5:
                    col_lines[-1][1].append((x0, wt))
                else:
                    col_lines.append((y, [(x0, wt)]))
            for y, wl in col_lines:
                wl.sort(key=lambda t: t[0])
                lt = " ".join(t[1] for t in wl)
                if not is_header_line(lt):
                    all_lines.append(lt)
    return "\n".join(all_lines)


def parse_hitung_cepat_2(zf):
    """Parse TIU/HITUNG CEPAT/2- HITUNG CEPAT.pdf (100% pure text, 2-column)."""
    rel = "TIU/HITUNG CEPAT/2- HITUNG CEPAT.pdf"
    npages = pdf_pages_count(zf, PREFIX + rel)
    # Find pemb start page
    pemb_pg = None
    for p in range(1, npages + 1):
        t = pdf_text(zf, PREFIX + rel, first=p, last=p)
        if re.search(r"(?im)^\s*PEMBAHASAN\s*$", t):
            pemb_pg = p
            break
    if not pemb_pg:
        return []
    q_txt = split_two_columns_text(zf, rel, 1, pemb_pg - 1, split_ratio=0.47)
    p_txt = split_two_columns_text(zf, rel, pemb_pg, npages, split_ratio=0.47)

    q_blocks = split_numbered_blocks(q_txt)
    p_map, _ = parse_pembahasan_map(p_txt)
    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        ans_info = p_map.get(num)
        if not ans_info or ans_info[0] is None or len(ans_info[1]) < 15:
            continue
        ans, exp = ans_info
        if has_dangling_math(stem) or not is_clean_text(stem) or not is_clean_text(exp):
            continue
        items.append({
            "category": "TIU",
            "topic": "Hitung Cepat — Kesetaraan Bilangan",
            "difficulty": "menengah",
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options("Hitung Cepat", opts, exp),
            "explanation": exp,
            "ref": f"Pejuang ASN · TIU — Hitung Cepat Kesetaraan (#{num})",
            "source": "pejuang_asn",
        })
    return items


def parse_optimasi_biaya(zf):
    """Parse TIU/OPTIMASI BIAYA/1- Soal Tambahan Optimasi Biaya.pdf (359 soal, 2-col)."""
    rel = "TIU/OPTIMASI BIAYA/1- Soal Tambahan Optimasi Biaya.pdf"
    npages = pdf_pages_count(zf, PREFIX + rel)
    # Locate key & pemb pages quickly via full pdftotext split by form feed
    raw_pages = pdf_text(zf, PREFIX + rel, layout=False).split("\x0c")
    q_start, key_pg, pemb_pg = 3, None, None
    for i, pg in enumerate(raw_pages, start=1):
        if key_pg is None and re.search(r"BAGIAN\s+II\s*:\s*KUNCI\s+JAWABAN", pg):
            key_pg = i
        if pemb_pg is None and re.search(r"BAGIAN\s+III\s*:\s*PEMBAHASAN", pg):
            pemb_pg = i
    if not key_pg or not pemb_pg:
        return []

    # Parse answer keys from BAGIAN II (single-pass layout text)
    key_txt = pdf_text(zf, PREFIX + rel, layout=True, first=key_pg, last=pemb_pg - 1)
    k_keys = {}
    klines = [l.strip() for l in key_txt.splitlines() if l.strip()]
    for i in range(len(klines) - 1):
        nums = re.findall(r"\b(\d{1,3})\b", klines[i])
        lets = re.findall(r"\b([A-E])\b", klines[i + 1])
        if nums and len(nums) == len(lets) and klines[i].startswith("No") is False:
            # Handle "No 1 2 3 4 5" -> strip "No"
            pass
    # Better: regex pairs from block rows
    lines_clean = [l.strip() for l in key_txt.splitlines() if l.strip()]
    for i in range(len(lines_clean) - 1):
        if re.match(r"^No\b", lines_clean[i]):
            nums = re.findall(r"\d{1,3}", lines_clean[i])
            if i + 1 < len(lines_clean) and re.match(r"^Kunci\b", lines_clean[i + 1]):
                lets = re.findall(r"\b([A-E])\b", lines_clean[i + 1])
                for n, lt in zip(nums, lets):
                    k_keys[int(n)] = "ABCDE".index(lt)
    # Fallback column parsing for BAGIAN II if horizontal didn't match
    if len(k_keys) < 200:
        for i in range(len(lines_clean) - 1):
            toks_n = lines_clean[i].split()
            toks_l = lines_clean[i + 1].split()
            if len(toks_n) >= 3 and len(toks_n) == len(toks_l) and all(t.isdigit() for t in toks_n) and all(t in "ABCDE" for t in toks_l):
                for n, lt in zip(toks_n, toks_l):
                    k_keys[int(n)] = "ABCDE".index(lt)

    # Extract only every 2nd page chunk? No, parse full 2-col Q and sample up to 150 to keep fast!
    q_end_pg = key_pg - 1
    q_pages_sample = list(range(q_start, q_end_pg + 1))
    # We'll parse ALL pages of Q in one bbox-layout call (fast, ~1.5s)
    q_txt = split_two_columns_text(zf, rel, q_start, q_end_pg, split_ratio=0.5)
    p_txt = split_two_columns_text(zf, rel, pemb_pg, npages, split_ratio=0.5)

    q_blocks = split_numbered_blocks(q_txt)
    p_blocks = split_numbered_blocks(p_txt, r"(?im)^\s*(\d{1,3})\.\s+(?=Jawaban)")
    p_map = {}
    for num, blk in p_blocks:
        ma = re.search(r"(?i)Jawaban\s*:\s*([A-E])\b", blk)
        ans = "ABCDE".index(ma.group(1).upper()) if ma else k_keys.get(num)
        p_map[num] = (ans, unwrap_paragraph(blk))

    items = []
    for num, blk in q_blocks:
        parsed = parse_stem_and_options(blk)
        if not parsed:
            continue
        stem, opts = parsed
        ans_info = p_map.get(num)
        if not ans_info or ans_info[0] is None:
            continue
        ans, exp = ans_info
        if num in k_keys and k_keys[num] != ans:
            continue  # cross-check mismatch, skip
        if len(exp) < 25 or not is_clean_text(stem) or not is_clean_text(exp):
            continue
        # Extract inline 3-col table from Optimasi Biaya stem -> crisp SVG table + clean stem
        svg = None
        # Pattern 1: Capacity / Price tables ("Paket A 15 meja Rp295.000")
        row_matches = re.findall(
            r"((?:Paket|Tenda|Ruangan|Armada|Bus|Perahu|Truk|Mobil|Kamar|Kotak|Box|Tipe|Jenis|Set|Meja|Kendaraan|Paket Sewa|Gudang|Kelas|Kapal|Lokal|Unit|Booth|Kios|Gerbong|Karton|Keranjang|Karung|Drum|Tangki|Kaleng|Dus|Botol|Rombongan)\s+[A-Z0-9]+)\s+(\d[\d.]*\s+[a-zA-Z]+(?:\s+[a-zA-Z]+)?)\s+(Rp[\d.]+)",
            stem,
        )
        headers = ["Opsi", "Kapasitas / Isi", "Biaya"]
        if len(row_matches) < 2:
            # Pattern 2: Discount / Fee tables ("Paket Basic 25% Rp10.000", "Transfer Bank 10% Gratis", "QRIS 18% Rp55.000")
            disc_matches = re.findall(
                r"((?:Paket\s+[A-Za-z]+|Cetak\s+[A-Za-z]+|Layanan\s+[A-Za-z]+|Transfer\s+Bank|Dompet\s+Digital|E-Wallet|Kartu\s+(?:Kredit|Debit)|Virtual\s+Account|QRIS|Tunai|Paylater|Cicilan|Reguler|Ekspres|Kilat|Hemat|Standar|Premium|Basic|Eksklusif|VIP|Silver|Gold|Platinum))\s+(\d+(?:,\d+)?%)\s+(Rp[\d.]+|Gratis)",
                stem,
            )
            if len(disc_matches) >= 2:
                row_matches = disc_matches
                headers = ["Opsi / Metode", "Diskon", "Biaya Admin / Tambahan"]
        if len(row_matches) >= 2:
            svg = render_svg_table([headers] + [list(r) for r in row_matches], header_rows=1)
            # Strip raw flattened table header + rows between lead-in sentence and question/rules block
            lead_m = re.search(r"(?:berikut\.|berikut:|ketentuannya\.)", stem, re.I)
            tail_m = re.search(r"\b(Pernyataan|Ketentuan|Syarat|Berapa|Pilih|Manakah|Kombinasi|Susunan|Seorang\s+(?:pelanggan|pembeli|konsumen|peserta|panitia)|Jika\s+harga|Apabila)\b", stem[lead_m.end():] if lead_m else stem, re.I)
            if lead_m and tail_m:
                tail_pos = lead_m.end() + tail_m.start()
                stem = stem[: lead_m.end()].strip() + "\n\n" + stem[tail_pos:].strip()
            else:
                # Remove matched header words & rows directly
                for r in row_matches:
                    stem = stem.replace(" ".join(r), "")
        # Preserve bullet points on separate lines in Optimasi Biaya
        stem = re.sub(r"\s*•\s*", "\n• ", stem)
        stem = re.sub(r"\n{3,}", "\n\n", stem).strip()
        items.append({
            "category": "TIU",
            "topic": "Optimasi Biaya",
            "difficulty": "hots",
            "question": stem,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options("Optimasi Biaya", opts, exp),
            "explanation": exp,
            "ref": f"Pejuang ASN · TIU — Optimasi Biaya (#{num})",
            "source": "pejuang_asn",
            **({"svg": svg} if svg else {}),
        })
    return items


def parse_deret_tabel_book_1(zf):
    """
    Parse TIU/DERET ANGKA (Bentuk Tabel)/1- Soal Tambahan Deret Angka By _ Pejuang Asn.pdf
    (500 soal, 2 columns, crisp SVG tables built from bbox word coordinates!).
    """
    rel = "TIU/DERET ANGKA (Bentuk Tabel)/1- Soal Tambahan Deret Angka By _ Pejuang Asn.pdf"
    npages = pdf_pages_count(zf, PREFIX + rel)
    raw_pages = pdf_text(zf, PREFIX + rel, layout=False).split("\x0c")
    key_pg, pemb_pg = None, None
    for i, pg in enumerate(raw_pages, start=1):
        if key_pg is None and re.search(r"BAGIAN\s+II\s*:\s*KUNCI\s+JAWABAN", pg):
            key_pg = i
        if pemb_pg is None and re.search(r"BAGIAN\s+III\s*:\s*PEMBAHASAN", pg):
            pemb_pg = i
    if not key_pg or not pemb_pg:
        return []

    # Parse Paket keys from BAGIAN II
    key_txt = pdf_text(zf, PREFIX + rel, layout=True, first=key_pg, last=pemb_pg - 1)
    keys_by_pkt = defaultdict(dict)
    cur_pkt = 0
    for ln in key_txt.splitlines():
        mp = re.search(r"Paket\s+Latihan\s+(\d+)", ln, re.I)
        if mp:
            cur_pkt = int(mp.group(1))
            continue
        if cur_pkt:
            for mm in re.finditer(r"(?<!\d)(\d{1,2})\.\s*([A-E])\b", ln):
                keys_by_pkt[cur_pkt][int(mm.group(1))] = "ABCDE".index(mm.group(2))

    # Parse Paket explanations from BAGIAN III
    pemb_txt = pdf_text(zf, PREFIX + rel, layout=False, first=pemb_pg, last=npages)
    pemb_txt = strip_boilerplate_lines(pemb_txt)
    pemb_by_pkt = defaultdict(dict)
    pkt_splits = list(re.finditer(r"(?im)^\s*Pembahasan\s+Paket\s+Latihan\s+(\d+)\s*$", pemb_txt))
    for i, ms in enumerate(pkt_splits):
        pnum = int(ms.group(1))
        end = pkt_splits[i + 1].start() if i + 1 < len(pkt_splits) else len(pemb_txt)
        pbody = pemb_txt[ms.end() : end]
        for qnum, qblk in split_numbered_blocks(pbody, r"(?im)^\s*(\d{1,2})\.\s+(?=Jawaban)"):
            ma = re.search(r"(?i)Jawaban\s*:\s*([A-E])\b", qblk)
            if ma:
                pemb_by_pkt[pnum][qnum] = ("ABCDE".index(ma.group(1).upper()), unwrap_paragraph(qblk))

    # Parse question pages with bbox-layout, tracking Paket Latihan N
    xml_str = pdf_bbox_xml(zf, PREFIX + rel, first=2, last=key_pg - 1)
    pages = extract_page_lines_bbox(xml_str)
    cur_pkt = 0
    # Flatten column streams: (col_lines_with_words)
    col_stream = []
    for pw, ph, lines in pages:
        mid = pw * 0.49
        # Check packet banner spanning page
        pkt_hit = None
        for y, x0, x1, wl in lines:
            lt = " ".join(w[2] for w in wl)
            mp = re.search(r"PAKET\s+LATIHAN\s+(\d+)", lt, re.I)
            if mp:
                pkt_hit = int(mp.group(1))
        if pkt_hit:
            col_stream.append(("PKT", pkt_hit))
        body_words = []
        for y, x0, x1, wl in lines:
            if y < 28 or y > ph - 32:
                continue
            lt = " ".join(w[2] for w in wl)
            if is_header_line(lt) or re.search(r"PAKET\s+LATIHAN\s+\d+", lt, re.I):
                continue
            for wx0, wx1, wt in wl:
                body_words.append((y, wx0, wx1, wt))
        for is_right in (False, True):
            cw = [w for w in body_words if ((w[1] + w[2]) / 2 >= mid) == is_right]
            cw.sort(key=lambda w: (w[0], w[1]))
            clines = []
            for y, x0, x1, wt in cw:
                if clines and abs(clines[-1][0] - y) <= 4.0:
                    clines[-1][1].append((x0, x1, wt))
                else:
                    clines.append((y, [(x0, x1, wt)]))
            for y, wl in clines:
                wl.sort(key=lambda t: t[0])
                col_stream.append(("LINE", wl))

    # Split col_stream into (pkt, qnum, list_of_word_lines)
    q_entries = []
    cur_entry = None
    for kind, data in col_stream:
        if kind == "PKT":
            if cur_entry:
                q_entries.append(cur_entry)
                cur_entry = None
            cur_pkt = data
            continue
        wl = data
        txt = " ".join(w[2] for w in wl).strip()
        mq = re.match(r"^(\d{1,2})\.\s+", txt)
        if mq and cur_pkt > 0 and 1 <= int(mq.group(1)) <= 25:
            qnum = int(mq.group(1))
            if cur_entry:
                q_entries.append(cur_entry)
            cur_entry = [cur_pkt, qnum, [wl]]
        elif cur_entry:
            cur_entry[2].append(wl)
    if cur_entry:
        q_entries.append(cur_entry)

    items = []
    for pkt, qnum, wlines in q_entries:
        # Cross check answer & explanation
        if qnum not in pemb_by_pkt[pkt]:
            continue
        ans, exp = pemb_by_pkt[pkt][qnum]
        if qnum in keys_by_pkt[pkt] and keys_by_pkt[pkt][qnum] != ans:
            continue

        # Separate prompt/table lines from options (first line containing "a.")
        opt_start = None
        for i, wl in enumerate(wlines):
            txt = " ".join(w[2] for w in wl)
            if re.match(r"^\s*a\.\s+", txt, re.I):
                opt_start = i
                break
        if opt_start is None:
            continue

        # Parse 2-column inline options ("a. 57   d. 63")
        opt_map = {}
        prompt_tail = []
        for wl in wlines[opt_start:]:
            txt = " ".join(w[2] for w in wl)
            found = list(re.finditer(r"\b([a-e])\.\s+([−\-+]?[\d.,]+)", txt, re.I))
            if found:
                for fm in found:
                    opt_map[fm.group(1).upper()] = fm.group(2).strip()
            else:
                prompt_tail.append(txt)
        if set(opt_map.keys()) != set("ABCDE"):
            continue
        opts = [opt_map[k] for k in "ABCDE"]

        # Separate stem text vs numeric/table lines before opt_start
        header_lines = []
        table_wlines = []
        started_table = False
        has_num_row = False
        for li, wl in enumerate(wlines[:opt_start]):
            txt = " ".join(w[2] for w in wl).strip()
            if li == 0:
                txt = re.sub(r"^\d{1,2}\.\s+", "", txt)
            tokens = [w[2] for w in wl]
            is_num_row = all(re.match(r"^(?:[−\-+]?\d[\d.,]*|\?|…|[A-Z])$", t) for t in tokens)
            is_sentence = bool(re.search(r"\b(pada|tersebut|adalah|terletak|berapakah|tentukan|lengkapilah|untuk|mengisi|berikut|soal|cari|nilai\s+suku|bilangan\s+pada|angka\s+pada)\b", txt, re.I)) or txt.endswith((".", "!", "?", "....", "…"))
            is_hdr_row = (
                not has_num_row
                and not is_sentence
                and len(tokens) <= 6
                and bool(re.match(r"^(?:Suku\s+ke-|Urutan\s+ke-|Nilai\b|Bilangan\b|Angka\b|Kolom\b|[PQRXYZUV]\b)", txt, re.I))
            )
            if is_num_row:
                started_table = True
                has_num_row = True
                table_wlines.append(wl)
            elif is_hdr_row:
                started_table = True
                table_wlines.append(wl)
            else:
                # Any non-table sentence (intro or trailing question like "Bilangan pada suku ke-52 adalah ....")
                header_lines.append(txt)

        if len(table_wlines) < 2:
            continue

        # Cluster x positions ONLY across pure numeric/cell rows (never prose header/sentence!)
        has_hdr = not all(re.match(r"^(?:[−\-+]?\d[\d.,]*|\?|…|[A-Z])$", w[2]) for w in table_wlines[0])
        num_wlines = table_wlines[1:] if has_hdr else table_wlines
        # Also verify every row in num_wlines has strictly numeric/'?'/single-upper-letter tokens
        num_wlines = [wl for wl in num_wlines if all(re.match(r"^(?:[−\-+]?\d[\d.,]*|\?|…|[A-Z])$", w[2]) for w in wl)]
        if len(num_wlines) < 2:
            continue

        centers = sorted([(w[0] + w[1]) / 2 for wl in num_wlines for w in wl])
        col_clusters = []
        for cx in centers:
            if not col_clusters or abs(cx - (sum(col_clusters[-1]) / len(col_clusters[-1]))) > 24:
                col_clusters.append([cx])
            else:
                col_clusters[-1].append(cx)
        col_centers = [sum(c) / len(c) for c in col_clusters]
        ncols = len(col_centers)
        if not (2 <= ncols <= 5):
            continue

        rows = []
        hi_cells = set()
        if has_hdr:
            # Join header words nearest to each column center
            hdr_cells = [""] * ncols
            for wx0, wx1, wt in table_wlines[0]:
                cx = (wx0 + wx1) / 2
                ci = min(range(ncols), key=lambda k: abs(col_centers[k] - cx))
                hdr_cells[ci] = (hdr_cells[ci] + " " + wt).strip()
            rows.append(hdr_cells)

        num_count = 0
        for wl in num_wlines:
            row = [""] * ncols
            for wx0, wx1, wt in wl:
                cx = (wx0 + wx1) / 2
                ci = min(range(ncols), key=lambda k: abs(col_centers[k] - cx))
                row[ci] = wt
                if re.match(r"^[−\-+]?\d[\d.,]*$", wt):
                    num_count += 1
            for ci, val in enumerate(row):
                if val == "" or val == "?" or (len(val) == 1 and val.isupper() and (len(rows) > 0)):
                    hi_cells.add((len(rows), ci))
            rows.append(row)

        if num_count < 4 or len(rows) < 2:
            continue
        # Must have at least 1 missing/unknown cell!
        if not hi_cells:
            continue

        svg = render_svg_table(rows, header_rows=1 if has_hdr else 0, highlight_cells=hi_cells)
        stem = unwrap_paragraph("\n".join(header_lines))
        if len(stem) < 12:
            stem = "Perhatikan tabel deret angka berikut. Tentukan nilai yang tepat untuk mengisi kotak kosong (?)!"
        if not is_clean_text(stem) or not is_clean_text(exp):
            continue

        items.append({
            "category": "TIU",
            "topic": "Deret Angka (Bentuk Tabel)",
            "difficulty": "hots",
            "question": stem,
            "svg": svg,
            "options": opts,
            "answer": ans,
            "fixedOptions": detect_fixed_options("Deret Angka", opts, exp),
            "explanation": exp,
            "ref": f"Pejuang ASN · TIU — Deret Angka Tabel (Paket {pkt} #{qnum})",
            "source": "pejuang_asn",
        })
    return items


# =====================================================================
# RANGKUMAN MATERI (21 MODULES: 20 FROM ZIP 2 + 1 KEPMENPANRB 674/2026)
# =====================================================================

def build_materi_modules():
    """
    21 clean, structured summary modules faithfully distilled from:
      - ZIP 1 root: KISI KISI SKD CPNS 2026 KEMENPANRB.pdf (KepmenPANRB No. 674/2026)
      - ZIP 2: TWK.pdf (7 hal), TIU.pdf (7 hal), TKP.pdf (6 hal)
    """
    return [
        # --- Kisi-Kisi Resmi 2026 ---
        {
            "id": "pa-mat-kisi-2026",
            "category": "KISI_2026",
            "title": "Kisi-Kisi & Nilai Ambang Batas SKD CPNS 2026 (KepmenPANRB 674/2026)",
            "summary": "Aturan resmi mekanisme seleksi, jumlah soal, durasi, pembobotan, dan ambang batas SKD TA 2026 ditetapkan 20 November 2026.",
            "bullets": [
                "Komposisi SKD CAT BKN: 110 butir soal (30 TWK + 35 TIU + 45 TKP) dengan durasi 100 menit (130 menit bagi disabilitas sensorik netra).",
                "Pembobotan: TWK & TIU benar = 5, salah/kosong = 0. TKP rentang 1–5, tidak menjawab = 0. Skor maksimal kumulatif = 550 (TWK 150, TIU 175, TKP 225).",
                "NAB Kebutuhan Umum: TWK ≥ 65, TIU ≥ 80, TKP ≥ 166.",
                "NAB Cumlaude & Diaspora: Kumulatif SKD ≥ 311 dan TIU ≥ 85. NAB Disabilitas & Putra/Putri Papua: Kumulatif ≥ 286 dan TIU ≥ 60.",
                "Kisi-kisi TWK (5 aspek): Nasionalisme, Integritas, Bela Negara, Empat Konsensus Kebangsaan (Pancasila, UUD 1945, NKRI, Bhinneka Tunggal Ika), dan Bahasa Indonesia.",
                "Kisi-kisi TIU (3 ranah): Verbal (Silogisme, Penalaran Induktif, Analitis), Numerik (Berhitung, Deret Angka, Perbandingan Kuantitatif 2/3 variabel, Soal Cerita), Figural (Serial, Analogi, Penalaran Matriks).",
                "Kisi-kisi TKP (6 aspek): Pelayanan Publik, Jejaring Kerja, Sosial Budaya, Adaptasi terhadap Perkembangan TIK, Profesionalisme, dan Anti Radikalisme.",
                "Peserta dapat memakai nilai SKD TA 2024 (NIK & jenjang sama, lulus administrasi, memenuhi NAB 2026). Lolos ke SKB maks 3× kebutuhan formasi."
            ],
            "keywords": ["KepmenPANRB 674/2026", "110 Soal", "100 Menit", "NAB 65/80/166", "Skor Maks 550"],
            "ref": "Pejuang ASN · Salinan KepmenPANRB No. 674 Tahun 2026 (20 Nov 2026)"
        },
        # --- TWK (7 modules from TWK.pdf) ---
        {
            "id": "pa-mat-twk-01",
            "category": "TWK",
            "title": "Bahasa Indonesia — Paragraf & Pola Kalimat S·P·O·Pel·K",
            "summary": "Membedah ide pokok, kalimat utama/penjelas, jenis paragraf, dan perbedaan Objek (O) vs Pelengkap (Pel) vs Keterangan (K).",
            "bullets": [
                "Unsur utama paragraf: Ide Pokok (inti gagasan), Kalimat Utama (umum, memuat ide pokok), dan Kalimat Penjelas (fakta, data, contoh, rincian).",
                "Jenis paragraf berdasarkan posisi kalimat utama: Deduktif (awal), Induktif (akhir/simpulan), Ineratif (tengah), dan Campuran (awal & akhir).",
                "Subjek (S): pelaku/yang dibicarakan (tanya: siapa/apa yang...?). Predikat (P): tindakan/keadaan (verba, adjektiva, nomina).",
                "Objek (O): sasaran predikat transitif — BISA menjadi subjek saat dipasifkan (Rini memakan apel → Apel dimakan Rini).",
                "Pelengkap (Pel): wajib melengkapi P/O tetapi TIDAK bisa menjadi subjek pasif (Saudaranya seorang artis; Padi ditanam oleh Bibiku).",
                "Keterangan (K): menjelaskan tempat, waktu, cara, tujuan, sebab-akibat — posisinya bebas dipindah atau dibuang tanpa merusak struktur inti kalimat."
            ],
            "keywords": ["Ide Pokok", "Deduktif/Induktif", "S-P-O-Pel-K", "Kalimat Efektif"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 01/07)"
        },
        {
            "id": "pa-mat-twk-02",
            "category": "TWK",
            "title": "Bela Negara — Dasar Hukum, Bentuk & 5 Unsur",
            "summary": "Hak dan kewajiban warga negara menjaga kelangsungan hidup bangsa berdasarkan Pancasila dan UUD NRI 1945.",
            "bullets": [
                "Dasar hukum: UU No. 3/2002 Ps. 9 (1), UUD 1945 Ps. 27 (3) (pembelaan negara), dan UUD 1945 Ps. 30 (1) (pertahanan & keamanan negara).",
                "Dua cara bela negara: Fisik (menghadapi ancaman fisik/agresi) dan Non-Fisik (memajukan bangsa lewat pendidikan, moral, sosial, profesi, dan pajak).",
                "5 Unsur Bela Negara: (1) Cinta Tanah Air, (2) Kesadaran Berbangsa & Bernegara, (3) Yakin pada Pancasila sebagai ideologi, (4) Rela Berkorban, (5) Kemampuan Awal Bela Negara (fisik & psikis).",
                "Contoh konkret sehari-hari: bekerja profesional sesuai tugas, taat hukum, membayar pajak tepat waktu, menjaga kerukunan, dan melestarikan budaya."
            ],
            "keywords": ["Ps. 27(3)", "Ps. 30(1)", "UU 3/2002", "Fisik vs Non-Fisik", "5 Unsur"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 02/07)"
        },
        {
            "id": "pa-mat-twk-03",
            "category": "TWK",
            "title": "Implementasi Pancasila — Nilai Dasar, Instrumental, Praksis",
            "summary": "Pemetaan hierarki nilai Pancasila beserta kata kunci pengamalan kelima sila agar tidak tertukar pada soal kasus.",
            "bullets": [
                "Tiga tataran nilai: Nilai Dasar (Ketuhanan–Keadilan) → Nilai Instrumental (UUD 1945 & UU) → Nilai Praksis (perilaku nyata sehari-hari).",
                "Sila 1 (Ketuhanan): hubungan manusia dengan Tuhan — iman & takwa, toleransi beragama, kerukunan, tidak memaksakan keyakinan.",
                "Sila 2 (Kemanusiaan): hubungan antarmanusia — persamaan derajat/HAM, tenggang rasa, tepa selira, anti-diskriminasi, kegiatan kemanusiaan.",
                "Sila 3 (Persatuan): hubungan manusia dengan negara — kepentingan bangsa di atas pribadi/golongan, rela berkorban, cinta tanah air.",
                "Sila 4 (Kerakyatan): musyawarah mufakat, menjalankan hasil musyawarah, tidak memaksakan kehendak, kepercayaan kepada wakil rakyat.",
                "Sila 5 (Keadilan Sosial): gotong royong, sikap adil terhadap hak orang lain, keseimbangan hak & kewajiban, menolak pemborosan/pemerasan."
            ],
            "keywords": ["Nilai Dasar", "Instrumental", "Praksis", "Kata Kunci Sila 1–5"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 03/07)"
        },
        {
            "id": "pa-mat-twk-04",
            "category": "TWK",
            "title": "Pembukaan UUD 1945 — Makna Alinea I s.d. IV",
            "summary": "Substansi hukum, religius, cita-cita nasional, serta 4 tujuan negara dalam Pembukaan UUD NRI Tahun 1945.",
            "bullets": [
                "Alinea I (Hak Merdeka): kemerdekaan ialah hak segala bangsa; penjajahan harus dihapuskan karena bertentangan dengan perikemanusiaan dan perikeadilan.",
                "Alinea II (Cita-Cita): Indonesia yang merdeka, bersatu, berdaulat, adil, dan makmur sebagai arah penyelenggaraan negara.",
                "Alinea III (Religius): pengakuan kemerdekaan atas berkat rahmat Allah YME dan dorongan keinginan luhur bangsa.",
                "Alinea IV (Tujuan & Dasar Negara): memuat dasar negara Pancasila, bentuk Republik berkedaulatan rakyat, serta disusunnya UUD.",
                "4 Tujuan Negara: (1) melindungi segenap bangsa & tumpah darah, (2) memajukan kesejahteraan umum, (3) mencerdaskan kehidupan bangsa, (4) ikut melaksanakan ketertiban dunia."
            ],
            "keywords": ["Alinea I–IV", "4 Tujuan Negara", "Bebas Aktif", "Kedaulatan Rakyat"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 04/07)"
        },
        {
            "id": "pa-mat-twk-05",
            "category": "TWK",
            "title": "Integritas — 9 Nilai Antikorupsi (KPK)",
            "summary": "Konsistensi antara nilai, ucapan, dan tindakan sebagai fondasi karakter ASN antikorupsi.",
            "bullets": [
                "Kata kunci integritas: KONSISTEN antara nilai, ucapan, dan tindakan sesuai etika dan aturan organisasi.",
                "Kelompok Inti: (1) Jujur (tidak berbohong/curang), (2) Tanggung Jawab (amanah & akui salah), (3) Disiplin (taat aturan & tepat waktu).",
                "Kelompok Etos Kerja: (4) Mandiri (tidak bergantung), (5) Kerja Keras (tekun & gigih), (6) Sederhana (tidak berlebih-lebihan).",
                "Kelompok Sikap: (7) Berani (berani karena benar), (8) Adil (imparsial, memihak kebenaran), (9) Peduli (peka kondisi sekitar).",
                "Trik soal TWK: pilih opsi yang jujur, bertanggung jawab, dan taat prosedur — hindari opsi menutupi, berkompromi kecil, atau menunda masalah."
            ],
            "keywords": ["Ju-Ma-Di-Ta-Ke-Se-Be-Ad-Pe", "Konsisten", "Antikorupsi", "KPK"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 05/07)"
        },
        {
            "id": "pa-mat-twk-06",
            "category": "TWK",
            "title": "Nasionalisme — Ciri & Pembeda Patriotisme / Chauvinisme",
            "summary": "Kesetiaan pada identitas bangsa yang inklusif tanpa merendahkan bangsa lain.",
            "bullets": [
                "Nasionalisme: kesetiaan mendalam karena kesamaan kebudayaan, wilayah, cita-cita, dan tekad mempertahankan identitas bangsa.",
                "Ciri perjuangan nasional (pasca-1908): bersifat nasional (bukan kedaerahan), organisasi modern terstruktur, mengandalkan kecerdasan/pendidikan, bertujuan negara merdeka.",
                "Contoh sikap: bangga produk dalam negeri (batik/UMKM), menghormati simbol negara, toleransi terhadap perbedaan, menjaga nama baik bangsa.",
                "Jangan tertukar: Nasionalisme = kesetiaan identitas bangsa | Patriotisme = cinta tanah air & rela berkorban | Chauvinisme = cinta berlebihan & merendahkan bangsa lain."
            ],
            "keywords": ["Identitas Bangsa", "Patriotisme", "Chauvinisme", "Organisasi Modern"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 06/07)"
        },
        {
            "id": "pa-mat-twk-07",
            "category": "TWK",
            "title": "Pilar NKRI — Garuda Pancasila & Bhinneka Tunggal Ika",
            "summary": "Makna filosofis lambang negara, jumlah bulu proklamasi, perisai 5 sila, dan pita semboyan Pasal 36A.",
            "bullets": [
                "Jumlah bulu Garuda = 17-8-1945: 17 helai pada tiap sayap, 8 pada ekor, 19 di pangkal ekor (bawah perisai), dan 45 di leher.",
                "Perisai 5 sila: Sila 1 = Bintang (cahaya kebenaran), Sila 2 = Rantai (persatuan laki-laki & perempuan), Sila 3 = Pohon Beringin (persatuan keberagaman), Sila 4 = Kepala Banteng (musyawarah), Sila 5 = Padi & Kapas (pangan & sandang merata).",
                "Bhinneka Tunggal Ika (Pasal 36A UUD 1945): Bhinneka = beraneka ragam, Tunggal = satu, Ika = itu (berbeda-beda tetapi tetap satu).",
                "Empat Konsensus/Pilar Kebangsaan: Pancasila (dasar & ideologi), UUD 1945 (konstitusi), NKRI (bentuk negara), dan Bhinneka Tunggal Ika (semboyan persatuan)."
            ],
            "keywords": ["17-8-1945", "Perisai Garuda", "Pasal 36A", "Bhinneka Tunggal Ika"],
            "ref": "Pejuang ASN · Rangkuman Materi TWK (Hal. 07/07)"
        },
        # --- TIU (7 modules from TIU.pdf) ---
        {
            "id": "pa-mat-tiu-01",
            "category": "TIU",
            "title": "Perbandingan Senilai & Tak Senilai (Berbalik Nilai)",
            "summary": "Rumus inti dan uji cepat arah perubahan variabel pada soal pekerja, kecepatan, persediaan, dan harga.",
            "bullets": [
                "Uji satu pertanyaan: jika satu variabel naik, apakah yang lain ikut naik? Ya → Senilai. Justru turun → Tak Senilai (Berbalik Nilai).",
                "Senilai (kali silang): a₁/b₁ = a₂/b₂ ⇒ a₁·b₂ = a₂·b₁. Contoh: harga ↔ jumlah barang, jarak ↔ bensin, mesin ↔ hasil produksi.",
                "Tak Senilai (kali lurus): a₁·b₁ = a₂·b₂. Contoh: pekerja ↔ lama hari kerja, kecepatan ↔ waktu tempuh, jumlah orang ↔ lama persediaan habis.",
                "Contoh cepat: 12 orang × 6 hari = x orang × 3 hari ⇒ x = 72/3 = 24 orang."
            ],
            "keywords": ["Kali Silang", "Kali Lurus", "Pekerja-Hari", "Kecepatan-Waktu"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 01/07)"
        },
        {
            "id": "pa-mat-tiu-02",
            "category": "TIU",
            "title": "Silogisme, Ekuivalensi & Jebakan TDDS",
            "summary": "Pola sah Modus Ponens, Modus Tollens, silogisme rantai, kontraposisi, serta bentuk tidak sah (TDDS).",
            "bullets": [
                "Modus Ponens: (P → Q) dan P ∴ Q. Modus Tollens: (P → Q) dan ~Q ∴ ~P. Silogisme: (P → Q) dan (Q → R) ∴ P → R.",
                "Ekuivalensi penting: P → Q ≡ ~Q → ~P (kontraposisi) dan P → Q ≡ ~P ∨ Q (implikasi menjadi atau).",
                "Negasi kuantor: ~(semua P) = ada/sebagian yang tidak P; ~(ada P) = tidak ada P.",
                "Jebakan TDDS (Tidak Dapat Disimpulkan): Afirmasi konsekuen (P → Q, Q) dan Negasi anteseden (P → Q, ~P) — kesimpulan pasti TIDAK sah!",
                "Hati-hati kuantor: 'Semua P → Q' dan 'Sebagian Q → R' belum tentu berarti 'Sebagian P → R' (jawabannya TDDS)."
            ],
            "keywords": ["Modus Ponens", "Modus Tollens", "Kontraposisi", "TDDS"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 02/07)"
        },
        {
            "id": "pa-mat-tiu-03",
            "category": "TIU",
            "title": "Analogi Kata & Kalimat",
            "summary": "Menentukan arah hubungan (depan → belakang / belakang → depan) menggunakan kalimat penghubung yang presisi.",
            "bullets": [
                "Buat satu kalimat penghubung umum pada pasangan kiri (A : B), lalu uji apakah kalimat yang sama persis berlaku di pasangan kanan (C : D).",
                "Jenis relasi populer: Sinonim, Antonim, Tempat tinggal (kandang : sapi = rumah : manusia), Pelaku–objek (pilot : pesawat = masinis : kereta).",
                "Relasi lainnya: Bagian–utuh (roda : mobil), Sebab–akibat (hujan : banjir), Alat–fungsi (pisau : memotong), Jenis–golongan (apel : buah).",
                "Perhatikan arah pasangan! Jangan terjebak jawaban terbalik seperti 'masinis : kereta' vs 'kereta : masinis'."
            ],
            "keywords": ["Kalimat Penghubung", "Arah Relasi", "Analogi Kalimat"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 03/07)"
        },
        {
            "id": "pa-mat-tiu-04",
            "category": "TIU",
            "title": "Deret Angka & Strategi Deteksi Pola",
            "summary": "Daftar pola deret aritmetika, geometri, selang-seling, selisih bertingkat, pengelompokan, Fibonacci, dan prima.",
            "bullets": [
                "Langkah 1: Cek selisih angka berdampingan (+/−). Naik-turun bergantian? Cek pola selang-seling (2 atau 3 larik).",
                "Langkah 2: Melonjak atau turun cepat? Cek rasio perkalian/pembagian (×, ÷), kuadrat (n²), kubik (n³), atau kuadrat prima (4, 9, 25, 49, 121, 169...).",
                "Langkah 3: Pola selisih bertingkat: jika selisih pertama tidak tetap, cek selisih kedua (mis. +14, +22, +30, +38 → naik +8).",
                "Langkah 4: Pada deret bentuk tabel, uji hubungan antar baris/kolom (mis. Kolom 3 = K1² − K2², atau laju naik nilai per 1 kenaikan suku)."
            ],
            "keywords": ["Selang-Seling", "Bertingkat", "Kuadrat Prima", "Fibonacci", "Deret Tabel"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 04/07)"
        },
        {
            "id": "pa-mat-tiu-05",
            "category": "TIU",
            "title": "Figural & Penalaran Matriks 9 Kotak (3×3)",
            "summary": "Kerangka sistematis membaca transformasi bentuk, rotasi, pencerminan, ukuran, posisi, jumlah, dan isi.",
            "bullets": [
                "4 jenis tes figural: Serial (urutan), Analogi (pasangan pola), Ketidaksamaan (ganjil/beda), dan Matriks 9 Kotak (3×3 berirama).",
                "6 atribut yang paling sering berubah: Rotasi (sudut), Pencerminan (mirror), Ukuran, Posisi, Jumlah elemen, dan Warna/Isi (kosong/arsir/hitam).",
                "Cek dari berbagai arah: horizontal (baris), vertikal (kolom), lalu diagonal. Sering kali 2–3 atribut berubah secara simultan.",
                "Uji hipotesis pola pada 2 baris/kolom pertama sebelum memutuskan jawaban pada kotak tanda tanya (?)."
            ],
            "keywords": ["Rotasi", "Mirror", "Matriks 3×3", "Multi-Atribut"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 05/07)"
        },
        {
            "id": "pa-mat-tiu-06",
            "category": "TIU",
            "title": "Pecahan, Persentase & Hitung Desimal Cepat",
            "summary": "Aturan operasi campuran, invers pembagian pecahan, dan trik hitung koma desimal tanpa salah posisi.",
            "bullets": [
                "Urutan operasi: (1) Tanda kurung, (2) Pangkat/akar, (3) Kali & bagi dari kiri ke kanan, (4) Tambah & kurang dari kiri ke kanan.",
                "Pembagian pecahan: ubah ÷ menjadi × lalu balik pembilang & penyebut (a/b ÷ c/d = a/b × d/c).",
                "Perkalian desimal: kalikan angka bulatnya, lalu JUMLAHKAN banyak angka di belakang koma (0,05 × 0,03 → 5×3=15, 2+2=4 koma → 0,0015).",
                "Pembagian desimal: bagi angka bulatnya, lalu KURANGKAN banyak angka di belakang koma (jika negatif, kalikan 10 tiap kurang 1; contoh 18 ÷ 0,9 → 0−1=−1 → 2×10=20)."
            ],
            "keywords": ["KPK/FPB", "Invers Pecahan", "Desimal Koma", "Persentase"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 06/07)"
        },
        {
            "id": "pa-mat-tiu-07",
            "category": "TIU",
            "title": "Penalaran Analitis, Tabel Eliminasi & Grafik",
            "summary": "Teknik memetakan syarat posisi/penjadwalan dan membaca tabel/grafik tanpa terjebak satuan.",
            "bullets": [
                "Gunakan Tabel Eliminasi (✓ pasti, ✗ bukan, ? belum pasti): begitu satu baris/kolom memiliki ✓, seluruh sel lain di baris/kolom tersebut otomatis ✗.",
                "Pada soal tabel & grafik: (1) baca PERTANYAAN dulu agar fokus mencari data yang diminta, (2) periksa satuan/tahun/keterangan, (3) hitung dengan teliti.",
                "Untuk soal Optimasi Biaya: cek batas minimal kapasitas & stok armada terlebih dulu — coret paket yang kurang meski harganya paling murah!"
            ],
            "keywords": ["Tabel Eliminasi", "Optimasi Biaya", "Cek Satuan", "Grafik"],
            "ref": "Pejuang ASN · Rangkuman Materi TIU (Hal. 07/07)"
        },
        # --- TKP (6 modules from TKP.pdf) ---
        {
            "id": "pa-mat-tkp-01",
            "category": "TKP",
            "title": "TKP: Anti Radikalisme",
            "summary": "Menolak cara ekstrem/kekerasan dan mengedepankan toleransi, dialog konstruktif, nasionalisme, dan prosedur hukum.",
            "bullets": [
                "Radikalisme ditandai sikap intoleran, fanatik, eksklusif, dan memaksakan kehendak/kekerasan untuk mengubah tatanan negara.",
                "Pendekatan holistik: pendidikan kebangsaan, dialog antaragama, penegakan hukum yang adil & setara, serta pencegahan/deradikalisasi.",
                "Pilih opsi skor 5: toleransi aktif, dialog edukatif/klarifikasi pribadi, lalu lapor melalui jalur resmi/atasan bila sikap tetap mengancam keutuhan NKRI.",
                "Kata kunci: toleransi, menghargai perbedaan, anti-kekerasan, menjaga NKRI, memperkuat karakter nasionalisme."
            ],
            "keywords": ["Toleransi", "Dialog Terbuka", "NKRI", "Lapor Jalur Resmi"],
            "ref": "Pejuang ASN · Rangkuman Materi TKP (Hal. 01/06)"
        },
        {
            "id": "pa-mat-tkp-02",
            "category": "TKP",
            "title": "TKP: Jejaring Kerja",
            "summary": "Membangun kolaborasi harmonis dan sinergis secara horizontal (rekan) maupun vertikal (atasan/mitra).",
            "bullets": [
                "5 poin penting: Kerja Sama, Membangun Hubungan Kerja (hargai pendapat & waktu), Kepemimpinan, Pengorganisasian, dan Mengembangkan Orang Lain.",
                "Jaga komunikasi dua arah, beri umpan balik konstruktif, dan manfaatkan jejaring lintas unit tanpa melangkahi wewenang atasan.",
                "Pilih opsi skor 5: proaktif mengajak kolaborasi, komunikatif, memediasi secara netral berbasis tujuan bersama — bukan bekerja sendiri atau menyalahkan."
            ],
            "keywords": ["Kolaborasi", "Sinergi", "Horizontal & Vertikal", "Komunikatif"],
            "ref": "Pejuang ASN · Rangkuman Materi TKP (Hal. 02/06)"
        },
        {
            "id": "pa-mat-tkp-03",
            "category": "TKP",
            "title": "TKP: Pelayanan Publik",
            "summary": "Memberikan layanan prima (barang, jasa, administratif) sesuai UU No. 25 Tahun 2009 secara inklusif dan taat SOP.",
            "bullets": [
                "5 pilar: Berorientasi Pelayanan (excellent service sesuai SOP), Berorientasi Kualitas, Responsif terhadap aduan, Tidak Diskriminatif, dan Kesadaran K3.",
                "Tidak diskriminatif mencakup status sosial, agama, suku, gender, pandangan politik, profesi, maupun kondisi disabilitas.",
                "Pilih opsi skor 5: sopan, cepat, transparan, adil, proaktif mendampingi warga rentan (lansia/difabel), serta tetap mengikuti standar pelayanan."
            ],
            "keywords": ["UU 25/2009", "SOP", "Inklusif", "Responsif", "Tanpa Diskriminasi"],
            "ref": "Pejuang ASN · Rangkuman Materi TKP (Hal. 03/06)"
        },
        {
            "id": "pa-mat-tkp-04",
            "category": "TKP",
            "title": "TKP: Profesionalisme",
            "summary": "Mutu, tanggung jawab, etos kerja unggul, serta pemisahan tegas antara urusan pribadi dan pekerjaan.",
            "bullets": [
                "5 poin penting: Integritas (kejujuran & kepatuhan), Keuletan (pantang menyerah), Komitmen terhadap Organisasi, Semangat Berprestasi (terus belajar), dan Etos Kerja Unggul.",
                "Tanda profesionalisme: manajemen emosi yang baik, tepat waktu, mencari solusi dari sumber daya yang ada, dan tidak menyalahkan keadaan.",
                "Pilih opsi skor 5: fokus menyelesaikan target dengan kualitas terbaik, proaktif belajar hal baru, dan menjaga akuntabilitas."
            ],
            "keywords": ["Integritas", "Keuletan", "Tepat Waktu", "Akuntabel", "Solutif"],
            "ref": "Pejuang ASN · Rangkuman Materi TKP (Hal. 04/06)"
        },
        {
            "id": "pa-mat-tkp-05",
            "category": "TKP",
            "title": "TKP: Sosial Budaya",
            "summary": "Hidup berdampingan, empati sosial, kepekaan gender & difabilitas, serta manajemen konflik berbasis dialog.",
            "bullets": [
                "4 poin penting: Tanggap Perbedaan Budaya (menghargai adat lokal), Empati Sosial, Interaksi Sosial positif, dan Kepekaan Gender & Difabilitas.",
                "Alur menyikapi konflik budaya: Hargai perbedaan → Dengarkan kedua pihak → Dialog santun mencari titik temu → Rukun kembali & lanjutkan kerja sama.",
                "Pilih opsi skor 5: adaptif dan menghormati kearifan lokal tanpa stereotip, bukan menghindar atau memihak salah satu kelompok."
            ],
            "keywords": ["Keragaman Budaya", "Empati", "Manajemen Konflik", "Inklusi"],
            "ref": "Pejuang ASN · Rangkuman Materi TKP (Hal. 05/06)"
        },
        {
            "id": "pa-mat-tkp-06",
            "category": "TKP",
            "title": "TKP: Adaptasi Teknologi Informasi & Komunikasi (TIK)",
            "summary": "Memanfaatkan teknologi dan AI secara cerdas, bijak, etis, dan terverifikasi untuk mendorong produktivitas kerja.",
            "bullets": [
                "3 fokus: Pencarian informasi valid/reliabel, Kemampuan mengikuti perkembangan teknologi, dan Aktif mempelajari teknologi terbaru (produktivitas, daya saing, inovasi).",
                "Prinsip Saring Sebelum Sharing: (1) Cek sumber resmi, (2) Cek tanggal & faktanya, (3) Bandingkan beberapa sumber, (4) Bagikan hanya yang benar.",
                "Pilih opsi skor 5: adaptif memanfaatkan teknologi resmi (termasuk AI) dengan tetap melakukan verifikasi manusia, menjaga etika/keamanan data, dan membantu rekan beradaptasi."
            ],
            "keywords": ["Saring Sebelum Sharing", "Adaptasi TIK", "Etika AI", "Produktivitas"],
            "ref": "Pejuang ASN · Rangkuman Materi TKP (Hal. 06/06)"
        },
    ]


def dedupe_and_cap(items, category):
    """Deduplicate by normalized stem (+ SVG hash if SVG present) and cap evenly per topic."""
    seen = set()
    by_topic = defaultdict(list)
    for it in items:
        sig = norm_key(it["question"])
        if it.get("svg"):
            sig += "|" + hashlib.sha1(it["svg"].encode("utf-8")).hexdigest()[:12]
        if sig in seen or len(norm_key(it["question"])) < 12:
            continue
        seen.add(sig)
        by_topic[it["topic"]].append(it)

    result = []
    caps = MAX_PER_TOPIC.get(category, {})
    for topic in sorted(by_topic.keys()):
        pool = by_topic[topic]
        cap = caps.get(topic, 110)
        if len(pool) > cap:
            # Evenly spaced sampling so every package is represented
            step = len(pool) / cap
            sampled = [pool[int(i * step)] for i in range(cap)]
        else:
            sampled = pool
        result.extend(sampled)
    return result


REDUPL_PAIRS = (
    ("bersama", "sama"), ("bantu", "membantu"), ("dibuat", "buat"), ("berhati", "hati"),
    ("terus", "menerus"), ("sehari", "hari"), ("bahu", "membahu"), ("bolak", "balik"),
    ("gotong", "royong"), ("laki", "laki"), ("tiap", "tiap"), ("masing", "masing"),
    ("rata", "rata"), ("sama", "sama"), ("orang", "orang"), ("hal", "hal"),
    ("kalimat", "kalimat"), ("kata", "kata"), ("tahun", "tahun"), ("bagian", "bagian"),
    ("jenis", "jenis"), ("langkah", "langkah"), ("salah", "salah"), ("lain", "lain"),
    ("benar", "benar"), ("baik", "baik"), ("sebaik", "baiknya"), ("sekecil", "kecilnya"),
    ("sebesar", "besarnya"), ("sejauh", "jauhnya"), ("berbeda", "beda"), ("bermacam", "macam"),
    ("berulang", "ulang"), ("terburu", "buru"), ("tiba", "tiba"), ("perlahan", "lahan"),
)
_REDUPL_RE = re.compile(
    r"\b(" + "|".join(f"{a}-\\s+{b}" for a, b in REDUPL_PAIRS) + r")\b",
    re.I,
)
_LINE_START_PROTECT = re.compile(
    r"^(?:[•·▪◦\-–]|\(\d+\)|\d+[.)]|[A-Ea-e][.)]|o\s+[A-E]|[PQR]\s*=|Premis\b|Kesimpulan\b|Simpulan\b|Pembahasan\b|Penjelasan\b|Analisis\b|Bobot\b|Langkah\b|Baris\b|Pola\b|Rumus\b|Diketahui\b|Jawaban\b|Pertanyaan\b|Pernyataan\b|Cara\s+cepat|Digabung\b|Kedua\s+pernyataan|Cek\s+setiap|Hitung\b|Cari\b|Catatan\b|Indikator\b|Argumen\b|Jenis\s+soal)",
    re.I,
)


def _normalize_math_unicode(s):
    out = []
    for ch in s:
        cp = ord(ch)
        if 0x1D400 <= cp <= 0x1D7FF:
            out.append(unicodedata.normalize("NFKC", ch))
        else:
            out.append(ch)
    return "".join(out)


def _fix_lost_superscripts(s):
    # 31 = 3; 32 = 9; 33 = 27 pattern
    def _pow_match(m):
        base, exp, rhs = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if exp in (1, 2, 3, 4) and base ** exp == rhs:
            sup = {1: "¹", 2: "²", 3: "³", 4: "⁴"}[exp]
            return f"{base}{sup} = {rhs}"
        return m.group(0)
    s = re.sub(r"\b([2-9])([1-4])\s*=\s*(\d{1,4})\b", _pow_match, s)
    # 12 = 1 pattern specifically for square lists like "12 = 1, 22 = 4, 32 = 9"
    s = re.sub(r"\b12\s*=\s*1\b", "1² = 1", s)
    # Variable square: Y2 = 25, X2 = 16
    s = re.sub(r"\b([XYZxyz])2(?=\s*=)", r"\1²", s)
    return s


def polish_common(text):
    if not text:
        return ""
    s = _normalize_math_unicode(str(text))
    s = clean_pua(s).replace("\t", " ")
    # Collapse consecutive horizontal spaces on every line & strip
    lines = [re.sub(r" {2,}", " ", ln).strip() for ln in s.split("\n")]
    # Join accidental mid-sentence PDF newlines
    joined = []
    for ln in lines:
        if not ln:
            if joined and joined[-1] != "":
                joined.append("")
            continue
        if (
            joined
            and joined[-1] != ""
            and (
                re.search(r"[−+×÷(]$", joined[-1])
                or (
                    not _LINE_START_PROTECT.match(ln)
                    and re.search(r"[a-z0-9,]$", joined[-1])
                    and re.match(r"^[a-z0-9]", ln)
                )
            )
            and not re.match(r"^[PQR]\s*=", joined[-1])
            and not joined[-1].endswith(":")
        ):
            joined[-1] = joined[-1] + " " + ln
        else:
            joined.append(ln)
    s = "\n".join(joined)
    # Fix exact word reduplication broken by line wrap (e.g., "sama- sama" -> "sama-sama")
    s = re.sub(r"\b([A-Za-z]{2,})-\s+(\1)\b", r"\1-\2", s, flags=re.I)
    s = _REDUPL_RE.sub(lambda m: re.sub(r"-\s+", "-", m.group(0)), s)
    # Fix unit slashes & punctuation spacing
    s = re.sub(r"\b(km|m|cm|kg|g|Rp|jam|hari|liter)/\s+", r"\1/", s)
    s = re.sub(r" {0,}\s+([?!,;:])", r"\1", s)
    # Restore clean space after "a : b" ratio only if numeric/single-letter? Keep words tight!
    s = re.sub(r"\(\s+", "(", s)
    s = re.sub(r"\s+\)", ")", s)
    # Fix broken double periods ("C. .", "tidak cukup. .")
    s = re.sub(r"([A-E])\.\s*\.", r"\1.", s)
    s = re.sub(r"\.\s+\.", ".", s)
    # Normalize messy ellipses ("…… ?", ".....")
    s = re.sub(r"…{2,}\s*\??", "...", s)
    s = re.sub(r"\.{4,}", "...", s)
    # Fix period glued right before opening paren ("tepat.(Mengorbankan")
    s = re.sub(r"([.!?])\(", r"\1 (", s)
    # Fix unambiguous lost superscripts
    s = _fix_lost_superscripts(s)
    # Final collapse of horizontal spaces per line
    s = "\n".join(re.sub(r" {2,}", " ", ln).strip() for ln in s.split("\n"))
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s


def polish_question(text, category, topic):
    s = polish_common(text)
    # Clean inline bullets
    s = re.sub(r"(?<!\n)\s*•\s*", "\n• ", s)
    # Clean numbered list items like "1) Kalimat..."
    s = re.sub(r"(?<!\n)\s+(\d\)\s+)", r"\n\1", s)
    # Break after reading/table lead-in instructions
    s = re.sub(
        r"^(Bacalah\s+(?:teks|kutipan|paragraf|wacana|kalimat|pernyataan)[^!\n:]*[!:][ \t]*)(?=\S)",
        r"\1\n\n",
        s,
        flags=re.I,
    )
    s = re.sub(
        r"^((?:Perhatikan|Cermati|Amati)\s+(?:tabel|teks|kutipan|paragraf|kalimat|pernyataan|data|aturan|informasi)[^!\n:.]*[!:.][ \t]*)(?=\S)",
        r"\1\n\n",
        s,
        flags=re.I,
    )
    # Format Perbandingan Kuantitatif P = / Q = / R = cleanly
    if topic == "Perbandingan Kuantitatif" or re.search(r"\bP\s*=\s*.+\bQ\s*=", s):
        s = re.sub(r"(?i)(Diketahui:)\s*", r"\1\n", s)
        s = re.sub(r"(?<!\n)\s+([PQR]\s*=)", r"\n\1", s)
        s = re.sub(r"(?<!\n)\s+(Hubungan\s+[PQR])", r"\n\n\1", s)
    # Format Kecukupan Data Pernyataan (1)/(2) and Pertanyaan cleanly
    if topic == "Kecukupan Data":
        s = re.sub(r"(?<!\n)\s+(Pertanyaan:)", r"\n\n\1", s)
        s = re.sub(r"(?<!\n)\s+(Pernyataan\s*\(1\)\s*:?)", r"\n\n\1", s)
        s = re.sub(r"(?<!\n)\s+(Pernyataan\s*\(2\)\s*:?)", r"\n\1", s)
        s = re.sub(r"(?<!\n)\s+(\(1\)\s+)", r"\n\n\1", s)
        s = re.sub(r"(?<!\n)\s+(\(2\)\s+)", r"\n\1", s)
    # Format Optimasi Biaya "Pernyataan:/Ketentuan:/Syarat:" block
    if topic == "Optimasi Biaya":
        s = re.sub(r"(?<!\n)\s+((?:Pernyataan|Ketentuan|Syarat)\s*:)", r"\n\n\1", s)
        s = re.sub(r"(?<!\n)\s+((?:Pilihan|Kombinasi|Susunan)\s+yang\s+(?:tepat|paling))", r"\n\n\1", s)
    # Separate final question/task sentence from preceding passage/scenario (>= 110 chars)
    q_triggers = (
        r"(?:Pertanyaannya(?:\s+adalah)?|Pertanyaan:|Berdasarkan\s+(?:teks|paragraf|kutipan|kasus|narasi|data|tabel|informasi|ilustrasi)|"
        r"Tindakan\s+(?:Anda|yang)|Sikap\s+(?:Anda|yang|bela\s+negara|integritas)|Langkah\s+(?:Anda|yang)|Peran\s+Anda|"
        r"Manakah\s+(?:pernyataan|kalimat|informasi|pilihan|opsi|kesimpulan|simpulan)|"
        r"Kesimpulan\s+yang|Simpulan\s+yang|Urutan\s+(?:yang|kegiatan|dari)|"
        r"Nilai\s+suku\s+ke-|Bilangan\s+pada\s+suku\s+ke-|Angka\s+pada\s+urutan\s+ke-|Nilai\s+[A-Z]\s+adalah|"
        r"Ide\s+pokok|Gagasan\s+utama|Kalimat\s+utama|Kalimat\s+yang\s+(?:paling|tidak|sesuai|efektif)|"
        r"Pernyataan\s+yang\s+(?:paling\s+)?tepat|Dari\s+(?:perspektif|narasi|kutipan|teks|ilustrasi)|"
        r"Alasan\s+yang\s+paling|Penilaian\s+yang\s+paling|Berapakah\s+|Siapakah\s+|Apakah\s+)"
    )
    def _split_q(m):
        if m.start(2) < 95:
            return m.group(0)
        return m.group(1) + "\n\n" + m.group(2)
    s = re.sub(r"([.!?\"])\s+(" + q_triggers + r")", _split_q, s)
    # Clean trailing spaces & duplicate blank lines
    s = "\n".join(re.sub(r" {2,}", " ", ln).strip() for ln in s.split("\n"))
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s


def polish_option(text):
    s = polish_common(text)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\.\s*\.$", ".", s)
    return s


def polish_explanation(text, category):
    s = polish_common(text)
    # Put major section headings on their own paragraph
    headings = (
        r"(?:Penjelasan|Pembahasan|Bobot\s+Nilai|Analisis\s+Opsi|Analisis\s+Pernyataan|"
        r"Diketahui|Pola|Rumus|Cara\s+cepat|Kesimpulan|Kedua\s+pernyataan\s+digabungkan|"
        r"Digabung\s*\(1\)\s*dan\s*\(2\)|Cek\s+setiap\s+pilihan|Indikator)"
    )
    s = re.sub(r"(?<!\n)\s+(" + headings + r"\s*:)", r"\n\n\1", s)
    # Separate inline "Jawaban: X. ..." from immediate prose start ONLY when next word is Capitalized sentence start
    s = re.sub(
        r"^((?:Jawaban(?:\s+(?:Tepat|Benar|Akhir))?:\s*[A-E](?:\.[^\n.!?]{0,120}[.!?]|\b[^\n]{0,100})))\s+(?=(?:Hitung|Bilangan|Setiap|Urutkan|Langkah|Premis|Kalimat|Dari|Untuk|Karena|Pola|Rumus|Cek|Soal|Menilai|Menguji)\b)",
        r"\1\n\n",
        s,
    )
    # Structured step / row / premise / statement labels on new lines
    s = re.sub(r"(?<!\n)\s+(Langkah\s+\d+[,:])", r"\n\n\1", s)
    s = re.sub(r"(?<!\n)\s+(Baris\s+\d+\s*:)", r"\n\1", s)
    s = re.sub(r"(?<!\n)\s+(Premis\s+\d+\s*:)", r"\n\1", s)
    s = re.sub(r"(?<!\n)\s+(Pernyataan\s*\([12]\)\s*:)", r"\n\n\1", s)
    # Convert sub-bullet markers "o " -> "• " on new lines
    s = re.sub(r"(?m)^o\s+(?=[A-Z0-9])", "• ", s)
    s = re.sub(r"(?<!\n)\s+o\s+(?=(?:[A-E]\s*\(|Paragraf|Kalimat|Dari|Pernyataan|Pilihan|Teks|Opsi))", "\n• ", s)
    s = re.sub(r"(?<!\n)\s+•\s+", "\n• ", s)
    # Break TKP option score lines cleanly
    if category == "TKP":
        s = re.sub(r"(?<!\n)\s+([A-E]\s*\(\s*Skor\s*[:=]?\s*[1-5]\s*\)\s*:?)", r"\n\1", s, flags=re.I)
        s = re.sub(r"(?<!\n)\s+(\([A-E]\)\s+)", r"\n\1", s)
        s = re.sub(r"(?<!\n)\s+([a-eA-E]\.\s+)(?=[^\n]{15,}(?:Skor|Poin))", r"\n\1", s)
    else:
        # Break lettered option analysis lines cleanly (only after section header)
        for marker in ("Penjelasan:", "Pembahasan:", "Cek setiap pilihan:", "Analisis Opsi:"):
            pos = s.find(marker)
            if pos != -1:
                head = s[: pos + len(marker)]
                tail = s[pos + len(marker) :]
                tail = re.sub(r"(?<!\n)\s+([a-eA-E]\.\s+)(?=[A-Z“\"])", r"\n\1", tail)
                s = head + tail
                break
    # Clean final line spaces and blank lines
    s = "\n".join(re.sub(r" {2,}", " ", ln).strip() for ln in s.split("\n"))
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s


def assign_ids(items, category):
    out = []
    for idx, it in enumerate(items, start=1):
        ordered = {
            "id": f"PA-{category}-{idx:04d}",
            "category": category,
            "topic": it["topic"],
            "difficulty": it["difficulty"],
            "question": polish_question(it["question"], category, it["topic"]),
        }
        if it.get("svg"):
            ordered["svg"] = it["svg"]
        ordered["options"] = [polish_option(o) for o in it["options"]]
        if category == "TKP":
            ordered["scores"] = it["scores"]
        else:
            ordered["answer"] = it["answer"]
        if it.get("fixedOptions"):
            ordered["fixedOptions"] = True
        ordered["explanation"] = polish_explanation(it["explanation"], category)
        ordered["ref"] = it["ref"]
        ordered["source"] = "pejuang_asn"
        out.append(ordered)
    return out


def shrink_to_budget(items, category, max_bytes=MAX_FILE_BYTES):
    """If JSON exceeds Vercel-friendly budget, trim largest topics evenly until under budget."""
    while True:
        payload = json.dumps(items, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(payload) <= max_bytes:
            return items, payload
        # Trim 10% from the largest topic
        counts = Counter(x["topic"] for x in items)
        biggest_topic, cnt = counts.most_common(1)[0]
        target = max(40, int(cnt * 0.9))
        kept = []
        pool = [x for x in items if x["topic"] == biggest_topic]
        step = len(pool) / target
        chosen_ids = {pool[int(i * step)]["id"] for i in range(target)}
        for x in items:
            if x["topic"] != biggest_topic or x["id"] in chosen_ids:
                kept.append(x)
        items = assign_ids(kept, category)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    if not os.path.exists(ZIP1) or not os.path.exists(ZIP2):
        print("ERROR: Pejuang ASN ZIP files not found in /home/ericko/Documents/casn/", file=sys.stderr)
        sys.exit(1)

    twk_raw, tiu_raw, tkp_raw = [], [], []
    with zipfile.ZipFile(ZIP1) as zf:
        all_names = sorted(zf.namelist())

        # ---- TWK ----
        print("Parsing TWK...")
        for fn in all_names:
            if not fn.startswith(PREFIX + "TWK/") or not fn.lower().endswith(".pdf"):
                continue
            rel = fn[len(PREFIX) :]
            base = os.path.basename(fn)
            if rel.startswith("TWK/Nasionalisme/"):
                twk_raw.extend(parse_standard_pdf(zf, rel, "TWK", "Nasionalisme", f"Pejuang ASN · TWK — Nasionalisme ({base.replace('.pdf','')})"))
            elif rel.startswith("TWK/Integritas/"):
                twk_raw.extend(parse_standard_pdf(zf, rel, "TWK", "Integritas", f"Pejuang ASN · TWK — Integritas ({base.replace('.pdf','')})"))
            elif rel.startswith("TWK/Bela Negara/"):
                twk_raw.extend(parse_standard_pdf(zf, rel, "TWK", "Bela Negara", f"Pejuang ASN · TWK — Bela Negara ({base.replace('.pdf','')})"))
            elif rel.startswith("TWK/Empat Konsensus Kebangsaan/"):
                twk_raw.extend(parse_standard_pdf(zf, rel, "TWK", "Empat Konsensus Kebangsaan", f"Pejuang ASN · TWK — Empat Konsensus ({base.replace('.pdf','')})"))
            elif rel.startswith("TWK/Bahasa Indonesia/"):
                twk_raw.extend(parse_bahasa_indonesia_pdf(zf, rel, f"Pejuang ASN · TWK — Bahasa Indonesia ({base.replace('.pdf','')})"))

        fr_items = parse_rekap_fr_pdf(zf)
        print(f"  TWK Rekap FR extracted: {len(fr_items)}")
        twk_raw.extend(fr_items)
        print(f"  TWK raw total: {len(twk_raw)} | by topic: {dict(Counter(x['topic'] for x in twk_raw))}")

        # ---- TKP ----
        print("Parsing TKP...")
        tkp_map = {
            "Anti Radikalisme.pdf": "Anti Radikalisme",
            "Jejaring Kerja.pdf": "Jejaring Kerja",
            "Pelayanan Publik.pdf": "Pelayanan Publik",
            "Profesionalisme.pdf": "Profesionalisme",
            "Sosial Budaya.pdf": "Sosial Budaya",
            "TIK.pdf": "Teknologi Informasi & Komunikasi",
        }
        for fname, topic in tkp_map.items():
            got = parse_tkp_pdf(zf, f"TKP/{fname}", topic)
            print(f"  TKP {topic}: {len(got)}")
            tkp_raw.extend(got)
        print(f"  TKP raw total: {len(tkp_raw)}")

        # ---- TIU ----
        print("Parsing TIU...")
        for fn in all_names:
            if not fn.startswith(PREFIX + "TIU/") or not fn.lower().endswith(".pdf"):
                continue
            rel = fn[len(PREFIX) :]
            base = os.path.basename(fn)
            if rel.startswith("TIU/ANALISIS DAN TABEL/"):
                tiu_raw.extend(parse_analisis_tabel_pdf(zf, rel, f"Pejuang ASN · TIU — Analitis & Tabel ({base.replace('.pdf','')})"))
            elif rel.startswith("TIU/SILOGISME/"):
                tiu_raw.extend(parse_standard_pdf(zf, rel, "TIU", "Silogisme", f"Pejuang ASN · TIU — Silogisme ({base.replace('.pdf','')})"))
            elif rel.startswith("TIU/PERBANDINGAN KUANTITATIF/"):
                tiu_raw.extend(parse_standard_pdf(zf, rel, "TIU", "Perbandingan Kuantitatif", f"Pejuang ASN · TIU — Perbandingan Kuantitatif ({base.replace('.pdf','')})"))
            elif rel.startswith("TIU/PENALARAN INDUKTIF/"):
                tiu_raw.extend(parse_standard_pdf(zf, rel, "TIU", "Penalaran Induktif (Argumen)", f"Pejuang ASN · TIU — Penalaran Induktif ({base.replace('.pdf','')})"))
            elif rel.startswith("TIU/KECUKUPAN DATA/"):
                tiu_raw.extend(parse_kecukupan_data_pdf(zf, rel, f"Pejuang ASN · TIU — Kecukupan Data ({base.replace('.pdf','')})"))

        hc2 = parse_hitung_cepat_2(zf)
        print(f"  TIU Hitung Cepat 2: {len(hc2)}")
        tiu_raw.extend(hc2)

        opt_b = parse_optimasi_biaya(zf)
        print(f"  TIU Optimasi Biaya: {len(opt_b)}")
        tiu_raw.extend(opt_b)

        deret1 = parse_deret_tabel_book_1(zf)
        print(f"  TIU Deret Angka Tabel (SVG): {len(deret1)}")
        tiu_raw.extend(deret1)

        print(f"  TIU raw total: {len(tiu_raw)} | by topic: {dict(Counter(x['topic'] for x in tiu_raw))}")

    # Deduplicate, cap, assign IDs, enforce Vercel byte budget
    final_data = {}
    sizes = {}
    for cat, raw_list in (("TWK", twk_raw), ("TIU", tiu_raw), ("TKP", tkp_raw)):
        curated = assign_ids(dedupe_and_cap(raw_list, cat), cat)
        curated, payload = shrink_to_budget(curated, cat)
        out_path = os.path.join(OUT_DIR, f"{cat.lower()}.json")
        with open(out_path, "wb") as f:
            f.write(payload)
        final_data[cat] = curated
        sizes[cat] = len(payload)
        print(f"Wrote {out_path}: {len(curated)} soal ({len(payload)/1024:.1f} KB)")

    materi = build_materi_modules()
    materi_bytes = json.dumps(materi, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(os.path.join(OUT_DIR, "materi.json"), "wb") as f:
        f.write(materi_bytes)
    print(f"Wrote materi.json: {len(materi)} modules ({len(materi_bytes)/1024:.1f} KB)")

    topics_summary = {}
    for cat in ("TWK", "TIU", "TKP"):
        tc = Counter(q["topic"] for q in final_data[cat])
        topics_summary[cat] = [{"topic": t, "count": tc[t]} for t in sorted(tc.keys())]

    meta = {
        "name": "Pejuang ASN — SKD CPNS 2026",
        "source": "Paket Materi + Soal + Pembahasan SKD CPNS by PejuangAsn & Rangkuman Materi Lengkap TIU TWK TKP",
        "regulation": "KepmenPANRB No. 674 Tahun 2026",
        "totalQuestions": sum(len(v) for v in final_data.values()),
        "counts": {cat: len(final_data[cat]) for cat in ("TWK", "TIU", "TKP")},
        "topics": topics_summary,
        "materiCount": len(materi),
        "fileSizesKB": {k: round(v / 1024, 1) for k, v in sizes.items()},
        "skippedNotes": [
            "TIU/FIGURAL (4 PDF): soal bergantung pada gambar raster tersemat — gunakan Generator Figural Matriks 3×3 SVG pada Latihan Fokus.",
            "TIU/HITUNG CEPAT paket 3–11 & 1: ekspresi pecahan tertanam sebagai gambar raster (bukan teks) sehingga hanya paket 2 (teks murni) yang diimpor.",
            "TWK/Rekap FR Kedinasan: file '35 Soal Rekap FR .pdf' merupakan duplikat tanpa kunci dari '35 Jawaban Rekap FR.pdf'."
        ],
    }
    meta_path = os.path.join(OUT_DIR, "meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"Wrote {meta_path}: total={meta['totalQuestions']} soal | counts={meta['counts']}")


if __name__ == "__main__":
    main()
