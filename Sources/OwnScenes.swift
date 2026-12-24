import AppKit

/// One turn of a scene plays every value once, all its habits mixed. A scene whose time is over leaves the rest out. The next turn begins with what has the fewest tries (Results.turns). What never had one is named in notes.txt.
struct Bench {
    let results: Results, windows: Windows
    var late: Bool { now() > sceneEnd }
    static let holds: [Double] = [0, 1, 3, 5, 10, 15, 20, 30, 50, 80, 120]
    static let gaps: [Double] = [0, 5, 10, 20, 30, 50, 80, 120, 200, 300]
    static let delays: [Double] = [0, 20, 50, 100, 200, 400, 800]
    static let pairs: [Double] = [30, 100, 200, 300, 400, 450, 500, 600], far: [Double] = [1, 2, 4, 6, 10, 20]
    static let row = "calculator.row.hold", rowHolds: [Double] = [0, 5, 10, 20, 40, 80]
    /// Every value that is tried anywhere.
    static let plan: [Plan] = [
        Plan(scene: "hold", habit: "click.hold", place: "raw", unit: "ms", values: holds), Plan(scene: "hold", habit: "click.hold", place: "appkit", unit: "ms", values: holds),
        Plan(scene: "hold-swiftui", habit: "click.hold", place: "swiftui", unit: "ms", values: holds), Plan(scene: "safari", habit: "click.hold", place: "web", unit: "ms", values: holds),
        Plan(scene: "gap", habit: "click.gap.other", place: "appkit", unit: "ms", values: gaps), Plan(scene: "gap", habit: "click.gap.same", place: "appkit", unit: "ms", values: gaps),
        Plan(scene: "gap-swiftui", habit: "click.gap.other", place: "swiftui", unit: "ms", values: gaps), Plan(scene: "gap-swiftui", habit: "click.gap.same", place: "swiftui", unit: "ms", values: gaps),
        Plan(scene: "safari", habit: "click.gap.other", place: "web", unit: "ms", values: gaps),
        Plan(scene: "double", habit: "double.gap.uncounted", place: "raw", unit: "ms", values: pairs), Plan(scene: "double", habit: "double.gap.counted", place: "raw", unit: "ms", values: pairs),
        Plan(scene: "double", habit: "double.far.uncounted", place: "raw", unit: "px", values: far), Plan(scene: "double", habit: "double.far.counted", place: "raw", unit: "px", values: far),
        Plan(scene: "finder", habit: "double.opens", place: "finder", unit: "ms", values: [60, 150, 300, 450]),
        Plan(scene: "keys", habit: "keys.after.window", place: "appkit", unit: "ms", values: delays), Plan(scene: "textedit", habit: "keys.after.window", place: "textedit", unit: "ms", values: delays),
        Plan(scene: "keys", habit: "keys.every", place: "appkit", unit: "ms", values: [0, 1, 2, 5, 10, 20, 40]),
        Plan(scene: "sheets", habit: "sheet.click", place: "appkit", unit: "ms", values: delays), Plan(scene: "menus", habit: "menu.click", place: "appkit", unit: "ms", values: delays),
        Plan(scene: "behind", habit: "click.behind", place: "raw", unit: "click", values: [1, 2]),
        Plan(scene: "behind", habit: "click.behind", place: "appkit", unit: "click", values: [1, 2]), Plan(scene: "behind", habit: "click.behind", place: "swiftui", unit: "click", values: [1, 2]),
    ] + rowHolds.map { Plan(scene: "calculator", habit: row + String(Int($0)), place: "calculator", unit: "ms", values: [0, 10, 30, 60, 120, 250]) }

    /// How long a click must be held, on a bare view, an AppKit button and a SwiftUI button.
    func hold(_ place: String, _ id: String, window: String) {
        Hands.insideWindow = window
        for t in results.turns(["click.hold"], place) where !late {
            windows.forget(); let real = Hands.click(windows.middle(id), hold: t.x)
            let came = id == "raw" ? windows.next(500, "up", id) : windows.next(500, "click", id)
            results.tried(t, real: [real.up - real.down], arrived: came == nil ? 0 : 1)
            if let at = came?["t"] as? Double { results.time("click.arrives", place, at - real.up) }
            rest(90)
        }
    }
    /// How close two clicks may follow each other, on another button and on the same one: from the end of the first to the beginning of the second.
    func gap(_ place: String, _ first: String, _ second: String, window: String) {
        Hands.insideWindow = window; let a = windows.middle(first)
        for t in results.turns(["click.gap.other", "click.gap.same"], place) where !late {
            let same = t.habit == "click.gap.same", b = same ? a : windows.middle(second)
            windows.forget()
            let real = Hand.does { () -> (from: Double, to: Double) in
                let one = Hands.click(a, hold: 40); if !same { Hands.mouse(.mouseMoved, b) }
                Hand.wait(until: one.up + t.x); return (one.up, Hands.click(b, hold: 40, move: false).down)
            }
            func got() -> Int { same ? windows.seen("click", first).count : min(1, windows.seen("click", first).count) + min(1, windows.seen("click", second).count) }
            until(450, every: 5) { got() >= 2 }; results.tried(t, real: [real.to - real.from], sent: 2, arrived: got())
            // The next try comes later than any pause that is tried here.
            rest(real.to + 360 - now())
        }
    }
    /// When two clicks are one double click: by time, by distance, and whether macOS counts by itself or believes the number in the event.
    func double() {
        Hands.insideWindow = "kit"; let p = windows.middle("raw")
        for t in results.turns(["double.gap.uncounted", "double.gap.counted", "double.far.uncounted", "double.far.counted"], "raw") where !late {
            let far = t.unit == "px", pause = far ? 80 : t.x, q = CGPoint(x: p.x + (far ? t.x : 0), y: p.y)
            windows.forget()
            let real = Hand.does { () -> (from: Double, to: Double) in
                let one = Hands.click(p, hold: 30); if far { Hands.mouse(.mouseMoved, q) }
                Hand.wait(until: one.up + pause); return (one.down, Hands.click(q, hold: 30, clicks: t.habit.hasSuffix(".counted") ? 2 : 1, move: false).down)
            }
            until(150, every: 5) { windows.seen("down", "raw").count >= 2 }
            let counted = windows.seen("down", "raw").contains { ($0["n"] as? Int ?? 0) >= 2 }
            // The first press belongs to the time between the two, too: had it lasted longer than its 30 ms, the pause was so much longer. For the distance the time only has to be far from the limit.
            let gap = real.to - real.from - 30, most = NSEvent.doubleClickInterval * 1000 * 0.6
            results.tried(t, real: [far ? t.x : gap], beside: far ? [Beside(meant: pause, real: [gap], most: most)] : [], arrived: counted ? 1 : 0)
            // Until the next one can't be taken for a third click of this one.
            rest(real.to + NSEvent.doubleClickInterval * 1000 + 120 - now())
        }
    }
    /// After a click: when the app has done it, when the accessibility tree says so, when the picture shows it.
    func late(_ place: String, count: String, total: String, patch: String, window: String, tree: AXUIElement?) {
        guard !late else { return }
        Hands.insideWindow = window
        let label = tree.flatMap { top in Tree.find(top) { Tree.text($0, "AXIdentifier") == total } }
        if label == nil, tree != nil { results.note(place, "label not in the tree") }
        func value() -> String { label.map { Tree.text($0, "AXValue") + Tree.text($0, "AXTitle") + Tree.text($0, "AXDescription") } ?? "" }
        let r = (windows.places[patch] ?? label.flatMap { Tree.frame($0) } ?? .zero).insetBy(dx: 2, dy: 2), before = value(), old = Pixels.mark(r)
        if old == nil, Pixels.allowed { results.note(place, "no picture came") }
        windows.forget(); Hands.click(windows.middle(count), hold: 40)
        guard let done = windows.next(600, "click", count)?["t"] as? Double else { results.note(place, "count click lost"); return }
        var seen: Double?, drawn: Double?
        // Both are asked in turns. A look here reads the one label.
        until(1500, every: 1) {
            if seen == nil, label != nil, results.look("tree", place, { value() != before }) { seen = now() }
            if drawn == nil, let old, results.look("picture", place, { Pixels.changed(r, old) }) { drawn = now() }
            return (seen != nil || label == nil) && (drawn != nil || old == nil)
        }
        if label != nil { if let s = seen { results.time("late.tree", place, s - done) } else { results.note(place, "tree never said it") } }
        if old != nil { if let d = drawn { results.time("late.picture", place, d - done) } else { results.note(place, "picture never showed it") } }
        rest(80)
    }
    /// Letters typed soon after a window was asked for, and letters typed fast into a box that is ready.
    func keys() {
        Hands.insideWindow = "kit"
        for t in results.turns(["keys.after.window", "keys.every"], "appkit") where !late {
            windows.ask(["do": "clear"], "clear")
            if t.habit == "keys.every" {
                // The try before may have left another window in front.
                windows.ask(["do": "front", "window": "kit"], "front"); windows.ask(["do": "focus"], "focus"); rest(60); windows.forget()
                let times = Hands.letters(12, every: t.x, hold: 0); func right() -> Int { windows.seen("text", "text").last?["right"] as? Int ?? 0 }
                until(300, every: 10) { right() == 12 }; results.tried(t, real: between(times), sent: 12, arrived: right())
                continue
            }
            windows.ask(["do": "focus"], "focus"); windows.forget()
            let real = Hand.does { () -> (from: Double, to: [Double]) in
                let order = Hands.click(windows.middle("open"), hold: 40); Hands.insideWindow = "extra"; return (order.up, Hands.letters(8, every: 12, from: order.up + t.x))
            }
            func right() -> Int { windows.seen("text", "new").last?["right"] as? Int ?? 0 }
            until(300, every: 10) { right() == 8 }; Hands.insideWindow = "kit"
            results.tried(t, real: [real.to[0] - real.from], beside: [Beside(meant: 12, real: between(real.to), most: nil)], sent: 8, arrived: right())
            if let a = windows.seen("click", "open").first?["t"] as? Double, let b = windows.seen("opened").first?["t"] as? Double { results.time("window.opens", "appkit", b - a) }
        }
        windows.ask(["do": "clear"], "clear")
    }
    /// A sheet comes with a movement. From when on does its button take a click? The time runs from the moment the app was asked for the sheet.
    func sheets() {
        func ready() { Hands.insideWindow = "kit"; windows.ask(["do": "clear"], "clear"); rest(350); windows.forget() }
        func open() -> Double? { Hands.click(windows.middle("sheet"), hold: 40); return windows.next(1500, "click", "sheet")?["t"] as? Double }
        // Once without a click, until it stands still. Where its button is then is what somebody aims at, and it is the same place each time. So nothing has to be asked between the order and the click.
        ready(); guard open() != nil, windows.next(1500, "sheet") != nil else { results.note("appkit", "no sheet"); return }
        rest(900); if let l = windows.ask(["do": "places"], "places") { windows.learn(l) }
        let ok = windows.middle("ok")
        for t in results.turns(["sheet.click"], "appkit") where !late {
            ready()
            let real = Hand.does { () -> Double? in
                guard let asked = open() else { return nil }
                Hands.mouse(.mouseMoved, ok); Hands.insideWindow = "sheet"; Hand.wait(until: asked + t.x); return Hands.click(ok, hold: 40, move: false).down - asked
            }
            if let real { results.tried(t, real: [real], arrived: windows.next(500, "click", "ok") == nil ? 0 : 1) } else { results.note("appkit", "no sheet") }
        }
        Hands.insideWindow = "kit"; windows.ask(["do": "clear"], "clear"); rest(350)
    }
    /// The menu bar: how long until the entries are there, and from when on one takes a click. The time runs from the end of the click on the menu's name.
    func menus() {
        guard let bar = Tree.read(Tree.app(windows.pid), "AXMenuBar").map({ $0 as! AXUIElement }), let tools = Tree.children(bar).first(where: { Tree.text($0, "AXTitle") == "Tools" }), let head = Tree.frame(tools).map({ CGPoint(x: $0.midX, y: $0.midY) }) else { results.note("menu", "no menu bar"); return }
        var entry: CGPoint?
        for _ in 0..<3 where !late {
            let t = Hands.click(head, hold: 40)
            if let shown = until(1500, { !windowsOnScreen(windows.pid, layer: 101).isEmpty }) { results.time("menu.opens", "appkit", shown - t.down) } else { results.note("menu", "no menu on the screen") }
            // Its place is asked for here and not between the two clicks below, where the question would take time that nobody counts.
            rest(200); entry = Tree.find(tools) { Tree.text($0, "AXTitle") == "Two" }.flatMap { Tree.frame($0) }.map { CGPoint(x: $0.midX, y: $0.midY) } ?? entry
            Hands.key(53); rest(300)
        }
        guard let entry else { results.note("menu", "entry not in the tree"); return }
        for t in results.turns(["menu.click"], "appkit") where !late {
            windows.forget()
            let real = Hand.does { () -> Double in
                let name = Hands.click(head, hold: 40); Hands.mouse(.mouseMoved, entry); Hand.wait(until: name.up + t.x); return Hands.click(entry, hold: 40, move: false).down - name.up
            }
            let came = windows.next(700, "menu") != nil
            results.tried(t, real: [real], arrived: came ? 1 : 0)
            if !came { Hands.key(53) }
            rest(250)
        }
    }
    /// The first click into a window that isn't in front: does the button take it, or does macOS use it up to bring the window forward? Then the second one arrives.
    /// The bare view asks macOS for the first click (Windows.swift). If it gets it, the other places were clicked rightly, too.
    func behind(_ finder: NSRunningApplication?) {
        guard let finder, !late else { return }
        for (place, id, window) in [("raw", "raw", "kit"), ("appkit", "a", "kit"), ("swiftui", "s-a", "swift")] {
            Tree.raise(windows.pid, window == "kit" ? "Habits AppKit" : "Habits SwiftUI"); rest(200)
            if !Tree.raise(finder.processIdentifier) { results.note(place, "other app did not come to the front"); continue }
            rest(200); let p = windows.middle(id)
            // A window of the other app over the button would take the click, and it would look as if the button had not.
            if ownerOnTop(at: p) != windows.pid { results.note(place, "a window of another app lay over the button behind, so it was not clicked"); continue }
            for t in results.turns(["click.behind"], place).sorted(by: { $0.x < $1.x }) {
                windows.forget(); Hands.click(p, hold: 40); let came = windows.next(700, id == "raw" ? "up" : "click", id) != nil
                if t.x == 2, !came { results.note(place, "the second click into the window behind did not arrive either, so the place of the button is in doubt") }
                results.tried(t, real: [t.x], arrived: came ? 1 : 0); rest(600)
            }
        }
    }
}
