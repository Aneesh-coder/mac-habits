# mac-habits

How do Macs take the clicks and keys that a program sends? Tests of user interfaces are full of guessed pauses: 50 ms here, half a second there. This tool measures instead of guessing. It clicks and types on a real macOS again and again, with many different pauses, and counts what arrived.

## What it measures

It opens two small windows of its own (one made with AppKit, one with SwiftUI) and a few apps that come with every Mac: Calculator, TextEdit, Finder, Safari with a page from the same machine, and System Settings, where it only looks and presses nothing.

| name in the table | question |
|---|---|
| `click.hold` | How long must a click be held so that it arrives? |
| `click.gap.other`, `click.gap.same` | How soon may the next click follow, on another button or on the same one? |
| `calculator.row.hold...` | Six keys in a row: which hold and which pause does the Calculator take? |
| `click.arrives` | How long after the end of the click does the app act on it? |
| `click.behind` | Does a button take the first click into a window that isn't in front? "From 1 click" means that it always did. "From 2 clicks" means that macOS used the first one up to bring the window forward. The bare view (`raw`) asks macOS for the first click and stands there for comparison. |
| `double.*` | When are two clicks a double click, by time and by distance? |
| `keys.after.window`, `keys.every` | Are letters lost right after a window was asked for, or when they come very fast? |
| `sheet.click`, `menu.opens`, `menu.click` | From when on do sheets and menus take a click? |
| `late.tree`, `late.picture` | How long after a click do the accessibility tree and the picture on the screen show what happened? |
| `look.tree`, `look.picture` | How long does one look take, in the same place where `late.*` was measured? In the tool's own windows a look at the tree reads one label, in the Calculator and on the web page the whole window. |
| `start.first.*`, `start.again.*`, `window.opens`, `pane.*`, `rows.tree` | How long until a window is there, is in the accessibility tree, and stands still? |

## Start it

**On GitHub.** Open Actions, choose Measure, press Run workflow. It never starts by itself.

- `kinds`: which kind of Mac. `macos-15`, `macos-26` and `xcode-27` (macOS 27) have Apple chips, `macos-15-intel` and `macos-26-intel` have Intel chips. `all` takes the five of them, one job each.
- `minutes`: how long each one measures. Every run plays every part once, however short it is, so 2 can become 5 or 6. The parts that matter most come first: Calculator, holding, pauses between clicks, double clicks, keys. In this first round each part gets as much time as it should need to try all its values once. If the time is over earlier, some values are missing, and `notes.txt` names them. From 8 minutes on, the second half is measured with all cores busy.

Begin with `macos-26` and 2 minutes. That run shows whether anything is missing.

**On a Mac of your own**, only if it is there for tests: the tool moves the pointer, types, and quits the apps named above (the Finder goes on, only the window that was opened is closed).

    ./run.sh build && ./run.sh check
    ./run.sh measure 7 --this-mac-is-only-for-tests
    ./run.sh report

The terminal needs the rights Accessibility and Screen Recording (System Settings, Privacy & Security). `./run.sh check` needs none: it plays only in the tool's own windows, and for about three seconds it keeps all cores busy to see whether the tool still waits exactly. Each run overwrites the one before in `results/`.

## What comes out

The page of the run shows the table. The artifact holds:

- `rights.txt`: which rights the tool had, and which one is missing.
- `notes.txt`: what could not be measured and why, how many tries came later than meant, which values are missing, what hung, and how long each part took.
- `table.md`: the table.
- `quiet-1.json`, `busy-1.json` and so on: all numbers, and every single try with what it was meant to be (`x`) and what it really was (`real`). `node report.js <folder>` joins the artifacts of several runs in one table.

All of this is also there when a right is missing. Without Accessibility, only the start times of the apps can be measured; without Screen Recording, everything except `late.picture` and `look.picture`. The run is then red, and says what was missing. A part that hangs is ended after its own time limit and left out, and the rest goes on.

The files name the version and build of macOS, the chip, the number of cores, the memory, the size of the screen, the double-click time that is set, the date, the rights and the program that holds them. They hold no name of a person or a Mac, no serial number, and nothing that stood on the screen.

## What the numbers mean

**Nothing lost from 30 ms** means: at 30 ms and at every longer value that was tried, all tries arrived. For double clicks it is the other way round, because two clicks far apart are none: **up to 450 ms** means that at 450 and at every smaller value all pairs counted as a double click. **At no value** means that even the longest value lost something (for double clicks, the smallest).

**Could still be lost** says how far to trust that. If 20 tries out of 20 arrived, up to 17 in 100 could still get lost without this run having shown it. More runs make this number smaller. A value with only a few tries says little.

**p10, p50, p90**: one in ten was quicker than p10, half were quicker than p50, nine in ten were quicker than p90.

From when on the times count:

- `late.*`: in the tool's own windows from the moment the app acted, in the Calculator from the end of the click, on the web page from the moment the page's word of the change arrived.
- `click.arrives`, `click.gap.*`, `double.gap.*`, `calculator.row.*`, `menu.click`, `keys.after.window`: from the end of the click or key press before. The first click of a double click is held for 30 ms, in the Finder for 40. `menu.opens`: from the press of the button.
- `sheet.click`, and `window.opens` in the tool's own window: from the moment the app was asked for it.
- `start.*`, `pane.*`, `rows.tree`, and `window.opens` in other apps: from the order to open.

**How exact the pauses are.** macOS wakes a waiting program late: in this tool's first run on GitHub 20 ms became 56. So the clicks and keys come from a thread that macOS lets go before all others, and it doesn't sleep through the last 60 ms of a pause, or through a short pause at all. The check of the tool waits 5, 20 and 100 ms, twenty times each, first quietly and then with all cores busy, and says how long it really took in the middle and at worst.

**A try counts under the time that it really was.** When each click and key was given to macOS is written down for every try. If one came later than meant, the try counts under the largest planned value that its real pause reaches: a click that was held for 55 ms instead of 20 stands under 50, because it was held for at least 50. The table then says what it really was, as in `50: 1/1 (really 55 to 55 ms)`. And if no try came near a value (4 ms more, or a tenth more for a long pause), the limit is the shortest pause that was really tried: **from 55 ms**, not from 50. For double clicks the value itself stays, because there the shorter pause is the easier one.

A row of keys counts for a value only when all its pauses lie near this one value, and in the Calculator all the times the keys were held, too. For `keys.after.window` the pauses between the letters have to be right, for `double.far.*` the pause between the clicks has to be far below the limit. Rows and pairs that are not like that count for no value, but stay in the numbers, and `notes.txt` lists them with their shortest and longest pause. Only a try whose real time is not known is left out, with a note.

**How exact `late.*` is.** A change is seen only by the next look after it, and looks at the tree and at the picture take turns. So a `late.*` time can be too long by about two looks of its own kind and one of the other. `look.*` for the same place says how long those are. On the web page it can also be a little too short, because the page's word takes a moment to arrive.

**These are virtual machines, not laptops.** GitHub's Macs are virtual machines on Apple hardware. What macOS and the apps do with a click is the same as on any Mac. The times are not: expect others on a laptop on a desk. Each file says so with `virtual`.

## Licence

See [LICENSE](LICENSE).
