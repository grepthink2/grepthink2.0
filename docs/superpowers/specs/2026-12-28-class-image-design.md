# A class's own image

Date: 2026-12-28. Status: agreed 2026-12-28.

## 1. Today

A class card on My Classes shows `classes.image_url`. The only thing that writes it is Create Class,
which stores a generated gradient (`<class id>/banner.svg` in the public `class` bucket). No route
changes it and no screen offers to.

## 2. What changes

- **Class Settings** gets a **Class image** section, after Class status (where the dialog puts the
  focus as it opens): a preview, **Upload image** (**Change image** once there is one), and **Remove**, which brings the
  gradient back. Each takes effect at once, like the dialog's other settings, and the card follows.
- Everyone in the class sees the image on their card.
- **On a touch screen the card's settings button is always visible.** Today it appears only on hover
  or focus, so on a phone nothing shows that the settings, and so the image, are there.

Only the class instructor may change it. TAs and students get a 403.

## 3. The file

- The picker takes JPEG, PNG and WebP. The browser crops the picture to 3:1 from its centre,
  scales it down to at most 1200 × 400, and sends a JPEG. A phone photo of several megabytes then fits
  the server's 4.5 MB request limit, and its location data is not published.
- 3:1 is the card's usual banner (358 × 120 on a phone and on a wide desktop). The banner is always
  120px high and runs from 288 to about 570px wide, so some window sizes trim the edges a little more.
- A transparent picture, such as a logo, gets a white background: a JPEG would turn it black.
- A picture the browser cannot read is refused in the dialog: "This file can't be used. Choose a JPEG,
  PNG or WebP image."
- The API checks again: at most 2 MB (413), and JPEG, PNG or WebP by the file's first bytes, never by
  its name or declared type (400). SVG is refused, because it can carry scripts.

## 4. The API

| Route | Does | Answers |
| --- | --- | --- |
| `POST /api/classes/{class_id}/image` (multipart `file`) | stores the image and points the class at it | the class row |
| `DELETE /api/classes/{class_id}/image` | clears `image_url`; the web client draws the same gradient without it | the class row |

- Each upload gets a new name, `<class id>/<random>.<ext>`, so no browser or CDN shows the old one.
- Order: check the instructor, store the new file, update the row, then delete the old file. A failed
  delete is logged and leaves an unused file. `banner.svg` is never deleted.
- The delete touches only a path under this class's own folder in the `class` bucket.
- No SQL: the column and the bucket exist, and the server already writes to that bucket with the
  service role.

## 5. Not included

- Choosing an image while creating a class.
- Moving the crop by hand, or a gallery of ready-made banners.
- The image anywhere but the class card.

The bucket is public, as for profile photos and team logos: anyone with an image's address can open it.
