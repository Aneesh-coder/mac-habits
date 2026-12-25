import AppKit

/// Clicks, keys, starts. Everything here says when it happened (`at`, ms on this program's clock), so that the look afterwards knows from when on to count.
enum Act {
    // MARK: Keys, on the American keyboard that a new Mac has
    static let codes: [String: CGKeyCode] = {
        var all: [String: CGKeyCode] = ["return": 36, "tab": 48, "space": 49, "delete": 51, "escape": 53, "left": 123, "right": 124, "down": 125, "up": 126, "home": 115, "end": 119, "pageup": 116, "pagedown": 121, "forwarddelete": 117,
                                        "-": 27, "=": 24, "[": 33, "]": 30, "\\": 42, ";": 41, "'": 39, ",": 43, ".": 47, "/": 44, "`": 50]
        for (letter, code) in zip("asdfhgzxcv", 0...9) { all[String(letter)] = CGKeyCode(code) }
        for (letter, code) in [("b", 11), ("q", 12), ("w", 13), ("e", 14), ("r", 15), ("y", 16), ("t", 17), ("1", 18), ("2", 19), ("3", 20), ("4", 21), ("6", 22), ("5", 23), ("9", 25), ("7", 26), ("8", 28), ("0", 29), ("o", 31), ("u", 32), ("i", 34), ("p", 35), ("l", 37), ("j", 38), ("k", 40), ("n", 45), ("m", 46)] { all[letter] = CGKeyCode(code) }
        return all
    }()
    /// Arrows and the keys around them say more than their number on a real keyboard, and macOS's own shortcuts (Control and Up for Mission Control) look at that.
    static func extra(_ code: CGKeyCode) -> CGEventFlags { (123...126).contains(code) ? [.maskSecondaryFn, .maskNumericPad] : [115, 116, 117, 119, 121].contains(code) ? .maskSecondaryFn : [] }
    static let holds: [(name: String, code: CGKeyCode, flag: CGEventFlags)] = [("ctrl", 59, .maskControl), ("alt", 58, .maskAlternate), ("shift", 56, .maskShift), ("cmd", 55, .maskCommand)]
    /// "cmd+shift+n". The keys that are held go down first and come up last, as on a keyboard: macOS's own shortcuts look at them.
    static func chord(_ text: String) -> [String: Any] {
        let parts = text.split(separator: "+").map(String.init), held = holds.filter { parts.dropLast().contains($0.name) }
        guard let last = parts.last, let code = codes[last], held.count == parts.count - 1 else { return ["error": "no such keys"] }
        let at = Hand.does { () -> Double in
            func half(_ code: CGKeyCode, _ down: Bool, _ flags: CGEventFlags) { guard let e = CGEvent(keyboardEventSource: Hands.source, virtualKey: code, keyDown: down) else { return }; e.flags = flags; e.post(tap: .cghidEventTap) }
            var flags: CGEventFlags = []
            for one in held { flags.insert(one.flag); half(one.code, true, flags); Hand.wait(8) }
            let own = flags.union(extra(code)); half(code, true, own); Hand.wait(30); half(code, false, own); let t = now()
            for one in held.reversed() { Hand.wait(8); flags.remove(one.flag); half(one.code, false, flags) }
            return t
        }
        return ["at": at]
    }
    /// Words, letter by letter, whatever keyboard is set.
    static func type(_ text: String, every: Double = 24) -> [String: Any] {
        let at = Hand.does { () -> Double in
            for c in text {
                let units = Array(String(c).utf16)
                for down in [true, false] {
                    guard let e = CGEvent(keyboardEventSource: Hands.source, virtualKey: c == "\n" ? 36 : c == "\t" ? 48 : 0, keyDown: down) else { continue }
                    if c != "\n", c != "\t" { e.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units) }
                    e.flags = []; e.post(tap: .cghidEventTap); Hand.wait(every / 2)
                }
            }
            return now()
        }
        return ["at": at]
    }

    // MARK: Clicks
    static func middle(_ e: AXUIElement) -> CGPoint? { Tree.frame(e).flatMap { $0.width >= 1 && $0.height >= 1 ? CGPoint(x: $0.midX, y: $0.midY) : nil } }
    static func onAScreen(_ p: CGPoint) -> Bool { var n: UInt32 = 0; return CGGetDisplaysWithPoint(p, 0, nil, &n) == .success && n > 0 }
    /// What does macOS find in the middle of an element? "itself", "a part of it", "what holds it", or something else that lies over it.
    static func under(_ e: AXUIElement, _ p: CGPoint) -> String {
        guard let hit = Look.at(p) else { return "nothing" }
        if Look.same(hit, e) { return "itself" }
        func climbs(_ from: AXUIElement, to: AXUIElement) -> Bool { var one = Look.above(from); for _ in 0..<15 { guard let e = one else { return false }; if Look.same(e, to) { return true }; one = Look.above(e) }; return false }
        return climbs(hit, to: e) ? "a part of it" : climbs(e, to: hit) ? "what holds it" : "something else (" + Tree.text(hit, "AXRole") + ")"
    }
    static func click(_ p: CGPoint, right: Bool, twice: Bool) -> Double {
        if !right { let one = Hands.click(p, hold: 40); if !twice { return one.up }; return Hand.does { Hand.wait(60); return Hands.click(p, hold: 40, clicks: 2, move: false).up } }
        return Hand.does {
            Hands.mouse(.mouseMoved, p); Hand.wait(4)
            for type in [CGEventType.rightMouseDown, .rightMouseUp] { CGEvent(mouseEventSource: Hands.source, mouseType: type, mouseCursorPosition: p, mouseButton: .right)?.post(tap: .cghidEventTap); Hand.wait(40) }
            return now()
        }
    }
    static let answers: [AXError: String] = [.success: "done", .cannotComplete: "no answer in time", .actionUnsupported: "not possible", .invalidUIElement: "gone", .attributeUnsupported: "not possible", .failure: "failed", .notImplemented: "not possible", .apiDisabled: "no right"]
    /// Lets an element do what it offers. An app that opens a menu or a question by it often answers only when that is closed again, so nobody waits for the answer longer than a moment.
    static func perform(_ e: AXUIElement, _ action: String) -> (at: Double, code: () -> String) {
        let at = now(), done = DispatchSemaphore(value: 0); var code: AXError?
        DispatchQueue.global(qos: .userInteractive).async { code = AXUIElementPerformAction(e, action as CFString); done.signal() }
        return (at, { done.wait(timeout: .now() + 1.5) == .success ? code.map { answers[$0] ?? "error \($0.rawValue)" } ?? "" : "no answer in time" })
    }

    // MARK: One try: does it do what it says, and when is that seen?
    static let states = ["AXValue", "AXSelected", "AXExpanded", "AXDisclosing"]
    /// What the element says about its own state, as one text. nil: it is gone.
    static func state(_ e: AXUIElement) -> String? {
        guard let v = Look.many(e, states + ["AXRole"]), v[4] != nil else { return nil }
        return zip(states, v).compactMap { name, one in Look.plain(one).map { "\(name.dropFirst(2)) \($0)" } }.joined(separator: ", ")
    }
    /// `ref`: the element that is clicked or pressed. `watch`: the one whose state should change by it (the same one, if none is named); `menu`: a menu should open instead.
    /// The watched element is asked every few ms. If it is gone, the window is searched for one with the same role and names, as somebody who tests would do.
    static func attempt(_ e: AXUIElement, _ watched: AXUIElement, action: String?, menu: Bool, limit: Double) -> [String: Any] {
        let was = state(watched), marks = ["AXRole", "AXSubrole", "AXIdentifier", "AXTitle", "AXDescription"], who = marks.map { Tree.text(watched, $0) }
        let window = Tree.read(e, "AXWindow").flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }, menus = Look.menuWindows().count
        var out: [String: Any] = ["was": was ?? NSNull()], from: Double, code: (() -> String)?
        if let action { let done = perform(e, action); from = done.at; code = done.code }
        else {
            guard let p = middle(e), onAScreen(p) else { return ["error": "not on the screen"] }
            out["under"] = under(e, p); from = click(p, right: false, twice: false)
        }
        var seen: Double?, alive = true, current: AXUIElement? = watched, asked = now()
        until(limit, every: 4) {
            if menu { if Look.menuWindows().count > menus { seen = now() }; return seen != nil }
            if let one = current { if let s = state(one) { if s != was { seen = now(); out["is"] = s }; return seen != nil }; current = nil; alive = false }
            // Gone: an app made a new element in its place.
            if now() - asked > 40, let window { current = Tree.find(window) { one in zip(marks, who).allSatisfy { Tree.text(one, $0) == $1 } }; asked = now() }
            return false
        }
        out["at"] = from; out["ms"] = seen.map { $0 - from } ?? NSNull(); out["alive"] = alive && state(watched) != nil
        if let code { out["code"] = code() }
        return out
    }

    // MARK: Apps
    static func pid(_ id: String) -> pid_t? { NSRunningApplication.runningApplications(withBundleIdentifier: id).first { !$0.isTerminated }?.processIdentifier }
    static func open(_ id: String, _ files: [String], limit: Double) -> [String: Any] {
        guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) else { return ["error": "not on this Mac"] }
        let set = NSWorkspace.OpenConfiguration(); set.activates = true; set.addsToRecentItems = false
        let before = pid(id).map { windowsOnScreen($0, layer: nil).count } ?? 0, t = now(), done = DispatchSemaphore(value: 0); var app: NSRunningApplication?, why = ""
        let end: (NSRunningApplication?, Error?) -> Void = { a, e in app = a; why = e.map { "error \(($0 as NSError).code)" } ?? ""; done.signal() }
        let urls = files.map { $0.contains("://") ? URL(string: $0)! : URL(fileURLWithPath: $0) }
        if urls.isEmpty { NSWorkspace.shared.openApplication(at: url, configuration: set, completionHandler: end) } else { NSWorkspace.shared.open(urls, withApplicationAt: url, configuration: set, completionHandler: end) }
        until(limit, every: 5) { RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.001)); return done.wait(timeout: .now()) == .success }
        guard let pid = app?.processIdentifier ?? pid(id) else { return ["error": "did not start" + (why.isEmpty ? "" : " (" + why + ")")] }
        // An app that is there already may show a file in a window that it has, so there nobody waits long for another one.
        let started = now() - t, end_ = t + limit
        let window = until(before > 0 ? min(3000, max(0, end_ - now())) : max(0, end_ - now()), every: 5) { windowsOnScreen(pid, layer: nil).count > before }
        let tree = window == nil ? nil : until(max(0, end_ - now()), every: 5) { !Tree.windows(pid).isEmpty }
        let info = Bundle(url: url)?.infoDictionary
        return ["pid": Int(pid), "at": t, "version": info?["CFBundleShortVersionString"] as? String ?? "", "started": started, "window": window.map { $0 - t } ?? NSNull(), "tree": tree.map { $0 - t } ?? NSNull()]
    }
    static func quit(_ pid: pid_t) -> [String: Any] {
        guard let app = NSRunningApplication(processIdentifier: pid) else { return ["gone": true] }
        let gone = { kill(pid, 0) != 0 }
        app.terminate(); if until(2500, every: 20, gone) == nil { app.forceTerminate(); until(2500, every: 20, gone) }
        return ["gone": gone()]
    }
    /// Which programs have something at the right end of the menu bar? Another one on each macOS.
    static func bars(limit: Double) -> [[String: Any]] {
        let end = now() + limit
        return NSWorkspace.shared.runningApplications.compactMap { app in
            guard now() < end, let bar = Tree.read(Tree.app(app.processIdentifier), "AXExtrasMenuBar"), CFGetTypeID(bar) == AXUIElementGetTypeID() else { return nil }
            let n = Tree.children(bar as! AXUIElement).count
            return n == 0 ? nil : ["pid": Int(app.processIdentifier), "id": app.bundleIdentifier ?? "", "name": app.localizedName ?? "", "n": n]
        }
    }
}
