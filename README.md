# growthZ.ai — AI Film Showreel

A one-page showreel of the AI films growthZ.ai has made for Clever Cards, Supermoney, our AI influencer, Tanishq, ICICI, Choice, Pulse, Pronto and Dieture.

- `public/index.html`, `style.css`, `app.js`: the site (three.js r128 + GSAP 3 from cdnjs, Urbanist from Google Fonts). No build step.
- `public/videos.json`: the film list (brand, title, duration, size, file paths). Edit titles or order here.
- `public/media/`: 720p H.264 web copies of each film (`<brand>-NN.mp4`) and a poster frame (`.webp`). The full-resolution masters stay on the local drive.

## Add a film
1. Encode: `ffmpeg -i master.mp4 -vf "scale=720:-2,fps=30" -c:v libx264 -preset veryfast -crf 26 -maxrate 2800k -bufsize 5600k -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart public/media/brand-NN.mp4` (use `scale=-2:720` for wide films).
2. Poster: `ffmpeg -ss 1.8 -i master.mp4 -frames:v 1 -vf "scale=600:-2" public/media/brand-NN.webp`.
3. Add an entry to `public/videos.json` and push; Vercel redeploys.

## Controls
Scroll, drag or use the arrow keys to move the reel. Click a card or the play badge to watch. `Index / Reel` lists every film by brand. Links like `/#choice-01` open a film directly.
