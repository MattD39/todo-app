# Working on this project

## Test lists: keep them short

After each change, the test steps given to the owner must be short and focused:

- Test only what the change touched, plus **one** quick check that the nearest related feature still works.
- Don't re-test screens or features whose code didn't change.
- Group steps that can be done in one go (e.g. "scroll to the bottom, then add an item, then swipe it away").
- Aim for **3–5 iPhone tests and 1–2 computer checks**, unless the change is big. If a change really needs more, say why.
- After a database change, the first step is "restart the dev server".
