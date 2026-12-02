# Working on this project

## Test lists: only what the change could have broken

After each change, the test steps given to the owner must be short and focused.

**Before including any test, ask: "Could this change have broken this?"**
If the answer is no, leave the test out, even if it was in an earlier list,
even if it feels reassuring. Tests that can't fail because of this change
cost the owner time and catch nothing.

- Test only what the change touched.
- At most **one** nearby check, and only for something right next to the
  changed code (it shares the code or sits on the same screen part). Not a
  general re-check of the feature.
- Don't re-test screens, features or behaviour whose code didn't change, or
  that were already tested and aren't affected (e.g. a change to the space
  at the bottom of a list doesn't need drag tests).
- Group steps that can be done in one go.
- Aim for **3–5 iPhone tests and 1–2 computer checks**, fewer when the change
  is small. If a change really needs more, say why.
- After a database change, the first step is "restart the dev server".
