import AppKit

/// Several actions one after the other, with pauses that are kept exactly, and what came of them. Meanwhile it looks at one element, so that it also sees what goes back again at once.
enum Steps {
    /// Scrolls so many points down (or up, below 0) in so many parts.
    static func scroll(_ p: CGPoint, by: Double, parts: Int, every: Double) -> Double {
        Hand.does {
            Hands.mouse(.mouseMoved, p); Hand.wait(8)
            let one = Int32((-by / Double(max(1, parts))).rounded())
            for i in 0..<max(1, parts) { if i > 0 { Hand.wait(every) }; if let e = CGEvent(scrollWheelEvent2Source: Hands.source, units: .pixel, wheelCount: 1, wheel1: one, wheel2: 0, wheel3: 0) { e.location = p; e.post(tap: .cghidEventTap) } }
            return now()
        }
    }
    /// An item of the menu bar, or of a menu that is open. Without a name: any that is there.
    static func item(_ name: String?, bar: AXUIElement?) -> CGPoint? {
        let all = bar.map { Tree.children($0) } ?? Look.openMenus().flatMap { Tree.children($0) }
        for e in all where name == nil || Tree.text(e, "AXTitle") == name { if let p = Act.middle(e), Act.onAScreen(p) { return p } }
        return nil
    }
    /// Would a click there hit the thing itself? What holds it counts, too: many apps don't say what lies in there.
    static func free(_ under: String) -> Bool { ["itself", "a part of it", "what holds it"].contains(under) }
    /// `menu`: also looks whether a menu opens meanwhile. `anyway`: clicks even if something else lies there; only for the tool's own page.
    /// A step: { do, after }: `after` ms since the end of the one before. "click" (ref, hold), "seek" (name, in: "bar" or "menus", limit) and then "hit" (hold), "keys" (keys), "type" (text, every), "scroll" (ref, by, parts, every), "press" (ref).
    static func run(_ list: [[String: Any]], watch: AXUIElement?, pid: pid_t, roots: [[String: Any]], quiet: Double, patience: Double, limit: Double, menu: Bool, anyway: Bool) -> [String: Any] {
        func number(_ from: [String: Any], _ name: String, _ usual: Double) -> Double { (from[name] as? NSNumber)?.doubleValue ?? usual }
        // Where things are is read before anything is touched, as somebody does who has looked at the screen once.
        var spots: [Int: CGPoint] = [:], things: [Int: AXUIElement] = [:], under = ""
        for (i, s) in list.enumerated() {
            guard let ref = (s["ref"] as? NSNumber)?.intValue else { continue }
            guard Look.refs.indices.contains(ref) else { return ["error": "no such element"] }
            things[i] = Look.refs[ref]
            if s["do"] as? String == "press" { continue }
            guard let p = Act.middle(Look.refs[ref]), Act.onAScreen(p) else { return ["error": "not on the screen"] }
            let here = Act.under(Look.refs[ref], p); if s["do"] as? String == "click", !anyway, !free(here) { return ["error": "\(here) lies over it"] }
            spots[i] = p; if under.isEmpty { under = here }
        }
        let bar = Tree.read(Tree.app(pid), "AXMenuBar").flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
        let before = Look.mark(Look.tops(roots), values: true).mark, was = watch.flatMap { Act.state($0) }
        var did: [[String: Any]] = [], wrong: String?, first = 0.0, last = now(); let done = DispatchSemaphore(value: 0), go = DispatchSemaphore(value: 0)
        DispatchQueue.global(qos: .userInteractive).async {
            var here: CGPoint?; go.wait(); last = now()
            for (i, s) in list.enumerated() {
                let what = s["do"] as? String ?? "", hold = number(s, "hold", 40), due = last + number(s, "after", 0); var at = 0.0
                func begin() { if i > 0 { Hand.wait(until: due) } }
                switch what {
                case "click":
                    // When the pause is long enough, it is looked again whether something came over it since the step before.
                    if i > 0, !anyway, due - now() > 60, let e = things[i], let p = spots[i] { let there = Act.under(e, p); if !free(there) { wrong = "\(there) came over it"; break } }
                    at = Hand.does { begin(); return Hands.click(spots[i] ?? .zero, hold: hold).up }
                case "hit": guard let p = here else { wrong = "nothing to click"; break }; at = Hand.does { begin(); return Hands.click(p, hold: hold).up }
                case "seek":
                    let name = s["name"] as? String, inBar = s["in"] as? String == "bar"; here = nil
                    until(number(s, "limit", 1500), every: 4) { here = item(name, bar: inBar ? bar : nil); return here != nil }
                    if here == nil { wrong = "\(name ?? "a menu") did not come" }; at = now()
                case "keys": at = Hand.does { begin(); return Act.chord(s["keys"] as? String ?? "")["at"] as? Double ?? .nan }; if at.isNaN { wrong = "no such keys"; at = now() }
                case "type": at = Hand.does { begin(); return Act.type(s["text"] as? String ?? "", every: number(s, "every", 24))["at"] as? Double ?? now() }
                case "scroll": at = Hand.does { begin(); return scroll(spots[i] ?? .zero, by: number(s, "by", 200), parts: Int(number(s, "parts", 6)), every: number(s, "every", 16)) }
                case "press": Hand.does { begin() }; let got = Act.perform(things[i]!, "AXPress"); at = got.at; _ = got.code()
                default: wrong = "unknown step"
                }
                if wrong != nil { break }
                if i == 0 { first = at }
                last = at; did.append(["do": what, "at": ((at - first) * 10).rounded() / 10])
            }
            done.signal()
        }
        var states: [[Any]] = [], now_ = was, came = false; let had = menu ? Look.menuWindows().count : 0; go.signal()
        while done.wait(timeout: .now()) != .success { if let watch, let s = Act.state(watch), s != now_ { now_ = s; states.append([now(), s]) }; if menu, !came, Look.menuWindows().count > had { came = true }; rest(3) }
        var out = Look.settle(roots, from: last, before: before, quiet: quiet, patience: patience, least: 0, limit: limit, values: true)
        if let watch { let s = Act.state(watch); if s != now_ { states.append([now(), s ?? NSNull()]) }; out["watched"] = ["was": was ?? NSNull(), "is": s ?? NSNull()] as [String: Any] }
        out["did"] = did; out["states"] = states.map { [((($0[0] as? Double ?? 0) - first) * 10).rounded() / 10, $0[1]] }; if !under.isEmpty { out["under"] = under }; if let wrong { out["wrong"] = wrong }; if menu { out["menu"] = came }
        return out
    }
}
