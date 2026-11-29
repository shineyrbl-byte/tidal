"""Assemble the Tidal demo: live recording (practice mode, simulated chest) + title/problem/how/validation/outro cards +
voiceover (macOS `say`) + burned-in captions + .srt -> video/tidal-demo.mp4 (1920x1080).
Run from the repo root after `node video/capture.mjs` and generating vo*.aiff from video/lines.txt."""
import json
import os
import re
import subprocess

from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
VX, VY, VW, VH = 233, 14, 1454, 864
GAP = 0.6
SUP = "/System/Library/Fonts/Supplemental/"
FB, F, SERIF, SERIF_B, SERIF_I = SUP + "Arial Bold.ttf", SUP + "Arial Unicode.ttf", SUP + "Georgia.ttf", SUP + "Georgia Bold.ttf", SUP + "Georgia Italic.ttf"
font = lambda p, s: ImageFont.truetype(p, s)
dur = lambda f: float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))
run = lambda args: subprocess.run(args, check=True, capture_output=True)

NAVY, NAVY2, PAPER, HL, INK2, GREEN, RED = (7, 38, 50), (14, 66, 82), "#e6f4f2", "#7fe0d0", "#b9d6d4", "#6fd69c", "#ff7aa8"
EMBER = "#7fe0d0"
GOLD = "#ffd166"

lines = [l.strip() for l in open("video/lines.txt") if l.strip()]
marks = json.load(open("video/marks.json"))
frames = json.load(open("video/raw/frames.json"))
vo = [dur(f"video/vo{i + 1:02}.aiff") for i in range(len(lines))]
scene = [d + GAP for d in vo]
os.makedirs("video/seg", exist_ok=True)
os.makedirs("video/panels", exist_ok=True)


def bg(d):
    for y in range(H):
        k = y / H
        d.line([(0, y), (W, y)], fill=tuple(int(NAVY[i] + (NAVY2[i] - NAVY[i]) * k) for i in range(3)))


def wrap(d, text, f, maxw):
    out, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= maxw:
            cur = t
        else:
            out.append(cur)
            cur = w
    out.append(cur)
    return out


def center(d, txt, f, y, col):
    d.text(((W - d.textlength(txt, font=f)) / 2, y), txt, font=f, fill=col)


def caption_text(line):
    return (line.replace("seven hundred thousand", "700,000").replace("fifty-four", "54").replace("Fifty-five", "55").replace("fifty or more", "50 or more")
            .replace("thirty-five", "35").replace("thirty-six", "36").replace("two hundred and eight", "208").replace("zero point two", "0.2"))


def chunks(line):
    parts = [p.strip() for p in re.split(r"(?<=[.!?:])\s+", caption_text(line)) if p.strip()]
    merged = []
    for p in parts:
        if merged and len(merged[-1]) + len(p) < 100:
            merged[-1] += " " + p
        else:
            merged.append(p)
    return merged


def caption_band(d, title, text):
    d.text((40, 906), title.upper(), font=font(FB, 26), fill=HL)
    fc = font(F, 42)
    for i, l in enumerate(wrap(d, text, fc, W - 80)[:3]):
        d.text((40, 948 + i * 54), l, font=fc, fill="#ffffff")


def caption_panel(path, title, text):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    d.rounded_rectangle([VX - 6, VY - 6, VX + VW + 6, VY + VH + 6], radius=18, fill="#000000", outline="#2b6a78", width=3)
    caption_band(d, title, text)
    c.save(path)


def logo(d, cx, cy, s):
    """The Tidal mark: two breathing waves and a sun."""
    k = s / 64
    d.rounded_rectangle([cx - 32 * k, cy - 32 * k, cx + 32 * k, cy + 32 * k], radius=14 * k, fill="#062631")
    import math
    for yoff, col, wd in [(6, "#7fe0d0", 5), (16, "#2bb3a3", 3)]:
        pts = [(cx - 24 * k + t * k, cy + yoff * k - 5 * k * math.sin(t / 48 * 4 * math.pi)) for t in range(0, 49, 2)]
        d.line(pts, fill=col, width=max(2, int(wd * k)), joint="curve")
    d.ellipse([cx - 17 * k, cy - 19 * k, cx - 7 * k, cy - 9 * k], fill=GOLD)


def card_title(path, size=(W, H)):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    logo(d, W / 2, 300, 170)
    center(d, "Tidal", font(FB, 150), 420, "#ffffff")
    center(d, "count a child's breathing with any phone camera", font(SERIF_I, 54), 610, PAPER)
    center(d, "Contactless pneumonia screening aid · WHO fast-breathing thresholds · offline", font(F, 36), 720, INK2)
    center(d, "GenHacks 2026 · Healthcare & Environmental", font(F, 30), 930, HL)
    if size != (W, H):
        c = c.resize(size, Image.LANCZOS)
    c.save(path)


def card_problem(path, caption):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    d.text((140, 70), "Fast breathing: the frontline sign of pneumonia", font=font(FB, 56), fill="#ffffff")
    d.rounded_rectangle([140, 190, 900, 520], radius=20, fill="#062631", outline="#2b6a78", width=3)
    d.text((180, 220), "700,000+", font=font(FB, 96), fill=EMBER)
    d.text((180, 345), "children under 5 die of", font=font(F, 36), fill=PAPER)
    d.text((180, 395), "pneumonia every year", font=font(F, 36), fill=PAPER)
    d.text((180, 460), "UNICEF", font=font(F, 26), fill=INK2)
    d.rounded_rectangle([960, 190, W - 140, 520], radius=20, fill="#062631", outline="#2b6a78", width=3)
    d.text((1000, 215), "WHO fast breathing", font=font(FB, 36), fill="#ffffff")
    for k, (age, thr) in enumerate([("under 2 months", "≥ 60 /min"), ("2 to 11 months", "≥ 50 /min"), ("1 to 5 years", "≥ 40 /min")]):
        d.text((1000, 285 + k * 70), age, font=font(F, 36), fill=PAPER); d.text((1460, 285 + k * 70), thr, font=font(FB, 36), fill=GOLD)
    d.rounded_rectangle([140, 560, W - 140, 820], radius=20, fill="#062631", outline="#2b6a78", width=3)
    d.text((180, 590), "Counted by eye for 60 seconds", font=font(FB, 42), fill="#ffffff")
    d.text((180, 655), "Small children breathe fast and irregularly. UNICEF's ARIDA programme searched", font=font(F, 32), fill=PAPER)
    d.text((180, 700), "for automated counters, and the devices it trialled are hardware strapped to the child.", font=font(F, 32), fill=PAPER)
    caption_band(d, "The problem", caption)
    c.save(path)


def card_eval(path, caption):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    d.text((140, 70), "Bench-tested before anyone trusts it", font=font(FB, 56), fill="#ffffff")
    d.text((140, 150), "208 synthetic 60 s videos · rates 24–74 /min · noise, flicker, shake, irregular breathing, movement", font=font(F, 30), fill=INK2)
    stats = [("0.2 /min", "average error"), ("100%", "of results shown were correct"), ("0 / 240", "dangerous misses (fast called normal)"), ("100%", "of 'child moved' runs → count again")]
    for i, (big, lbl) in enumerate(stats):
        x, y = 140 + (i % 2) * 830, 230 + (i // 2) * 270
        d.rounded_rectangle([x, y, x + 790, y + 235], radius=22, fill="#062631", outline="#2b6a78", width=3)
        d.text((x + 40, y + 30), big, font=font(FB, 100), fill=GREEN if i == 2 else EMBER)
        d.text((x + 44, y + 165), lbl, font=font(F, 32), fill=PAPER)
    d.text((140, 800), "Synthetic, not clinical. Next: expert video panel, as in UNICEF ARIDA.", font=font(SERIF_I, 32), fill=GOLD)
    caption_band(d, "Validation", caption)
    c.save(path)


def card_build(path, caption):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    d.text((140, 70), "How the camera counts breaths", font=font(FB, 62), fill="#ffffff")
    rows = [("1 · Frames", "96×72 grayscale, brightness-normalised (cancels lighting flicker)"),
            ("2 · Motion", "36 blocks over the chest: vertical optical flow against a keyframe"),
            ("3 · Stabilise", "subtract camera shake measured in blocks outside the chest box"),
            ("4 · Fuse", "PCA picks the most rhythmic motion · band-pass 9–96 breaths/min"),
            ("5 · Count twice", "spectral peak + breath-by-breath count, must agree"),
            ("6 · Decide", "quality + movement check → WHO rules, or 'count again'")]
    y = 190
    for a, b in rows:
        d.text((150, y), a, font=font(FB, 36), fill=HL)
        d.text((560, y + 2), b, font=font(F, 31), fill="#e6f4f2")
        y += 104
    caption_band(d, "How it's built", caption)
    c.save(path)


def card_outro(path):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    logo(d, W / 2, 230, 120)
    center(d, "Tidal", font(FB, 110), 330, "#ffffff")
    center(d, "tidal-psi.vercel.app", font(F, 52), 500, HL)
    center(d, "github.com/shineyrbl-byte/tidal", font(F, 38), 585, PAPER)
    center(d, "Screening aid for trained health workers · not a diagnostic device", font(F, 32), 740, INK2)
    center(d, "Every breath counts.", font(SERIF_I, 44), 820, PAPER)
    c.save(path)


def still_mp4(png, seconds, out):
    run(["ffmpeg", "-y", "-loop", "1", "-t", f"{seconds:.3f}", "-i", png, "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "18", out])


def rec_mp4(a, b, seconds, out):
    """Frames from recording time a..b, sped up to fit `seconds` if longer, last frame held if shorter."""
    t0 = marks["t0"]
    keep = [f for f in frames if a <= f["t"] - t0 <= b]
    before = [f for f in frames if f["t"] - t0 < a]
    if before:
        keep = [dict(before[-1], t=t0 + a)] + keep
    lst = "video/seg/list.txt"
    with open(lst, "w") as fh:
        for i, f in enumerate(keep):
            nxt = keep[i + 1]["t"] if i + 1 < len(keep) else t0 + b
            fh.write(f"file '../raw/{os.path.basename(f['name'])}'\nduration {max(0.001, nxt - f['t']):.4f}\n")
        fh.write(f"file '../raw/{os.path.basename(keep[-1]['name'])}'\n")
    speed = max(1.0, (b - a) / seconds)
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-vf",
         f"setpts=PTS/{speed:.4f},fps=30,scale={VW}:{VH}:force_original_aspect_ratio=decrease,pad={VW}:{VH}:(ow-iw)/2:(oh-ih)/2:color=0xf3faf9,tpad=stop_mode=clone:stop_duration={seconds:.3f},format=yuv420p",
         "-t", f"{seconds:.3f}", "-c:v", "libx264", "-crf", "18", out])
    return speed


def rec_scene(i, title, a, b):
    seconds = scene[i]
    speed = rec_mp4(a, b, seconds, f"video/seg/rec{i}.mp4")
    if speed > 1.3:
        title += f" · {speed:.1f}× speed"
    parts = chunks(lines[i]); total = sum(len(p) for p in parts)
    lst = f"video/seg/cap{i}.txt"
    with open(lst, "w") as fh:
        t = 0
        for j, p in enumerate(parts):
            span = vo[i] * len(p) / total if j < len(parts) - 1 else seconds - t
            png = f"video/panels/{i:02}_{j}.png"
            caption_panel(png, title, p)
            fh.write(f"file '../panels/{os.path.basename(png)}'\nduration {span:.3f}\n")
            t += span
        fh.write(f"file '../panels/{os.path.basename(png)}'\n")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-i", f"video/seg/rec{i}.mp4", "-filter_complex",
         f"[0:v]fps=30,format=yuv420p[bg];[bg][1:v]overlay={VX}:{VY}:shortest=1,format=yuv420p", "-t", f"{seconds:.3f}",
         "-c:v", "libx264", "-crf", "18", f"video/seg/s{i}.mp4"])


if __name__ == "__main__":
    m = marks
    card_title("video/panels/title.png"); still_mp4("video/panels/title.png", scene[0], "video/seg/s0.mp4")
    card_problem("video/panels/problem.png", "Counting a small child's breathing by eye for a full minute is hard.")
    still_mp4("video/panels/problem.png", scene[1], "video/seg/s1.mp4")
    rec_scene(2, "1 · Age and danger signs (WHO)", m["age"], m["modes"])
    rec_scene(3, "2 · Four ways to count", m["modes"], m["measure"])
    rec_scene(4, "3 · Camera count (practice mode: simulated chest)", m["measure"], m["result"])
    rec_scene(5, "4 · WHO result", m["result"], m["result"] + 8.5)  # stop before Save
    rec_scene(6, "Danger signs: refer urgently", m["refer"], m["tap"])
    rec_scene(7, "Tap to count", m["tap"], m["history"])
    rec_scene(8, "History and follow-up", m["history"], m["end"])
    card_build("video/panels/build.png", "No AI model to download: signal processing, on the phone."); still_mp4("video/panels/build.png", scene[9], "video/seg/s9.mp4")
    card_eval("video/panels/eval.png", "Synthetic bench, honest scope."); still_mp4("video/panels/eval.png", scene[10], "video/seg/s10.mp4")
    card_outro("video/panels/outro.png"); still_mp4("video/panels/outro.png", scene[11] + 1.5, "video/seg/s11.mp4")
    N = 12

    with open("video/seg/all.txt", "w") as fh:
        for i in range(N):
            fh.write(f"file 's{i}.mp4'\n")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", "video/seg/all.txt", "-c", "copy", "video/seg/video.mp4"])

    starts = [sum(scene[:i]) for i in range(N)]
    END = sum(scene) + 1.5
    inputs, filt = [], []
    for i in range(N):
        inputs += ["-i", f"video/vo{i + 1:02}.aiff"]
        delay = int(round((starts[i] + 0.25) * 1000))
        filt.append(f"[{i}:a]aresample=44100,adelay={delay}|{delay}[a{i}]")
    filt.append("".join(f"[a{i}]" for i in range(N)) + f"amix=inputs={N}:normalize=0,apad,atrim=0:{END:.3f}[aout]")
    run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(filt), "-map", "[aout]", "-ac", "2", "video/voice.wav"])
    run(["ffmpeg", "-y", "-i", "video/seg/video.mp4", "-i", "video/voice.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy",
         "-c:a", "aac", "-b:a", "160k", "-t", f"{END:.3f}", "-movflags", "+faststart", "video/tidal-demo.mp4"])

    def ts(x):
        ms = int(round(x * 1000)); return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
    with open("video/tidal-demo.srt", "w") as fh:
        k = 1
        for i in range(N):
            parts = chunks(lines[i]); total = sum(len(p) for p in parts); t = starts[i] + 0.25
            for p in parts:
                span = vo[i] * len(p) / total
                fh.write(f"{k}\n{ts(t)} --> {ts(t + span)}\n{p}\n\n"); k += 1; t += span
    card_title("video/thumbnail.png", (1280, 720))
    print(f"done: {END:.1f}s")
