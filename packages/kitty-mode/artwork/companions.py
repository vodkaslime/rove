"""Hand-placed 64 x 40 pixel companions. No curve rasterization or antialiasing.

Integer contours, clustered shading, sixteen inks and separate cat anatomy.
Pillow is only used to assemble the editable pixel layers and PNG strips.
"""
from PIL import Image, ImageDraw

WIDTH, HEIGHT = 64, 40
SIAMESE = {
    'seal': {'ink':'#362f3b','deep':'#55434a','shadow':'#917d7e','shade':'#c7b8a5',
             'fur':'#dfd1bb','light':'#f0e3cc','shine':'#fff4dc','belly':'#f6e9d1'},
    'chocolate': {'ink':'#49363a','deep':'#78554e','shadow':'#aa8a7b','shade':'#d2c1ac',
                  'fur':'#eadbc3','light':'#f8ebd4','shine':'#fff8e4','belly':'#fbefd8'},
    'blue': {'ink':'#364153','deep':'#5b6b84','shadow':'#9aa6b8','shade':'#bec7d2',
             'fur':'#d9dfe2','light':'#eef0e9','shine':'#fbf7e8','belly':'#f4f1e4'},
}
for colors in SIAMESE.values():
    colors.update(eye='#54a9e1', iris='#a1deef', glint='#ffffff', pink='#b38e99',
                  rose='#8a6676', ribbon='#4c8398', bow='#8ec8d2', bowlight='#c9edf1')
ORANGE = {
    'honey': {'ink':'#72514d','deep':'#97614e','shadow':'#bc8055','shade':'#d8975b',
              'fur':'#eab26c','light':'#f6ca85','shine':'#ffdf9f','stripe':'#b47b52'},
    'marmalade': {'ink':'#714b48','deep':'#9c5c49','shadow':'#be754c','shade':'#d98e50',
                  'fur':'#e9a359','light':'#f8bd70','shine':'#ffd990','stripe':'#ac6846'},
}
for colors in ORANGE.values():
    colors.update(belly='#f7d8a1', cream='#ffebbd', eye='#423238', glint='#fff5d5',
                  pink='#d48d83', rose='#a86965', paw='#efd09a', rim='#edbd83')


class Pixels:
    def __init__(self, image, colors, x=0, y=0):
        self.d = ImageDraw.Draw(image)
        self.c, self.x, self.y = colors, x, y

    def box(self, x, y, w, h, color):
        self.d.rectangle((x+self.x, y+self.y, x+self.x+w-1, y+self.y+h-1), fill=self.c[color])

    def shape(self, pts, color, outline=None):
        # Match the cybercat's two-pixel contour clusters on the same native grid.
        self.d.polygon([(x+self.x, y+self.y) for x,y in pts], fill=self.c[color], outline=self.c[outline] if outline else None, width=2)

    def line(self, pts, color, width=1):
        self.d.line([(x+self.x, y+self.y) for x,y in pts], fill=self.c[color], width=width)


def siamese_head(p):
    # Broad pointed ears and a tapered mask distinguish the Siamese silhouette.
    p.shape([(32,4),(34,3),(41,9),(47,9),(53,3),(55,4),(55,13),
             (57,16),(57,20),(55,23),(50,25),(45,24),(41,22),(38,20),
             (35,17),(36,12)],'fur','ink')
    p.shape([(33,5),(39,10),(39,14),(36,12)],'deep')
    p.shape([(35,7),(38,10),(38,12),(36,11)],'pink')
    p.line([(33,4),(38,8)],'shadow')
    p.shape([(49,10),(54,5),(54,13),(51,15)],'deep')
    p.shape([(52,9),(53,7),(53,12)],'pink')
    p.shape([(37,14),(41,11),(45,11),(48,12),(51,14),(54,14),
             (56,17),(56,20),(54,22),(50,24),(45,23),(41,21),(38,18)],'deep')
    p.shape([(38,14),(41,12),(44,12),(43,14),(40,15),(38,17)],'shadow')
    p.line([(40,10),(44,10),(47,11)],'light')
    # A connected pale far-cheek rim keeps the mask separate from dark themes.
    # It follows the upper face as well as the jaw, avoiding a bright underbite.
    p.box(54,12,2,3,'shade')
    p.box(55,15,2,2,'shade')
    p.box(56,17,2,4,'shade')
    p.box(54,21,3,2,'shade')
    p.box(54,12,1,3,'fur')
    p.box(56,16,1,4,'fur')
    p.shape([(42,15),(45,15),(46,16),(45,18),(42,18),(41,17)],'eye')
    p.box(42,15,1,1,'glint')
    p.box(44,16,1,2,'ink')
    p.box(42,18,2,1,'iris')
    p.shape([(52,15),(54,15),(55,16),(54,18),(52,18),(51,17)],'eye')
    p.box(52,15,1,1,'glint')
    p.box(53,16,1,2,'ink')
    p.shape([(46,20),(49,19),(51,20),(54,20),(54,21),(50,23),(46,22)],'shadow')
    p.box(49,20,2,1,'ink')
    p.box(49,21,2,2,'deep')
    p.box(47,23,2,1,'deep')
    p.box(51,23,2,1,'deep')
    p.line([(38,20),(41,21)],'shade')
    p.box(57,20,3,1,'shade')


def siamese_bow(p):
    p.shape([(40,24),(43,25),(46,24),(46,27),(43,27),(40,28)], 'ribbon')
    p.box(40,25,2,2,'bow')
    p.box(45,25,1,2,'bow')
    p.box(42,25,2,2,'bowlight')
    p.line([(42,28),(41,30)], 'ribbon')


def siamese_leg(p, x, foot, y, near):
    fill = 'shade' if near else 'shadow'
    p.shape([(x-2,28),(x+2,28),(x+2,31),(foot+1,y-2),(foot+3,y-1),
             (foot+3,y),(foot-2,y),(foot-3,y-1),(foot-2,y-3)], fill, 'ink')
    if near:
        p.line([(x-1,29),(x-1,31),(foot-1,y-2)], 'light')
        p.shape([(x-1,32),(x+1,32),(foot+1,y-2),(foot+2,y-1),
                 (foot+2,y),(foot-2,y),(foot-2,y-2)],'deep')
        p.box(foot-1,y-1,3,1,'shadow')


def siamese(coat, accessory, phase=0, rest=False):
    image = Image.new('RGBA',(WIDTH,HEIGHT))
    c=SIAMESE[coat]
    bob=0 if rest else [0,0,-1,-1,0,0,-1,0][phase]
    p=Pixels(image,c,y=bob)
    if rest:
        # Compact seated torso with separate weight-bearing forepaws. The tail
        # wraps low around the haunch, leaving a small open space in its curl.
        p.shape([(30,24),(36,21),(44,22),(49,27),(49,35),(47,37),
                 (29,37),(25,34),(25,29)],'fur','ink')
        p.shape([(27,29),(30,26),(34,26),(35,30),(33,34),(28,35),(26,33)],'light')
        p.box(28,27,3,2,'shine')
        p.box(31,26,3,2,'shine')
        p.shape([(37,25),(43,25),(46,29),(45,35),(41,36),(36,34)],'belly')
        p.line([(36,29),(36,34),(35,35)],'shadow')
        p.shape([(40,28),(42,29),(42,35),(44,35),(44,37),(39,37),(38,36)],'fur','deep')
        p.box(39,33,4,4,'deep'); p.box(39,35,3,1,'shadow')
        p.shape([(46,28),(48,29),(47,35),(49,35),(49,37),(44,37)],'shade','ink')
        p.box(45,33,3,4,'deep'); p.box(45,35,2,1,'shadow')
        p.shape([(28,33),(25,35),(20,35),(17,34),(15,32),(15,30),(17,29),
                 (18,30),(18,32),(21,33),(25,32)],'deep','ink')
        p.line([(16,30),(16,32),(19,34),(23,34)],'shadow')
        p.line([(21,35),(25,35),(28,33)],'deep')
        face=Pixels(image,c,x=-2,y=1)
    else:
        lift=[0,0,0,1,1,1,0,0][phase]
        p.shape([(22,25),(18,27),(13,29),(9,29),(6,28-lift),(5,26-lift),
                 (3,27-lift),(4,30-lift),(7,32),(12,33),(17,32),(23,29)],'deep','ink')
        p.line([(5,28-lift),(7,30),(11,31),(15,31),(20,28)],'shadow')
        p.line([(9,32),(14,32),(19,30)],'deep')
        feet=Pixels(image,c)
        xs=[2,1,0,-2,-3,-1,1,3]
        ys=[37,37,37,37,35,34,35,36]
        for x,shift in [(24,4),(44,0)]:
            f=(phase+shift+4)%8
            siamese_leg(feet,x,x+xs[f],ys[f],False)
        p.shape([(19,24),(21,21),(26,19),(33,19),(39,21),(45,22),(48,26),
                 (47,30),(43,33),(34,33),(29,34),(23,32),(20,29)],'fur','ink')
        p.shape([(21,24),(25,21),(30,20),(34,21),(33,24),(27,24),(24,27),(21,27)],'light')
        p.box(23,21,3,2,'shine')
        p.box(26,20,5,2,'shine')
        p.shape([(21,28),(25,29),(28,31),(32,31),(37,30),(43,29),(46,26),
                 (46,30),(42,32),(33,32),(29,33),(24,31)],'shade')
        p.shape([(41,23),(45,24),(46,28),(43,31),(40,29),(39,26)],'belly')
        for x,shift in [(24,4),(44,0)]:
            f=(phase+shift)%8
            siamese_leg(feet,x,x+xs[f],ys[f],True)
        # Fur clusters cover the near haunch join, without a black leg seam.
        p.shape([(22,25),(25,24),(28,26),(28,29),(26,30),(23,28)],'fur')
        p.line([(23,25),(25,25)],'light')
        face=p
    siamese_head(face)
    if accessory=='ribbon': siamese_bow(face)
    return image


def orange_eye(p, x, y, far=False, curious=False):
    # Both eyes use the same display-safe 5 x 5 round cluster.  A warm outer
    # The ring and light inner iris give the eye enough mass at 32 px. Bright
    # uses a contained round 3 x 3 pupil; Curious deliberately keeps the
    # earlier vertical pupil. Neither can leak outside the eye cluster.
    p.box(x+1,y,3,1,'rim')
    p.box(x,y+1,5,3,'rim')
    p.box(x+1,y+4,3,1,'rim')
    p.box(x+1,y+1,3,3,'light')
    if curious:
        # Curious retains the earlier feline vertical pupil, while the base
        # bright expression below uses a round pupil.
        p.box(x+2,y+1,1,3,'eye')
        p.box(x+1,y+1,1,1,'glint')
    else:
        p.box(x+2,y+1,1,1,'eye')
        p.box(x+1,y+2,3,1,'eye')
        p.box(x+2,y+3,1,1,'eye')
        p.box(x+1,y+2,1,1,'glint')
    if curious:
        # Curious keeps the same round eyes but lifts the outer brow with a
        # short stepped accent, making the expression readable at 32 px.
        p.box(x+(0 if not far else 2),y-2,2,1,'deep')


def orange_head(p, expression):
    # A round three-quarter head: broad cheeks carry the volume, while the
    # nose and mouth stay inside the face instead of forming a long wedge.
    head_silhouette = [(39,13),(39,8),(41,6),(43,7),(46,10),(49,10),(52,8),
                       (55,6),(56,8),(56,13),(58,15),(58,18),(57,21),(54,23),
                       (50,25),(46,25),(42,24),(40,22),(38,19),(38,16)]
    # Fill the whole head first.  The lower-left contour is intentionally left
    # open so the cheek can grow into the torso instead of becoming a neck seam.
    p.shape(head_silhouette,'fur')
    p.line([(39,13),(39,8),(41,6),(43,7),(46,10),(49,10),(52,8),(55,6),
            (56,8),(56,13),(58,15),(58,18),(57,21),(54,23),(50,25)],'ink',2)
    p.shape([(40,9),(41,7),(44,10),(44,12),(41,11)],'pink')
    p.shape([(53,9),(55,7),(55,12)],'pink')
    p.box(41,8,2,1,'light'); p.box(54,8,1,2,'light')
    p.shape([(41,12),(44,10),(48,10),(51,11),(54,12),(55,14),
             (53,15),(48,15),(45,16),(41,16)],'light')
    p.box(44,10,3,1,'shine')
    p.shape([(40,17),(43,18),(46,21),(50,22),(54,22),(56,20),
             (57,20),(56,23),(52,24),(47,24),(43,22),(40,20)],'shade')
    # The lower cheek meets the shoulder through a warm shadow cluster.  Do
    # not carry the full outer ink contour down this seam: the head should
    # grow out of the torso instead of reading like a separate piece.
    p.line([(38,18),(40,20),(42,22),(45,24),(47,25)],'shadow',1)
    # Orange-tabby M forehead and cheek bars.
    p.box(44,9,1,4,'stripe'); p.box(47,10,1,3,'stripe'); p.box(50,10,1,3,'stripe')
    p.box(39,17,2,1,'stripe'); p.box(40,19,2,1,'stripe')
    p.box(54,16,2,1,'stripe'); p.box(54,18,2,1,'stripe')
    orange_eye(p,44,13,False,expression=='curious')
    orange_eye(p,50,13,True,expression=='curious')
    # Side tabby bars begin above the eye line, then step down at their inner
    # ends so the brow/eye marking is visibly connected rather than floating.
    p.box(40,12,4,1,'deep')
    p.box(43,13,1,1,'deep')
    p.box(43,14,1,1,'stripe')
    p.box(55,13,1,1,'deep')
    p.box(55,14,1,1,'stripe')
    p.box(53,12,4,1,'deep')
    # Small muzzle pads sit inside the cheek, with a one-pixel dark nose.
    p.shape([(46,18),(49,18),(51,19),(53,19),(54,21),(52,22),
             (49,22),(47,21),(45,20)],'belly')
    p.box(48,19,2,1,'cream'); p.box(51,19,2,1,'cream')
    p.box(50,20,1,1,'deep')
    p.box(49,21,2,1,'rose')
    p.box(48,22,2,1,'deep'); p.box(51,22,2,1,'deep')
    p.box(39,16,2,2,'stripe'); p.box(42,19,2,2,'stripe')
    p.box(42,21,3,1,'rim'); p.box(54,21,2,1,'rim')
    # Let the shoulder overlap the body's upper contour with warm fur clusters.
    # These pixels hide the body outline where the cheek joins it, so the head
    # and torso read as one continuous mass rather than two outlined pieces.
    p.box(46,24,2,1,'shadow')
    p.box(48,25,2,1,'shadow')
    p.box(48,26,1,1,'shade')


def orange_body(p):
    # Broad horizontal torso: the fat volume stays in the belly, while the rear
    # hip/leg attachment moves left and remains tucked under the body.
    p.shape([(12,22),(15,19),(21,17),(29,17),(35,18),(40,17),
             (44,19),(48,23),(49,27),(46,31),(41,33),(35,35),
             (27,35),(21,33),(17,31),(14,27)],'fur','ink')
    p.shape([(14,23),(18,20),(23,18),(29,18),(34,20),(38,19),
             (42,20),(41,23),(35,24),(28,23),(22,24),(18,27),(14,26)],'light')
    p.box(20,20,3,2,'shine'); p.box(23,18,5,2,'shine')
    p.shape([(14,27),(20,30),(26,32),(34,33),(40,31),(45,27),
             (47,25),(47,28),(44,30),(40,32),(35,34),(28,34),
             (22,32),(17,30)],'shade')
    p.shape([(27,29),(32,27),(38,27),(43,28),(44,30),(40,32),
             (35,34),(29,33),(26,31)],'belly')
    p.shape([(29,29),(33,28),(38,28),(41,30),(37,32),(30,32)],'cream')
    p.shape([(42,21),(46,22),(47,27),(44,30),(41,28),(41,25)],'belly')
    p.shape([(24,19),(26,19),(28,22),(27,24),(25,22)],'stripe')
    p.shape([(32,20),(34,20),(36,23),(35,25),(33,23)],'stripe')
    p.box(15,25,4,2,'stripe')


def orange_leg(p, hip, knee, foot, near):
    # Short, weighty legs with a rear hip tucked backward into the haunch.
    # The dark contour is one pixel wider than the fill so the limbs stay
    # readable at native size without becoming long, stick-like lines.
    hx,hy=hip; kx,ky=knee; fx,fy=foot
    contour = 5 if near else 4
    fill = 3 if near else 2
    p.line([hip,knee,(fx,fy-1)],'ink',contour)
    p.line([(hx,hy),(kx,ky),(fx,fy-1)],'fur' if near else 'shadow',fill)
    paw_w = 6 if near else 5
    p.box(fx-(paw_w//2),fy-1,paw_w,2,'ink')
    p.box(fx-(paw_w//2)+1,fy-1,paw_w-2,1,'light' if near else 'shade')
    if near:
        p.box(kx-1,ky-1,2,2,'stripe')
        p.box(fx,fy-1,3,1,'paw')


def orange_tail(p, phase):
    # A low trailing tail rooted behind the pelvis, with a small relaxed curl.
    lift=[0,0,0,1,1,1,0,0][phase]
    p.shape([(17,19),(13,19),(10,21),(7,21),(5,20-lift),
             (4,18-lift),(2,19-lift),(2,22-lift),(5,25),
             (9,25),(13,23),(17,23)],'fur','ink')
    p.line([(15,20),(11,22),(8,23),(5,22),(3,20-lift)],'light',2)
    p.box(10,21,2,3,'stripe')
    p.box(5,21,2,3,'stripe')
def orange_sitting(image, colors, expression):
    p=Pixels(image,colors)
    # Seated anatomy is independent of the walk. The rear folds down to a wide
    # contact patch; shoulders stay above it, and both forepaws carry weight.
    p.shape([(26,31),(21,32),(18,34),(13,34),(11,32),(9,32),
             (9,35),(12,37),(18,38),(24,37),(28,34)],'fur','ink')
    p.line([(24,33),(20,35),(16,36),(12,35)],'light',2)
    p.box(17,35,2,2,'stripe')
    p.box(11,34,2,2,'stripe')
    p.shape([(35,20),(41,20),(46,23),(49,28),(48,34),(51,36),
             (51,38),(25,38),(21,36),(20,32),(22,28),(27,25),
             (31,23)],'fur','ink')
    p.shape([(25,28),(29,26),(33,26),(36,29),(37,33),(35,36),
             (26,37),(23,35),(22,32)],'light')
    p.shape([(26,29),(30,27),(33,28),(35,31),(34,34),(30,35),
             (25,35),(24,32)],'fur')
    p.box(25,29,2,3,'shine')
    p.shape([(37,23),(42,23),(45,26),(45,32),(41,35),(37,34),
             (35,30)],'belly')
    p.box(39,25,3,3,'cream')
    p.shape([(30,25),(32,25),(34,28),(33,30),(31,28)],'stripe')
    p.box(24,32,4,2,'stripe')
    p.box(28,34,3,1,'stripe')
    # Far foreleg first, followed by a separate relaxed near foreleg.
    p.shape([(45,25),(48,27),(48,34),(51,35),(51,38),(45,38),
             (44,36)],'shade','ink')
    p.box(46,35,4,2,'light')
    p.shape([(40,25),(44,26),(44,29),(43,35),(46,36),(46,38),
             (39,38),(38,36),(39,31)],'fur','ink')
    p.shape([(41,27),(43,28),(42,35),(45,36),(45,37),(40,37),
             (40,33)],'fur')
    p.box(41,28,1,4,'light')
    p.box(40,33,2,2,'stripe')
    p.box(40,36,5,1,'paw')
    # This low rear foot shares the same ground plane as the front paws.
    p.box(27,36,7,2,'fur')
    p.box(28,37,5,1,'light')
    orange_head(Pixels(image,colors,x=-4),expression)


def orange(coat, expression, phase=0, rest=False):
    image=Image.new('RGBA',(WIDTH,HEIGHT));c=ORANGE[coat]
    if rest:
        orange_sitting(image,c,expression)
        return image
    bob=[0,0,-1,-1,0,0,-1,0][phase]
    p=Pixels(image,c,y=bob);feet=Pixels(image,c)
    orange_tail(p,phase)
    # Hip anchors stay tucked into the heavy body. Knees and paws make a
    # contained stride instead of throwing the rear foot behind the silhouette.
    # Eight small, alternating contacts: planted frames share the ground
    # plane, while lifted frames rise only two pixels.  Hips stay fixed so the
    # stride reads as a compact cat walk rather than a body that stretches.
    # For a right-facing walk the front paw starts tucked back, reaches
    # forward through the contact, then recovers.  Mirroring the sprite keeps
    # the same forward sweep when the visitor travels left.
    front_x=[42,43,45,47,47,45,43,42]
    front_y=[36,36,35,34,35,36,36,36]
    front_knee=[42,42,43,44,44,43,42,42]
    rear_x=[21,20,19,20,22,23,23,22]
    rear_y=[36,36,35,34,35,36,36,36]
    rear_knee=[19,18,18,19,20,20,21,20]
    far=(phase+4)%8
    orange_leg(feet,(18,28+bob),(rear_knee[far],31),(rear_x[far],rear_y[far]),False)
    orange_leg(feet,(43,29+bob),(front_knee[far],32),(front_x[far],front_y[far]),False)
    orange_body(p)
    orange_leg(feet,(18,28+bob),(rear_knee[phase],31+bob),(rear_x[phase],rear_y[phase]),True)
    orange_leg(feet,(43,29+bob),(front_knee[phase],32+bob),(front_x[phase],front_y[phase]),True)
    p.shape([(18,25),(21,23),(24,24),(26,27),(24,30),(21,29)],'fur')
    p.box(20,25,2,2,'light')
    p.box(20,28,3,1,'stripe')
    orange_head(p,expression)
    return image


def assets(png, root, write=False):
    data,frames={},{}
    choices=[(f'siamese-{coat}-{accessory}',lambda phase=0,rest=False,c=coat,a=accessory:siamese(c,a,phase,rest))
             for coat in SIAMESE for accessory in ['none','ribbon']]
    choices += [(f'orange-{coat}-{expression}',lambda phase=0,rest=False,c=coat,e=expression:orange(c,e,phase,rest))
                for coat in ORANGE for expression in ['bright','curious']]
    for key,render in choices:
        poses=[render(i) for i in range(8)]; idle=render(rest=True)
        strip=Image.new('RGBA',(WIDTH*8,HEIGHT))
        for i,pose in enumerate(poses): strip.paste(pose,(i*WIDTH,0))
        data[key]={'walk':png(strip),'rest':png(idle)}
        frames[key]=poses+[idle]
    return data,frames
