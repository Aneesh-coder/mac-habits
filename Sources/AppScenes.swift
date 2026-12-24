import AppKit

/// Apps that come with macOS, on a machine that is there for tests and thrown away afterwards. main.swift lets nothing in here run anywhere else.
struct Apps {
    let results: Results, web: String?
    var late: Bool { now() > sceneEnd }
    /// The apps that are started and quit here. The Finder runs always.
    static let ids = ["com.apple.calculator": "calculator", "com.apple.TextEdit": "textedit", "com.apple.Safari": "safari", "com.apple.systempreferences": "settings"]
    /// What a scene that had to be ended left open.
    func tidy() { for id in Apps.ids.keys { for app in NSRunningApplication.runningApplications(withBundleIdentifier: id) { close(app) } } }
    /// All that can be measured without any right: how long until an app that was started has a window.
    func starts(first: Bool) { for (id, place) in Apps.ids.sorted(by: { $0.key < $1.key }) where !late { close(start(id, place, first: first)) } }

    func open(_ id: String, _ files: [URL] = []) -> NSRunningApplication? {
        guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) else { results.note(id, "not on this Mac"); return nil }
        let set = NSWorkspace.OpenConfiguration(); set.activates = true; set.addsToRecentItems = false
        var app: NSRunningApplication?, done = false
        let end_: (NSRunningApplication?, Error?) -> Void = { a, _ in app = a; done = true }
        if files.isEmpty { NSWorkspace.shared.openApplication(at: url, configuration: set, completionHandler: end_) } else { NSWorkspace.shared.open(files, withApplicationAt: url, configuration: set, completionHandler: end_) }
        until(30_000) { RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.001)); return done }
        if app == nil { results.note(id, "did not start") }
        return app
    }
    func close(_ app: NSRunningApplication?) {
        guard let app else { return }
        // Asked by its number: what NSRunningApplication says stands still while no run loop turns.
        let pid = app.processIdentifier, gone = { kill(pid, 0) != 0 }
        app.terminate(); if until(3000, every: 20, gone) == nil { app.forceTerminate(); until(3000, every: 20, gone) }
    }
    /// From the order to start until there is a window, until the tree has it, and until the tree stops growing. The very first start of a job counts for itself.
    func start(_ id: String, _ place: String, _ files: [URL] = [], first: Bool) -> NSRunningApplication? {
        let t = now(), kind = first ? "start.first" : "start.again"
        guard let app = open(id, files) else { return nil }
        let pid = app.processIdentifier
        guard let window = until(30_000, { !windowsOnScreen(pid).isEmpty }) else { results.note(place, "no window"); return app }
        results.time(kind + ".window", place, window - t)
        guard AXIsProcessTrusted() else { return app }
        guard let tree = until(15_000, { !Tree.windows(pid).isEmpty }) else { results.note(place, "window not in the tree"); return app }
        results.time(kind + ".tree", place, tree - t)
        var last = -1, since = now()
        until(10_000, every: 30) { let n = Tree.windows(pid).first.map { Tree.all($0, most: 600).count } ?? 0; if n != last { last = n; since = now() }; return n > 1 && now() - since > 400 }
        results.time(kind + ".still", place, since - t)
        return app
    }

    // MARK: Calculator
    static let words = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]
    func digits(_ window: AXUIElement) -> String {
        Tree.all(window).filter { Tree.text($0, "AXRole") == "AXStaticText" }.flatMap { [Tree.text($0, "AXValue"), Tree.text($0, "AXDescription")] }.map { $0.filter(\.isNumber) }.max { $0.count < $1.count } ?? ""
    }
    /// A row of six keys, held and spaced in every mixture: which of them does the real Calculator take?
    func calculator(first: Bool) {
        guard let app = start("com.apple.calculator", "calculator", first: first) else { return }
        defer { close(app) }
        guard let window = Tree.windows(app.processIdentifier).first else { return }
        let keys = (1...6).compactMap { n in Tree.called(window, ["\(n)", Apps.words[n]]).flatMap { Tree.frame($0) } }.map { CGPoint(x: $0.midX, y: $0.midY) }
        guard keys.count == 6 else { results.note("calculator", "keys not in the tree"); return }
        func clear() { for _ in 0..<2 { Hands.key(53); rest(60) }; until(800, every: 10) { digits(window).count <= 1 } }
        for t in results.turns(Bench.rowHolds.map { Bench.row + String(Int($0)) }, "calculator") where !late {
            clear()
            let hold = Double(t.habit.dropFirst(Bench.row.count))!
            let real = Hand.does { () -> [(down: Double, up: Double)] in
                var all: [(down: Double, up: Double)] = []
                for k in keys { Hands.mouse(.mouseMoved, k); Hand.wait(until: all.last.map { $0.up + t.x } ?? now() + 4); all.append(Hands.click(k, hold: hold, move: false)) }
                return all
            }
            func inOrder() -> Int { var next = 1; for c in digits(window) { if c.wholeNumberValue == next { next += 1 } }; return min(6, next - 1) }
            rest(60); until(700, every: 15) { inOrder() == 6 }
            results.tried(t, real: zip(real.dropFirst(), real).map { $0.down - $1.up }, hold: real.map { $0.up - $0.down }, sent: 6, arrived: inOrder())
        }
        // Then how late the display and the tree are, if there is time left.
        for _ in 0..<6 where !late {
            clear(); rest(250)
            guard let r = Tree.frame(window)?.insetBy(dx: 12, dy: 12) else { results.note("calculator", "window not in the tree"); break }
            let top = CGRect(x: r.minX, y: r.minY + 20, width: r.width, height: r.height * 0.18)
            // The key itself lights up when it is pressed, so only the place of the display is looked at.
            let old = Pixels.mark(top); let t = Hands.click(keys[4], hold: 60)
            if old == nil, Pixels.allowed { results.note("calculator", "no picture came") }
            var seen: Double?, drawn: Double?
            // A look at the tree here reads the whole window.
            until(3000, every: 1) {
                if seen == nil, results.look("tree", "calculator", { digits(window) == "5" }) { seen = now() }
                if drawn == nil, let old, results.look("picture", "calculator", { Pixels.changed(top, old) }) { drawn = now() }
                return seen != nil && (drawn != nil || old == nil)
            }
            if let s = seen { results.time("late.tree", "calculator", s - t.up) } else { results.note("calculator", "display not in the tree") }
            if let d = drawn { results.time("late.picture", "calculator", d - t.up) } else if old != nil { results.note("calculator", "picture never showed it") }
        }
    }

    // MARK: TextEdit
    func textEdit(first: Bool) {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("habits.txt"); try? "".write(to: file, atomically: true, encoding: .utf8)
        guard let app = start("com.apple.TextEdit", "textedit", [file], first: first) else { return }
        defer { close(app) }
        let pid = app.processIdentifier
        func box() -> String? { (Tree.read(Tree.app(pid), "AXFocusedWindow").map { $0 as! AXUIElement }).flatMap { w in Tree.find(w) { Tree.text($0, "AXRole") == "AXTextArea" } }.map { Tree.text($0, "AXValue") } }
        // Once only looking, so that the time of the window isn't mixed up with the time of the letters; then with letters.
        for turn in [nil] + results.turns(["keys.after.window"], "textedit").map({ Optional($0) }) where !late {
            let before = windowsOnScreen(pid).count, t = now()
            let real = Hand.does { () -> (from: Double, to: [Double]) in let order = Hands.key(45, .maskCommand); return (order.up, turn.map { Hands.letters(8, every: 12, from: order.up + $0.x) } ?? []) }
            guard let there = until(3000, { windowsOnScreen(pid).count > before }) else { results.note("textedit", "no new window"); continue }
            rest(500)
            if let turn { results.tried(turn, real: [real.to[0] - real.from], beside: [Beside(meant: 12, real: between(real.to), most: nil)], sent: 8, arrived: rightLetters(box() ?? "")) } else { results.time("window.opens", "textedit", there - t) }
            // Empty the box first, so that closing asks nothing.
            Hands.key(0, .maskCommand); rest(40); Hands.key(51); rest(80); Hands.key(13, .maskCommand); until(1500, every: 10) { windowsOnScreen(pid).count <= before }
        }
    }

    // MARK: Finder
    /// A folder with many files opens: the window, its rows in the tree, and a double click on a row.
    func finder(folder: URL) {
        guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else { results.note("finder", "not running"); return }
        let pid = app.processIdentifier, before = windowsOnScreen(pid).count, t = now()
        NSWorkspace.shared.open(folder)
        guard let there = until(8000, { windowsOnScreen(pid).count > before }) else { results.note("finder", "no window"); return }
        results.time("window.opens", "finder", there - t); rest(200); Tree.raise(pid)
        // Each view of the Finder writes a file's name somewhere else.
        func called(_ e: AXUIElement, _ start: String) -> Bool { ["AXTextField", "AXStaticText", "AXImage"].contains(Tree.text(e, "AXRole")) && ["AXValue", "AXFilename", "AXTitle", "AXDescription"].contains { Tree.text(e, $0).hasPrefix(start) } }
        func names(_ start: String = "habit-") -> [AXUIElement] { Tree.windows(pid).first.map { w in Tree.all(w, most: 900).filter { called($0, start) } } ?? [] }
        if let rows = until(6000, every: 10, { !names().isEmpty }) { results.time("rows.tree", "finder", rows - t) } else { results.note("finder", "rows not in the tree") }
        for t in results.turns(["double.opens"], "finder") where !late {
            guard let row = names("habit-0folder").first, let r = Tree.frame(row) else { results.note("finder", "folder not in the tree"); break }
            let title = Tree.windows(pid).first.map { Tree.text($0, "AXTitle") }, p = CGPoint(x: r.midX, y: r.midY)
            let gap = Hand.does { () -> Double in let one = Hands.click(p, hold: 40); Hand.wait(until: one.up + t.x); return Hands.click(p, hold: 40, clicks: 2, move: false).down - one.down - 40 }
            let opened = until(1500, every: 10) { Tree.windows(pid).first.map { Tree.text($0, "AXTitle") } != title }
            results.tried(t, real: [gap], arrived: opened == nil ? 0 : 1)
            if opened != nil { Hands.key(33, .maskCommand) }
            rest(700)
        }
        Hands.key(13, .maskCommand); rest(300)
    }

    // MARK: System Settings, looking only: nothing in there is clicked.
    func settings(first: Bool) {
        guard let app = start("com.apple.systempreferences", "settings", first: first) else { return }
        defer { close(app) }
        let pid = app.processIdentifier
        for (pane, url) in [("displays", "com.apple.Displays-Settings.extension"), ("sound", "com.apple.Sound-Settings.extension"), ("keyboard", "com.apple.Keyboard-Settings.extension")] where !late {
            guard let address = URL(string: "x-apple.systempreferences:" + url), let top = Tree.windows(pid).first else { continue }
            let old = Tree.text(top, "AXTitle"), t = now(); NSWorkspace.shared.open(address)
            guard let named = until(8000, every: 5, { Tree.windows(pid).first.map { Tree.text($0, "AXTitle") } != old }) else { results.note("settings", "pane did not open"); continue }
            var last = -1, since = now()
            until(8000, every: 30) { let n = Tree.windows(pid).first.map { Tree.all($0, most: 900).count } ?? 0; if n != last { last = n; since = now() }; return now() - since > 500 }
            results.time("pane.title", "settings-" + pane, named - t); results.time("pane.still", "settings-" + pane, since - t)
        }
    }

    // MARK: Safari with a page of our own from this machine
    func got(_ path: String) -> [String: Any] {
        guard let web, let url = URL(string: web + path) else { return [:] }
        var data = Data(); let here = DispatchSemaphore(value: 0)
        let task = URLSession.shared.dataTask(with: URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2)) { d, _, _ in data = d ?? Data(); here.signal() }
        task.resume(); guard here.wait(timeout: .now() + 2.5) == .success else { task.cancel(); return [:] }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }
    func safari(first: Bool) {
        guard let web, let page = URL(string: web + "/") else { results.note("safari", "no page server"); return }
        _ = got("/forget")
        guard let app = start("com.apple.Safari", "safari", [page], first: first) else { return }
        defer { close(app) }
        let pid = app.processIdentifier
        guard until(15_000, every: 50, { got("/events")["ready"] as? Bool == true }) != nil else { results.note("safari", "page never came"); return }
        func part(_ name: String) -> AXUIElement? { Tree.windows(pid).first.flatMap { Tree.called($0, [name]) } }
        var spots: [String: CGPoint] = [:]
        until(8000, every: 100) { for n in ["Alpha", "Beta", "Late"] where spots[n] == nil { spots[n] = part(n).flatMap { Tree.frame($0) }.map { CGPoint(x: $0.midX, y: $0.midY) } }; return spots.count == 3 }
        guard let a = spots["Alpha"], let b = spots["Beta"], let later = spots["Late"] else { results.note("safari", "buttons not in the tree"); return }
        func clicks() -> [String] { got("/events")["clicks"] as? [String] ?? [] }
        for _ in 0..<4 where !late {
            // The page puts a new heading in and tells the server when: how much later does the tree have it?
            _ = got("/forget"); Hands.click(later, hold: 40)
            // A look at the tree here reads the whole window.
            var seen: Double?; until(4000, every: 2) { if results.look("tree", "web", { part("Fresh") != nil }) { seen = now() }; return seen != nil }
            rest(100)
            // The answer takes a moment, too: it was right in the middle between question and answer. The page's own word comes over the network, so the tree can have been quicker; that is no time.
            let asked = now(), ago = got("/events")["freshAgo"] as? Double, answered = now()
            if let s = seen, let ago { let ms = s - ((asked + answered) / 2 - ago); if ms >= 0 { results.time("late.tree", "web", ms) } else { results.note("web", "the tree had it before the page's word arrived") } } else { results.note("safari", "new part never in the tree") }
            Hands.click(later, hold: 40); rest(400)
        }
        for t in results.turns(["click.hold", "click.gap.other"], "web") where !late {
            _ = got("/forget")
            if t.habit == "click.hold" { let real = Hands.click(a, hold: t.x); rest(220); results.tried(t, real: [real.up - real.down], arrived: clicks().contains("alpha") ? 1 : 0); continue }
            let gap = Hand.does { () -> Double in let one = Hands.click(a, hold: 40); Hands.mouse(.mouseMoved, b); Hand.wait(until: one.up + t.x); return Hands.click(b, hold: 40, move: false).down - one.up }
            rest(300); let c = clicks()
            results.tried(t, real: [gap], sent: 2, arrived: (c.contains("alpha") ? 1 : 0) + (c.contains("beta") ? 1 : 0))
        }
    }
}
