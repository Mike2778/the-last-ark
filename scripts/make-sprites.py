#!/usr/bin/env python3
"""Export Demo 1.2 player sprites (A orange / B teal, 2 walk frames)
to assets/coop-players.png. Same pixel maps as coop/scene.js;
regenerate after editing sprites: python3 scripts/make-sprites.py"""
from PIL import Image
BODY = [
 '.....HHHHHH.....','....HHHHHHHH....','...HHVVVVVVHH...',
 '...HVvVVVVvVH...','...HHVVVVVVHH...','....HHHHHHHH....',
 '.....SSSSSS.....','..B.SSSSSSSS.B..','..B.SsSSSSsS.B..',
 '..B.SSSSSSSS.B..','...SSSSSSSSSS...','...SS.DDDD.SS...',
 '....DDDDDDDD....','....DDD..DDD....']
LEGS = [['....LLL..LLL....','....LL....LL....','...LLL....LLL...'],
        ['.....LLLLL......','......LLL.......','.....LL.LL......']]
PALS = [
 {'H':'#f2f4f8','V':'#22304a','v':'#7fd4ff','S':'#e8641e','s':'#b34a12','B':'#ffd23e','D':'#3a3f4a','L':'#2c2f38'},
 {'H':'#e8f6f2','V':'#1d2b3a','v':'#7fd4ff','S':'#0e9a8a','s':'#0a6e62','B':'#8a5cf6','D':'#3a3f4a','L':'#262a33'}]
SCALE = 6
img = Image.new('RGBA', (16*SCALE*2, 17*SCALE*2), (0,0,0,0))
for slot, pal in enumerate(PALS):
    for frame, legs in enumerate(LEGS):
        for ry, row in enumerate(BODY + legs):
            for rx, ch in enumerate(row):
                if ch in pal:
                    x = (slot*16+rx)*SCALE; y = (frame*17+ry)*SCALE
                    for dy in range(SCALE):
                        for dx in range(SCALE):
                            img.putpixel((x+dx, y+dy), tuple(int(pal[ch][i:i+2],16) for i in (1,3,5)) + (255,))
img.save('assets/coop-players.png')
print('assets/coop-players.png', img.size)
