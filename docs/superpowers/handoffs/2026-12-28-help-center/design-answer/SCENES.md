# Drawing a scene

Nine guides are drawn here: 30 scenes in `scenes/index.jsx`, with what they share in `scenes/parts.jsx`. Fifteen guides are cards only. These are the rules for drawing theirs.

## What a scene is

```jsx
'set-meeting-1': {
  from: 'features/app/components/TAManagement/TeamMeetingCard.tsx',   // the file it is a picture of
  says: ['MEETING TIME', 'Not scheduled', 'Add Zoom link'],           // words that must still be in that file
  spotlight: { target: '[data-spot]', tag: 'Press', side: 'beside' },
  anchor: 'center',                                                  // or 'top', 'bottom'
  draw: () => <Page><MeetingCard …/></Page>,
}
```

The place under the picture and the invented data come from the content file, by the scene's id.

## The order to work in

1. **Write the sentence first**, at most 14 words, with one control's name in bold. If it needs two controls to be found, it is two steps.
2. **Open the real page** and find the smallest piece of it that holds that control: a card, a dialog's foot, one group of the sidebar. Not the page.
3. **Build that piece from the kit**, at its real size, with the words the page uses. Put `data-spot` on the control.
4. **Cut.** Take away whatever the reader does not need to recognise the place. Three rows, not ten. One heading.
5. **Choose the tag and its side**, then look at it at 480, 335 and 280 wide, light and dark.
6. **Fill in `from` and `says`**, and run `scene-check.mjs`.

## Rules

- **Kit components only.** Where the app draws something with markup of its own (the sidebar, a meeting card), use or add a part in `parts.jsx`, one for the whole set. Never copy a kit component's markup.
- **Real size, cropped.** Never scale a scene down. Contents that are too tall run off the frame at the end away from the control; contents that are too wide lose a column with `.gt-scene-wide`, which hides at 440px and below.
- **The frame is 304px high, 288px on a phone**, always. Do not set a height on a scene.
- **One spotlight.** On the control the sentence names, whole, inside the frame.
- **The tag covers no words.** `side: 'beside'` where there is room to the right. For a field, `align: 'end'`, clear of its label. Below, when above is taken.
- **The tag is what the hand does**: Press, Type here, Paste here, Pick one, Pick this, Set this, Drag, Copy, Switch here, Open one. "They see this" is the one that is not, for a result.
- **Invented data only**: the class, team and people of the content file (CSE 115A, Tidepool, Rhea, Jonah, Mei, Tomas), and `example.edu` addresses.
- **Text is 11px or larger**, and nothing that says something is hidden behind the frame's edge.
- **No motion of its own.** The stage turns the kit's off. The arrival belongs to Scene.
- **The scene is hidden from screen readers**, so the sentence must be enough without it.

## Which part to start from

| The control is in | Start from | Anchor |
| --- | --- | --- |
| The sidebar | `<SidebarScene role mark>` | wherever its group lands |
| A dialog's first fields | `<Modal {...dialog}>` | `top` |
| A dialog's foot | `<Modal {...dialog} footer>` | `bottom` |
| A card or a toolbar | `<Page><Card>…` | `center` |
| A table's row | `<Page tight><Card padded={false}><Table dense>` | `center`, three rows |
| A slider | `thumbOf('[data-spot]')` as the target | `bottom` |

## Keeping them true

A picture made of the kit follows the kit by itself: a new button style arrives in every scene. What it does not follow is a page that renames, moves or drops a control. Three things catch that, cheapest first:

1. **`from` and `says`.** `node scene-check.mjs <frontend/src>` reads each scene's file and names the words that are gone. In the app, make it a Vitest test over the scene modules, so the pull request that renames "Add Zoom link" fails until the scene follows. Run against beta at `4f9f89e0`: 30 scenes, nothing missing.
2. **Share the words where you can.** When a scene is ported, import the label the page itself uses if it is already a constant. Then there is nothing to go stale.
3. **A line in the pull request template**: "Did a page in the Help Center change?" The check cannot see a control that moved.

`says` matches words anywhere in the file. It will not catch a label that is still in the file but no longer shown.
