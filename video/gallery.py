"""Devpost gallery (3:2, 1800x1200) from the recorded live run + video cards -> ~/Downloads/tidal-N-*.png"""
import os, importlib.util
from PIL import Image, ImageDraw
spec = importlib.util.spec_from_file_location("b", "video/build.py"); b = importlib.util.module_from_spec(spec); spec.loader.exec_module(b)
GW, GH = 1800, 1200
OUT = os.path.expanduser("~/Downloads")
m = b.marks; fr = b.frames; t0 = m["t0"]
def frame(k, d):
    t = t0 + m[k] + d
    return Image.open(min(fr, key=lambda x: abs(x["t"] - t))["name"])
def panel(name, kicker, title, sub, img):
    c = Image.new("RGB", (GW, GH)); d = ImageDraw.Draw(c)
    for y in range(GH):
        k = y / GH; d.line([(0, y), (GW, y)], fill=tuple(int(b.NAVY[i] + (b.NAVY2[i] - b.NAVY[i]) * k) for i in range(3)))
    d.text((70, 52), kicker.upper(), font=b.font(b.FB, 28), fill=b.HL)
    d.text((70, 92), title, font=b.font(b.FB, 56), fill="#ffffff")
    for i, l in enumerate(b.wrap(d, sub, b.font(b.F, 30), GW - 140)[:2]):
        d.text((70, 172 + i * 40), l, font=b.font(b.F, 30), fill=b.INK2)
    box = (GW - 140, GH - 290); im = img.copy(); im.thumbnail(box, Image.LANCZOS)
    x, y = (GW - im.width) // 2, 265 + (box[1] - im.height) // 2
    d.rounded_rectangle([x - 8, y - 8, x + im.width + 8, y + im.height + 8], radius=16, fill="#000000", outline="#2b6a78", width=3)
    c.paste(im, (x, y)); c.save(f"{OUT}/tidal-{name}.png")
def card(fn, path, out, *args):
    fn(path, *args) if args else fn(path)
    im = Image.open(path).resize((1800, 1012), Image.LANCZOS)
    c = Image.new("RGB", (GW, GH), b.NAVY); c.paste(im, (0, 94)); c.save(f"{OUT}/tidal-{out}.png")
card(b.card_title, "video/panels/title.png", "1-cover")
card(b.card_problem, "video/panels/problem.png", "2-problem", "Counting a small child's breathing by eye for a full minute is hard.")
panel("3-danger", "WHO checklist", "Age, then danger signs first", "Any danger sign means refer urgently, whatever the breathing rate, and a recount can never downgrade it.", frame("danger", 2.2))
panel("4-measure", "Contactless", "Point the camera, count for one minute", "Live breathing wave, a mark on every breath, signal quality. Practice mode shown: simulated chest at 54/min.", frame("measure", 30))
panel("5-result", "WHO result", "55/min in a 2–11-month-old: fast breathing", "Both estimates agree, good signal. The WHO action, the follow-up, and every reason behind it.", frame("result", 2))
panel("6-refer", "Danger signs", "Chest indrawing: refer urgently", "Severe signs override the breathing count.", frame("refer", 5.2))
panel("7-tap", "No camera?", "Tap once for every breath", "A manual fallback and cross-check, using the same WHO rules.", frame("tap", 26.2))
panel("8-history", "Follow-up", "Checks saved on the phone, with follow-up dates", "Nothing is uploaded. Treat-and-follow-up children get a 3-day reminder.", frame("history", 2))
card(b.card_build, "video/panels/build.png", "9-how-it-works", "No AI model to download: signal processing, on the phone.")
card(b.card_eval, "video/panels/eval.png", "10-validation", "Synthetic bench, honest scope.")
print("ok")
