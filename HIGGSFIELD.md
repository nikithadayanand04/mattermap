# Higgsfield hero for Mattermap

The hero currently shows a rendered still life (a flange and pipe on a plinth under window light).
To replace it with a photographic Higgsfield shot, generate one of these and save it into
`public/media/`. The site uses it automatically. A video takes priority over an image.

| File | Format | Use |
|---|---|---|
| `public/media/hero.mp4` | 16:9 video, 6–8 s seamless loop, H.264, under 8 MB | Hero background (muted, looping) |
| `public/media/hero.jpg` | 16:9 image, 2400 px wide or more | Hero background if there is no video |

## Prompt (image)

> Minimal architectural still life photograph. A single stainless-steel pipe flange standing on its
> edge and a short length of steel pipe lying on a dark concrete plinth, in an empty room with
> dark sage-grey plaster walls. Late-afternoon window light falls in one soft diagonal shaft across
> the wall and floor, with long soft shadows. Monochrome, desaturated green-grey palette, matte
> textures, subtle film grain, shallow depth of field. Objects sit in the lower-left third, with
> large empty dark wall in the upper half for a headline. No text, no logos, no people.
> Shot on medium format, 35 mm lens, editorial, calm.

## Prompt (video)

Use the image prompt, plus:

> Slow, almost imperceptible push-in. The shaft of window light drifts slowly across the wall as
> if clouds pass. Dust motes float in the light. Nothing else moves. Seamless loop.

## Tips

- Keep the top half dark and empty: the giant "Mattermap" wordmark sits there in pale blue.
- Keep the bottom 20% calm: the frosted text bar sits there.
- If the image is too bright, the wordmark loses contrast. Aim for a mostly dark frame.
