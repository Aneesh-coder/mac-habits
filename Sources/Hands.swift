import AppKit
import ApplicationServices

/// Clicks and keys as any program sends them: at the entrance of the window server.
enum Hands {
    static let source = CGEventSource(stateID: .hidSystemState)
    /// Set only for the check of this program itself: events go to its own test windows from the inside.
    static var inside: Windows?
    static var insideWindow = "kit"

    static func mouse(_ type: CGEventType, _ p: CGPoint, clicks: Int = 1) {
        if let w = inside {
            if type != .mouseMoved { w.order(["do": "event", "kind": type == .leftMouseDown ? "down" : "up", "window": insideWindow, "x": p.x, "y": p.y, "n": clicks]) }
            return
        }
        let e = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: p, mouseButton: .left)
        e?.setIntegerValueField(.mouseEventClickState, value: Int64(clicks)); e?.post(tap: .cghidEventTap)
    }
    /// Gives back when the button really went down and up again: on a busy Mac a press can last longer than it was meant to.
    @discardableResult static func click(_ p: CGPoint, hold: Double, clicks: Int = 1, move: Bool = true) -> (down: Double, up: Double) {
        if move { mouse(.mouseMoved, p); wait(4) }
        let t = now(); mouse(.leftMouseDown, p, clicks: clicks); wait(hold); let u = now(); mouse(.leftMouseUp, p, clicks: clicks); return (t, u)
    }
    /// Was the time kept? Asked by Results.tried for every try.
    static func kept(_ real: Double, _ meant: Double, within: Double = 4) -> Bool { real - meant < within }
    /// Gives back when the key went up again.
    @discardableResult static func key(_ code: CGKeyCode, _ flags: CGEventFlags = [], hold: Double = 8) -> Double {
        var up = 0.0
        for down in [true, false] {
            let e = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down); e?.flags = flags; up = now(); e?.post(tap: .cghidEventTap)
            if down { wait(hold) }
        }
        return up
    }
    static let codes: [Character: CGKeyCode] = ["a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5, "h": 4, "i": 34, "j": 38, "k": 40, "l": 37]
    /// The first `n` letters of the alphabet, one every `every` ms. Gives back the pauses, as Results.tried wants them: from one letter to the next, and before the first one if it was meant to come `after` ms after `from`.
    @discardableResult static func letters(_ n: Int, every: Double, hold: Double = 1, after: Double = 0, from: Double? = nil) -> [(meant: Double, real: Double)] {
        var pauses: [(meant: Double, real: Double)] = [], last = from
        for c in typedLetters.prefix(n) {
            let t = now(); if let last { pauses.append((pauses.isEmpty && from != nil ? after : every, t - last)) }; last = t
            if let w = inside { w.order(["do": "event", "kind": "key", "window": insideWindow, "text": String(c)]) } else { key(codes[c]!, hold: hold) }
            wait(every - (now() - t))
        }
        return pauses
    }
}

/// What the accessibility tree says.
enum Tree {
    static func read(_ e: AXUIElement, _ name: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil }
    static func text(_ e: AXUIElement, _ name: String) -> String { read(e, name) as? String ?? "" }
    static func children(_ e: AXUIElement) -> [AXUIElement] { read(e, "AXChildren") as? [AXUIElement] ?? [] }
    static func windows(_ pid: pid_t) -> [AXUIElement] { read(app(pid), "AXWindows") as? [AXUIElement] ?? [] }
    static func app(_ pid: pid_t) -> AXUIElement { let a = AXUIElementCreateApplication(pid); AXUIElementSetMessagingTimeout(a, 1); return a }
    static func frame(_ e: AXUIElement) -> CGRect? {
        var p = CGPoint.zero, s = CGSize.zero
        guard let a = read(e, "AXPosition"), let b = read(e, "AXSize"), CFGetTypeID(a) == AXValueGetTypeID(), CFGetTypeID(b) == AXValueGetTypeID() else { return nil }
        AXValueGetValue(a as! AXValue, .cgPoint, &p); AXValueGetValue(b as! AXValue, .cgSize, &s); return CGRect(origin: p, size: s)
    }
    /// Every element below, first come first served, at most `most`.
    static func all(_ top: AXUIElement, most: Int = 1500) -> [AXUIElement] {
        var line = [top], i = 0
        while i < line.count, line.count < most, now() < sceneEnd + 10_000 { line += children(line[i]); i += 1 }
        return line
    }
    /// Brings a program and one of its windows to the front, the way that works from outside: an app can no longer push itself forward on newer macOS.
    @discardableResult static func raise(_ pid: pid_t, _ title: String? = nil) -> Bool {
        let a = app(pid); AXUIElementSetAttributeValue(a, "AXFrontmost" as CFString, kCFBooleanTrue)
        if let title, let w = windows(pid).first(where: { text($0, "AXTitle") == title }) { AXUIElementPerformAction(w, "AXRaise" as CFString); AXUIElementSetAttributeValue(w, "AXMain" as CFString, kCFBooleanTrue) }
        return until(1500, every: 10) { read(a, "AXFrontmost") as? Bool == true } != nil
    }
    static func find(_ top: AXUIElement, _ fits: (AXUIElement) -> Bool) -> AXUIElement? { all(top).first(where: fits) }
    static func called(_ top: AXUIElement, _ names: [String], role: String = "AXButton") -> AXUIElement? {
        find(top) { e in text(e, "AXRole") == role && ["AXIdentifier", "AXDescription", "AXTitle"].contains { names.contains(text(e, $0)) } }
    }
}

/// The window server's own list: is there a window of this program, and where. Needs no right.
func windowsOnScreen(_ pid: pid_t, layer: Int? = 0) -> [(id: UInt32, frame: CGRect)] {
    (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w in
        guard w[kCGWindowOwnerPID as String] as? pid_t == pid, layer == nil || w[kCGWindowLayer as String] as? Int == layer, let id = w[kCGWindowNumber as String] as? UInt32,
              let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), r.width > 40, r.height > 40 else { return nil }
        return (id, r)
    }
}

/// The other program with the test windows, and what it told us.
final class Windows {
    private let process = Process(), into = Pipe(), out = Pipe()
    private var lines: [[String: Any]] = [], rest = Data()
    private let lock = NSCondition()
    var pid: pid_t { process.processIdentifier }
    var places: [String: CGRect] = [:], numbers: [String: UInt32] = [:]
    init?(quiet: Bool) {
        process.executableURL = Bundle.main.executableURL ?? URL(fileURLWithPath: CommandLine.arguments[0]); process.arguments = ["windows"] + (quiet ? ["quiet"] : [])
        process.standardInput = into; process.standardOutput = out
        out.fileHandleForReading.readabilityHandler = { [weak self] h in self?.got(h.availableData) }
        do { try process.run() } catch { return nil }
        guard let first = next(20_000, { $0["e"] as? String == "ready" }) else { process.terminate(); return nil }
        learn(first)
    }
    private func got(_ data: Data) {
        lock.lock(); defer { lock.broadcast(); lock.unlock() }
        rest += data
        while let end = rest.firstIndex(of: 10) {
            if let line = (try? JSONSerialization.jsonObject(with: rest[rest.startIndex..<end])) as? [String: Any] { lines.append(line) }
            rest = Data(rest[(end + 1)...])
        }
    }
    func learn(_ line: [String: Any]) {
        for (name, r) in line["places"] as? [String: [Double]] ?? [:] where r.count == 4 { places[name] = CGRect(x: r[0], y: r[1], width: r[2], height: r[3]) }
        for (name, n) in line["numbers"] as? [String: Int] ?? [:] where n > 0 { numbers[name] = UInt32(n) }
    }
    func order(_ o: [String: Any]) { into.fileHandleForWriting.write(Data((json(o) + "\n").utf8)) }
    /// Forgets what came until now.
    func forget() { lock.lock(); lines = []; lock.unlock() }
    /// The first line that fits, or nil after `limit` ms.
    func next(_ limit: Double, _ fits: ([String: Any]) -> Bool) -> [String: Any]? {
        let end = Date(timeIntervalSinceNow: limit / 1000); lock.lock(); defer { lock.unlock() }
        while true {
            if let line = lines.first(where: fits) { return line }
            if !lock.wait(until: end) { return lines.first(where: fits) }
        }
    }
    func next(_ limit: Double, _ e: String, _ id: String? = nil) -> [String: Any]? { next(limit) { $0["e"] as? String == e && (id == nil || $0["id"] as? String == id) } }
    /// Everything of this kind that is there now.
    func seen(_ e: String, _ id: String? = nil) -> [[String: Any]] { lock.lock(); defer { lock.unlock() }; return lines.filter { $0["e"] as? String == e && (id == nil || $0["id"] as? String == id) } }
    /// An order that is answered.
    @discardableResult func ask(_ o: [String: Any], _ answer: String, _ limit: Double = 3000) -> [String: Any]? { forget(); order(o); return next(limit, answer) }
    func middle(_ name: String) -> CGPoint { places[name].map { CGPoint(x: $0.midX, y: $0.midY) } ?? .zero }
    func quit() { order(["do": "quit"]); process.terminate() }
}
