# Canvas 62: the Core row follows the update queue

One interactive phone board at 390 x 844 on one page, with a title note and a note beside the board.

| Page | Board | What it shows |
| --- | --- | --- |
| Updates | `CoreFollowsQueue.dc.html` | The queue card and the Core row below it while Update everything runs Supervisor then Core |

## Rules the board carries

- While the queue runs a step, that update's own row shows Update in progress, not Waiting for the
  queue to finish, and never offers Update the Supervisor first.
- A failed attempt that is still shown on a row is cleared as soon as a new attempt of the same
  update starts.
- The Supervisor answers "supervisor needs to be updated first" for a short while after its own
  update, while it restarts. That answer is queued and tried again on its own, like "not ready, try
  again later", instead of failing the update. The queue card and the row show the next try on the
  24-hour clock and the try count.
- If a newer Supervisor has arrived by then, the queue updates the Supervisor again before Core,
  at most twice in one run, and says why.
- A refusal of a Core or operating system update that comes back while the connection stays up is a
  real refusal: the queue stops at once instead of showing Updating until the 8 minute wait runs out.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`
(`running`, `supervisor-wait`, `supervisor-again`, `finished`, `before`). Turning `motion` off, or a
reduced-motion preference, stops every animation.

## Motion

The queue card and the row rise in, the spinner turns, the queued clock pulses, the old red box on
the before stage shakes once.
