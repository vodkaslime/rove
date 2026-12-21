"""Rove artwork pipeline: original 64 x 40 pixel companions.

Run with Python 3 and Pillow. PNG masters and the self-contained Client payload
are deterministic. --preview writes an inspection board outside the package.
"""

import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
WIDTH, HEIGHT = 64, 40

# Values are material/light roles, not per-pixel noise. Each coat uses 16 inks.
PALETTES = {
    "tuxedo": {
        "ink": "#111326", "deep": "#252b43", "shade": "#38415b",
        "fur": "#505d79", "lit": "#74889f", "rim": "#b1c6d4",
        "muzzle": "#bacbd1", "white": "#e1fcf3",
        "metal": "#27354b", "steel": "#4b7086",
        "neon": "#46e8e3", "glint": "#c6fff3", "circuit": "#238eaa",
        "pink": "#e95baf", "plum": "#8a426d", "gold": "#f4c779",
    },
    "ginger": {
        "ink": "#21182b", "deep": "#402c42", "shade": "#6d414a",
        "fur": "#a56758", "lit": "#d79b76", "rim": "#f3c99c",
        "muzzle": "#e8c9b1", "white": "#fff0ca",
        "metal": "#29384a", "steel": "#557585",
        "neon": "#4fe8db", "glint": "#d0fff1", "circuit": "#278e9c",
        "pink": "#f4669d", "plum": "#963d6f", "gold": "#ffcc6b",
    },
    "cream": {
        "ink": "#28263f", "deep": "#504460", "shade": "#84758e",
        "fur": "#c0b6c5", "lit": "#e1dce4", "rim": "#fcf4eb",
        "muzzle": "#fcf4eb", "white": "#ffffff",
        "metal": "#454259", "steel": "#7f839b",
        "neon": "#b478f4", "glint": "#f2d9ff", "circuit": "#7852b4",
        "pink": "#ef629f", "plum": "#9f477f", "gold": "#faaf6a",
    },

}


class Pixels:
    def __init__(self, image, palette, dy=0):
        self.draw = ImageDraw.Draw(image)
        self.palette, self.dy = palette, dy

    def box(self, x, y, w, h, ink):
        self.draw.rectangle((x, y + self.dy, x + w - 1, y + h - 1 + self.dy), fill=self.palette[ink])

    def shape(self, points, ink):
        self.draw.polygon([(x, y + self.dy) for x, y in points], fill=self.palette[ink])

    def line(self, points, ink, width=1):
        self.draw.line([(x, y + self.dy) for x, y in points], fill=self.palette[ink], width=width)


def leg(image, palette, hip, knee, ankle, far=False, mechanical=False):
    p = Pixels(image, palette)
    hx, hy = hip
    kx, ky = knee
    ax, ay = ankle
    # Articulated thigh, shin and planted toe. Far limbs stay in cool shadow.
    p.line([hip, knee, (ax, ay - 1)], "ink", 6)
    p.line([hip, knee, (ax, ay - 1)], "deep" if far else "fur", 4)
    if not far:
        p.line([(hx, hy), (kx, ky), (ax, ay - 1)], "lit", 1)
    p.box(ax - 2, ay - 1, 6, 3, "ink")
    p.box(ax - 1, ay - 1, 4, 2, "shade" if far else "lit")
    if mechanical:
        p.box(kx - 1, ky - 1, 3, 3, "metal")
        p.box(kx, ky, 1, 1, "circuit" if far else "neon")
        p.box(ax - 1, ay - 3, 3, 1, "circuit" if far else "neon")
        p.box(ax + 2, ay, 1, 1, "glint" if not far else "steel")
    elif not far:
        p.box(ax + 1, ay, 1, 1, "shade")


def tail(p, phase):
    # Hand-tuned three-pose cable tail: lifted hook, solid silhouette, no glow blur.
    lift = [0, 0, -1, -1, 0, 0, 1, 1][phase]
    pts = [(19, 25), (14, 23), (10, 20), (7, 16), (6, 11 + lift), (8, 7 + lift), (11, 7 + lift)]
    p.line(pts, "ink", 5)
    p.line(pts, "shade", 3)
    p.line([(18, 23), (13, 21), (10, 18), (8, 14), (8, 10 + lift)], "lit", 1)
    p.box(6, 11 + lift, 3, 2, "metal")
    p.box(8, 17, 3, 1, "metal")
    p.box(12, 21, 2, 2, "metal")
    p.box(8, 6 + lift, 3, 2, "circuit")
    p.box(9, 6 + lift, 2, 1, "neon")
    p.box(10, 6 + lift, 1, 1, "glint")


def torso(p):
    p.shape([(15, 20), (19, 17), (26, 16), (34, 17), (41, 17), (46, 21), (46, 28),
             (42, 31), (34, 31), (29, 30), (23, 32), (18, 30), (15, 27)], "ink")
    p.shape([(16, 22), (20, 18), (27, 17), (34, 18), (40, 18), (44, 21), (44, 27),
             (41, 30), (34, 30), (28, 28), (23, 30), (19, 29), (16, 26)], "fur")
    p.shape([(16, 25), (21, 26), (24, 28), (30, 27), (36, 27), (41, 26), (44, 23),
             (44, 28), (41, 30), (33, 29), (28, 29), (23, 31), (18, 29)], "shade")
    p.line([(17, 22), (20, 19), (25, 18), (29, 18)], "lit")
    p.line([(18, 21), (21, 19), (25, 18)], "rim")
    p.shape([(19, 23), (21, 21), (24, 21), (26, 23), (26, 27), (23, 28), (20, 27)], "lit")
    p.shape([(20, 24), (23, 23), (25, 25), (24, 28), (21, 27)], "fur")
    p.box(19, 24, 1, 2, "rim")
    # Compact wearable terminal. Retain fur around it so the character reads as a cat.
    p.shape([(29, 17), (38, 17), (40, 19), (39, 24), (31, 25), (28, 23)], "ink")
    p.shape([(30, 18), (37, 18), (39, 19), (38, 23), (31, 24), (29, 22)], "metal")
    p.line([(30, 18), (37, 18), (38, 19)], "steel")
    p.box(31, 20, 5, 2, "deep")
    p.box(31, 20, 4, 1, "neon")
    p.box(35, 21, 1, 1, "neon")
    p.box(37, 20, 1, 1, "gold")
    p.line([(32, 25), (33, 27), (39, 27)], "circuit")
    p.box(37, 27, 2, 1, "neon")
    # Magenta break at the neck, visually separate from the cyan electronics.
    p.shape([(39, 19), (43, 18), (47, 22), (44, 25), (40, 23)], "plum")
    p.line([(40, 19), (43, 19), (46, 22)], "pink")
    p.box(42, 22, 2, 2, "gold")


def head(p, resting=False):
    # Near and far ears frame a short feline muzzle; no long canine snout.
    p.shape([(36, 5), (38, 3), (44, 8), (48, 8), (54, 3), (56, 4), (56, 12),
             (58, 14), (58, 19), (55, 22), (50, 24), (43, 23), (39, 21),
             (36, 22), (37, 18), (35, 17), (37, 14)], "ink")
    p.shape([(38, 5), (43, 9), (48, 9), (54, 5), (55, 12), (56, 14), (57, 18),
             (54, 21), (49, 23), (43, 22), (39, 20), (38, 17), (39, 13)], "fur")
    p.shape([(38, 5), (42, 9), (42, 12), (39, 11)], "plum")
    p.line([(39, 7), (41, 9), (41, 10)], "pink")
    p.shape([(50, 10), (54, 6), (54, 11)], "plum")
    p.line([(52, 9), (54, 7)], "pink")
    p.line([(39, 4), (43, 8)], "lit")
    p.line([(50, 8), (54, 4)], "rim")
    p.line([(42, 10), (46, 10), (48, 11)], "lit")
    p.shape([(38, 13), (41, 12), (43, 13), (43, 18), (40, 19), (38, 17)], "shade")
    # The walking profile looks forward; keep its eye nearer the nose bridge.
    # Preserve the seated preview's relaxed eye placement.
    eye_forward = 0 if resting else 2
    p.shape([(x + eye_forward, y) for x, y in
             [(44, 11), (49, 11), (52, 12), (51, 14), (45, 13)]], "lit")
    # Eye prosthesis: dark socket, cyan iris, one sharp light pixel.
    socket = [(45, 14), (48, 13), (52, 14), (52, 17), (50, 18), (45, 17)]
    if not resting:
        # One continuous visor with a dark upper/front rim around both eyes.
        socket = [(45, 14), (48, 13), (53, 13), (54, 14),
                  (54, 16), (53, 17), (50, 18), (45, 17)]
    p.shape([(x + eye_forward, y) for x, y in socket], "ink")
    if resting:
        p.line([(46, 16), (49, 17), (51, 16)], "neon")
    else:
        # Draw the two cyan highlights independently so their gap stays explicit.
        p.box(46 + eye_forward, 14, 3, 3, "circuit")
        p.box(47 + eye_forward, 14, 2, 2, "neon")
        p.box(47 + eye_forward, 14, 1, 1, "glint")
        far_highlight_forward = 2
        far_highlight_right = 50 + eye_forward + far_highlight_forward
        # Widen inward, preserving the forward edge and the gap between the eyes.
        p.box(far_highlight_right - 1, 14, 2, 3, "circuit")
        p.box(far_highlight_right - 1, 14, 2, 2, "neon")
    # This amber accent is separate from the cyan eye highlights.
    amber_forward = 0 if resting else 3
    p.box(55 + amber_forward, 14, 2, 1, "gold")
    p.box(56 + amber_forward, 15, 1, 1, "ink")
    # Ear/temple port and its two-step connection, not scattered sparkle pixels.
    p.box(39, 13, 3, 4, "metal")
    p.box(40, 14, 1, 2, "pink")
    p.line([(41, 17), (43, 18), (44, 18)], "steel")
    # Pale cheek and split lip keep the face legible on both themes.
    p.shape([(44, 19), (47, 18), (49, 19), (50, 21), (47, 22), (44, 21)], "muzzle")
    p.shape([(50, 18), (54, 17), (56, 18), (55, 20), (52, 21), (50, 20)], "muzzle")
    p.box(53, 17, 2, 1, "pink")
    p.box(53, 18, 1, 2, "ink")
    p.box(52, 20, 1, 1, "shade")
    p.box(54, 19, 1, 1, "shade")
    p.box(44, 19, 2, 1, "white")
    p.line([(55, 19), (59, 18)], "rim")
    p.line([(55, 21), (58, 22)], "lit")
    p.line([(44, 20), (40, 20)], "lit")


def resting_frame(palette):
    image = Image.new("RGBA", (WIDTH, HEIGHT))
    p = Pixels(image, palette)
    # Seated haunch, weight-bearing front legs, and a tail curled around the feet.
    p.shape([(33, 21), (40, 20), (49, 22), (52, 28), (51, 35), (54, 36), (54, 38),
             (27, 38), (23, 35), (24, 29), (28, 25)], "ink")
    p.shape([(34, 22), (40, 21), (48, 23), (50, 28), (49, 35), (51, 36), (28, 37),
             (25, 34), (26, 29), (30, 25)], "fur")
    p.shape([(29, 27), (33, 25), (37, 27), (39, 32), (37, 36), (28, 36), (25, 34), (26, 30)], "lit")
    p.shape([(29, 29), (33, 27), (35, 28), (37, 32), (35, 35), (28, 35), (27, 33)], "fur")
    p.line([(26, 31), (28, 28), (31, 26)], "rim")
    p.shape([(44, 24), (49, 25), (50, 36), (53, 36), (53, 37), (47, 37)], "shade")
    p.shape([(45, 25), (48, 26), (47, 29), (45, 30)], "lit")
    p.line([(48, 29), (49, 34), (49, 35)], "fur")
    p.box(49, 36, 3, 1, "lit")
    p.box(50, 36, 1, 1, "shade")
    p.line([(44, 26), (43, 35)], "ink", 5)
    p.line([(44, 26), (43, 35)], "metal", 3)
    p.box(41, 35, 6, 3, "ink")
    p.box(42, 35, 4, 2, "steel")
    p.box(42, 33, 3, 1, "neon")
    p.box(43, 29, 1, 2, "neon")
    p.box(45, 36, 1, 1, "glint")
    p.shape([(32, 22), (38, 21), (40, 23), (38, 28), (32, 29), (30, 27)], "ink")
    p.shape([(33, 23), (37, 22), (39, 23), (37, 27), (33, 28), (31, 27)], "metal")
    p.line([(33, 23), (36, 23), (37, 24)], "steel")
    p.box(33, 25, 4, 1, "neon")
    p.box(37, 24, 1, 1, "gold")
    p.line([(40, 23), (43, 25), (48, 25)], "plum", 3)
    p.line([(41, 23), (44, 24), (48, 24)], "pink")
    p.line([(27, 34), (24, 36), (19, 36), (16, 34), (16, 31), (19, 30)], "ink", 5)
    p.line([(27, 34), (24, 36), (19, 36), (16, 34), (16, 31), (19, 30)], "shade", 3)
    p.line([(24, 35), (20, 35), (17, 33)], "lit")
    p.box(18, 29, 3, 2, "circuit")
    p.box(19, 29, 2, 1, "neon")
    head(p, resting=True)
    return image


def frame(palette, phase=0, resting=False):
    if resting:
        return resting_frame(palette)
    image = Image.new("RGBA", (WIDTH, HEIGHT))
    bob = [0, 0, -1, -1, 0, 0, -1, -1][phase]
    p = Pixels(image, palette, bob)
    tail(p, phase)
    # Foot positions move rearward during contact and lift on the return arc.
    front_x = [48, 46, 44, 42, 40, 42, 45, 48]
    rear_x = [22, 20, 18, 20, 23, 26, 26, 24]
    front_y = [37, 37, 37, 37, 35, 33, 34, 35]
    rear_y = [37, 37, 35, 33, 34, 35, 37, 37]
    far = (phase + 4) % 8
    leg(image, palette, (25, 26 + bob), (24, 30), (rear_x[far] + 3, rear_y[far]), far=True)
    leg(image, palette, (42, 25 + bob), (43, 30), (front_x[far] - 3, front_y[far]), far=True, mechanical=True)
    torso(p)
    leg(image, palette, (21, 26 + bob), (24, 30 + bob), (rear_x[phase], rear_y[phase]))
    leg(image, palette, (43, 25 + bob), (44 + (front_x[phase] - 44) // 2, 30 + bob),
        (front_x[phase], front_y[phase]), mechanical=True)
    # Hide the upper leg join in the haunch/chest, keeping the silhouette continuous.
    p.shape([(18, 25), (21, 23), (24, 24), (25, 27), (23, 29), (20, 28)], "fur")
    p.box(19, 25, 1, 2, "lit")
    head(p)
    return image


def png(image):
    stream = io.BytesIO()
    image.save(stream, format="PNG", optimize=True)
    return stream.getvalue()


def emission(image, palette):
    """Light only the electronics; fur, armor and the outline stay unfiltered."""
    strengths = {"neon": 255, "glint": 255, "pink": 230, "circuit": 150, "gold": 180}
    inks = {tuple(bytes.fromhex(palette[role][1:])): strength for role, strength in strengths.items()}
    light = Image.new("RGBA", image.size)
    light.putdata([(*pixel[:3], inks[pixel[:3]]) if pixel[3] and pixel[:3] in inks else (0, 0, 0, 0)
                   for pixel in image.get_flattened_data()])
    return light


def assets(write=False):
    result, frames = {}, {}
    for coat, palette in PALETTES.items():
        renderer = frame
        poses = [renderer(palette, i) for i in range(8)]
        strip = Image.new("RGBA", (WIDTH * 8, HEIGHT))
        for i, pose in enumerate(poses):
            strip.paste(pose, (i * WIDTH, 0))
        idle = renderer(palette, resting=True)
        result[coat] = {"walk": png(strip), "rest": png(idle),
                        "walk-light": png(emission(strip, palette)), "rest-light": png(emission(idle, palette))}
        frames[coat] = poses + [idle]
    from companions import assets as companion_assets
    companion_data, companion_frames = companion_assets(png, ROOT, write)
    result.update(companion_data)
    frames.update(companion_frames)
    return result, frames


def board(frames, path):
    board = Image.new("RGB", (1180, max(1000, 80 + len(frames) * 230 + 220)), "#101318")
    draw = ImageDraw.Draw(board)
    font = ImageFont.load_default(size=16)
    title = ImageFont.load_default(size=24)
    draw.text((32, 20), "ROVE / KITTY MODE     Artwork inspection", font=title, fill="#e5edf3")
    for row, (coat, poses) in enumerate(frames.items()):
        y = 80 + row * 230
        resample = Image.Resampling.NEAREST
        draw.text((32, y), coat.upper() + "   /   64 x 40 pixels", font=font, fill="#a4b3c2")
        for col in range(3):
            bg = "#141718" if col < 2 else "#fafaf8"
            tile = Image.new("RGBA", (256, 160), bg)
            tile.alpha_composite(poses[[0, 3, 8][col]].resize((256, 160), resample))
            board.paste(tile.convert("RGB"), (32 + col * 282, y + 32))
        for i, size in enumerate([24, 32, 40]):
            sprite = poses[0].resize((round(WIDTH * size / HEIGHT), size), resample)
            board.paste(sprite, (920, y + 32 + i * 54), sprite)
            draw.text((1000, y + 32 + i * 54), str(size) + " px", font=font, fill="#a4b3c2")
    walk_y = 80 + len(frames) * 230 + 18
    draw.text((32, walk_y), "WALK / eight distinct poses / planted feet, articulated limbs, tail follow-through", font=font, fill="#a4b3c2")
    for i, pose in enumerate(frames["tuxedo"][:8]):
        sprite = pose.resize((128, 80), Image.Resampling.NEAREST)
        board.paste(sprite, (32 + i * 142, walk_y + 32), sprite)
        draw.text((85 + i * 142, walk_y + 126), str(i + 1), font=font, fill="#a4b3c2")
    path.parent.mkdir(parents=True, exist_ok=True)
    board.save(path)


def showcase(frames, path):
    selection = [('tuxedo', 'CYBER CAT', 'Pixel circuitry / articulated stride'),
                 ('siamese-seal-none', 'LITTLE SIAMESE', 'Blue eyes / dark points / tapered face'),
                 ('orange-honey-bright', 'BIG ORANGE', 'Round cheeks / bright eyes / short paws')]
    base = Image.new("RGB", (1000, 560), "#181d20")
    draw = ImageDraw.Draw(base)
    heading = ImageFont.load_default(size=24)
    label = ImageFont.load_default(size=17)
    caption = ImageFont.load_default(size=13)
    draw.text((30, 24), "ROVE / THREE COMPANIONS", font=heading, fill="#e7ebe8")
    draw.text((30, 65), "Independent characters. Independent preferences.", font=label, fill="#9ba8ad")
    for i, (key, name, note) in enumerate(selection):
        x = 28 + i * 328
        draw.text((x, 290), name, font=label, fill="#e7ebe8")
        draw.text((x, 320), note, font=caption, fill="#9ba8ad")
        rest = frames[key][8].resize((192, 120), Image.Resampling.NEAREST)
        base.paste(rest, (x + 70, 370), rest)
        draw.text((x, 400), "REST", font=caption, fill="#9ba8ad")
        draw.text((x, 520), "32 px", font=caption, fill="#9ba8ad")
    images = []
    for frame_index in range(8):
        image = base.copy()
        for i, (key, _, _) in enumerate(selection):
            pose = frames[key][frame_index]
            resample = Image.Resampling.NEAREST
            large = pose.resize((288, 180), resample)
            small = pose.resize((51, 32), resample)
            x = 28 + i * 328
            image.paste(large, (x, 100), large)
            image.paste(small, (x + 65, 506), small)
        images.append(image)
    path.parent.mkdir(parents=True, exist_ok=True)
    images[0].save(path)
    images[0].save(path.with_suffix('.gif'), save_all=True, append_images=images[1:],
                   duration=80, loop=0, optimize=True, disposal=2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", type=Path)
    parser.add_argument("--showcase", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data, frames = assets(write=args.write)
    if args.preview:
        board(frames, args.preview)
    if args.showcase:
        showcase(frames, args.showcase)
    if args.write:
        payload = {}
        for coat, images in data.items():
            payload[coat] = {}
            for action, body in images.items():
                (ROOT / f"{coat}-{action}.png").write_bytes(body)
                payload[coat][action] = "data:image/png;base64," + base64.b64encode(body).decode()
        client = ROOT.parent / "module" / "client.js"
        text = client.read_text()
        start, end = "  // BEGIN CYBERCAT SPRITES", "  // END CYBERCAT SPRITES"
        before, remainder = text.split(start, 1)
        _, after = remainder.split(end, 1)
        client.write_text(before + start + "\n  const sprites = " + json.dumps(payload, indent=2) + ";\n" + end + after)
    print(f"Prepared {len(data)} artwork variants, 8 walking poses and a resting pose, on a 64 x 40 design grid.")


if __name__ == "__main__":
    main()
