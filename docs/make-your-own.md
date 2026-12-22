# Make your own

## Theme preset

Pick the accent colour in `portfolio.config.ts`:

```ts
accentPreset: "violet", // "blue" (default), "violet" or "teal"
```

| Preset | Bubbles and buttons | Links |
| --- | --- | --- |
| `blue` | `#0071e3` | `#3b82f6` |
| `violet` | `#7c3aed` | `#a78bfa` |
| `teal` | `#0f766e` | `#2dd4bf` |

It colours links, your own chat bubbles, the send buttons and other main buttons, the selected row
in the More drawer and keyboard focus rings. The background, the cursor trail and the icon colours
of the tiles and chips stay the same in every preset.

Restart `npm run dev` or redeploy to see the change.

To change a preset's colours, edit its block in `app/globals.css`. Keep the bubble colour dark
enough for white text and the link colour light enough to read on the dark background.
